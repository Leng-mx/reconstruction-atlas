#!/usr/bin/env python3
"""Refresh recent complete UTC weeks and fill missing Atom weeks in the atlas."""
from __future__ import annotations

import argparse
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
import json
import os
from pathlib import Path
import stat
import sys
from tempfile import NamedTemporaryFile, TemporaryDirectory
from xml.etree.ElementTree import ParseError

from build_weeks import (
    ATOM_API, ATOM_BATCH, CATEGORIES, CONTEXT, TERMS, WEEK, assess_row, atom_week, monday, weeks,
)


def week_date(value: str) -> date:
    day = date.fromisoformat(value)
    if day != monday(day):
        raise ValueError(f"Expected a UTC Monday, got {value}")
    return day


def keyed_by_week(rows):
    indexed = {week_date(row["date"]): row for row in rows}
    if len(indexed) != len(rows):
        raise ValueError("The dataset contains duplicate week dates")
    return indexed


def rule_fingerprint() -> str:
    rules = [list(CATEGORIES), CONTEXT.pattern, [[term["id"], pattern.pattern] for term, pattern in TERMS]]
    return sha256(json.dumps(rules, separators=(",", ":")).encode()).hexdigest()


def validate_series(data, end: date):
    expected_terms = [term["id"] for term, _ in TERMS]
    if [term["id"] for term in data["terms"]] != expected_terms:
        raise ValueError("Term IDs or order changed. Rebuild the historical dataset first.")

    source = data["source"]
    atom = source["atom"]
    if source["categories"] != list(CATEGORIES) or atom["api"] != ATOM_API or atom["requestLimit"] != ATOM_BATCH:
        raise ValueError("The dataset and builder use different arXiv query settings")
    fingerprint = rule_fingerprint()
    if source.get("rulesSha256", fingerprint) != fingerprint:
        raise ValueError("The matching rules changed. Rebuild the historical dataset first.")

    first = week_date(source["firstWeekStart"])
    atom_start = week_date(atom["from"])
    if source["snapshot"]["before"] != atom["from"] or first >= atom_start:
        raise ValueError("The historical snapshot and Atom week boundary disagree")

    current = keyed_by_week(data["weeks"])
    if not current or min(current) != first:
        raise ValueError("The earliest historical week is missing")
    if max(current) >= end:
        raise ValueError("The selected as-of date would make a stored week incomplete")
    for day in weeks(first, atom_start):
        if day not in current:
            raise ValueError(f"Historical snapshot week {day} is missing. Restore it or rerun the builder.")
    for day, row in current.items():
        counts, total = row["c"], row["n"]
        if type(total) is not int or total < 0 or len(counts) != len(TERMS) or any(
            type(count) is not int or not 0 <= count <= total for count in counts
        ):
            raise ValueError(f"Invalid document counts for {day}")

    metadata = keyed_by_week(atom["weeks"])
    if any(day < atom_start or day >= end for day in metadata):
        raise ValueError("Atom provenance contains a week outside the selected Atom range")
    return current, metadata, atom_start


def fetch_week(day: date, cache: Path):
    records, hashes = atom_week(cache, day)
    if not records:
        raise ValueError(f"arXiv returned no records across all four categories for {day}. Retry later.")
    counts = [0] * len(TERMS)
    first_hits = [None] * len(TERMS)
    corpus_count = 0
    for record in records:
        match = assess_row(record)
        if match is None:
            continue
        identifier, published, mask = match
        corpus_count += 1
        for index in range(len(TERMS)):
            if mask & (1 << index):
                counts[index] += 1
                hit = published, identifier
                if first_hits[index] is None or hit < first_hits[index]:
                    first_hits[index] = hit
    row = {"date": day.isoformat(), "n": corpus_count, "c": counts}
    return row, first_hits, len(records), hashes


def update_first_observed(terms, current, fetched):
    series = sorted(current.items())
    for index, term in enumerate(terms):
        earliest = next((day for day, row in series if row["c"][index]), None)
        if earliest in fetched:
            day, identifier = fetched[earliest][index]
            term["firstObserved"] = {"date": day.isoformat(), "arxiv": f"https://arxiv.org/abs/{identifier}"}
        elif (observed := term.get("firstObserved")) and monday(date.fromisoformat(observed["date"])) != earliest:
            term.pop("firstObserved")


def refresh(data, as_of: date, recent_weeks: int, cache: Path) -> list[str]:
    end = monday(as_of)
    current, metadata, atom_start = validate_series(data, end)
    recent = max(end - WEEK * recent_weeks, atom_start)
    changed = []
    fetched = {}
    for day in weeks(atom_start, end):
        if day < recent and day in current and day in metadata:
            continue
        row, first_hits, subject_count, hashes = fetch_week(day, cache)
        previous = metadata.get(day, {})
        fetched[day] = first_hits
        if (current.get(day) == row and previous.get("subjectRecords") == subject_count
                and previous.get("contextRecords") == row["n"] and previous.get("pageSha256")):
            print(f"{day}: unchanged ({row['n']} corpus papers of {subject_count} arXiv records)")
            continue

        change = "refreshed" if day in current else "added"
        current[day] = row
        metadata[day] = dict(previous, date=row["date"], subjectRecords=subject_count,
                             contextRecords=row["n"], pageSha256=hashes)
        changed.append(row["date"])
        print(f"{day}: {change} ({row['n']} corpus papers of {subject_count} arXiv records)")

    old_terms = [term.get("firstObserved") for term in data["terms"]]
    update_first_observed(data["terms"], current, fetched)
    if not changed and [term.get("firstObserved") for term in data["terms"]] == old_terms:
        return changed

    data["weeks"] = [current[day] for day in sorted(current)]
    source = data["source"]
    source["asOf"] = max(as_of.isoformat(), source["asOf"])
    source["lastWeekStart"] = (end - WEEK).isoformat()
    source["lastWeekEnd"] = (end - timedelta(days=1)).isoformat()
    source["paperCount"] = sum(row["n"] for row in current.values())
    source["rulesSha256"] = rule_fingerprint()
    source["atom"]["through"] = source["lastWeekEnd"]
    source["atom"]["weeks"] = [metadata[day] for day in sorted(metadata)]
    return changed


def write_atomically(path: Path, original: bytes, updated: bytes):
    temporary = None
    try:
        with NamedTemporaryFile(dir=path.parent, prefix=f".{path.name}.", delete=False) as output:
            temporary = Path(output.name)
            os.chmod(temporary, stat.S_IMODE(path.stat().st_mode))
            output.write(updated)
            output.flush()
            os.fsync(output.fileno())
        if path.read_bytes() != original:
            raise ValueError(f"{path} changed during this update. Rerun against the new file.")
        temporary.replace(path)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=Path(__file__).with_name("weeks.json"),
                        help="Existing aggregate JSON to update in place")
    parser.add_argument("--refresh-weeks", type=int, default=3,
                        help="Requery this many complete Atom weeks in addition to any missing weeks")
    parser.add_argument("--as-of", type=date.fromisoformat, default=datetime.now(timezone.utc).date(),
                        help="Exclude the UTC week containing this date (default: current UTC date)")
    parser.add_argument("--atom-cache", type=Path,
                        help="Reuse a local cache to reproduce a run. Omit to query fresh metadata.")
    args = parser.parse_args()
    if args.refresh_weeks < 0:
        parser.error("--refresh-weeks must be nonnegative")

    try:
        original = args.input.read_bytes()
        data = json.loads(original)
        original_data = json.loads(original)
        with TemporaryDirectory(prefix="atlas-arxiv-") as scratch:
            cache = Path(scratch) if args.atom_cache is None else args.atom_cache
            cache.mkdir(parents=True, exist_ok=True)
            changed = refresh(data, args.as_of, args.refresh_weeks, cache)
        if data == original_data:
            print(f"No changes to {args.input}")
        else:
            serialized = json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
            write_atomically(args.input, original, serialized.encode("utf-8"))
            print(f"Updated {args.input}: {len(changed)} week(s) changed, through {data['source']['lastWeekEnd']}")
    except (KeyError, OSError, ParseError, TypeError, ValueError) as exc:
        parser.exit(1, f"Weekly arXiv update failed: {exc}\n")


if __name__ == "__main__":
    main()
