#!/usr/bin/env python3
"""Build weekly lexical document frequencies from arXiv metadata."""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
from xml.etree import ElementTree

SNAPSHOT = "librarian-bots/arxiv-metadata-snapshot"
REVISION = "c428226b689a0e17db2cd55265133b9eca15d97f"
SNAPSHOT_ROWS = 3_224_635
SNAPSHOT_SHARDS = 11
CATEGORIES = ("cs.CV", "cs.GR", "cs.RO", "eess.IV")
ATOM_API = "https://export.arxiv.org/api/query"
ATOM_BATCH = 500
ATOM_DELAY = 3.1
ATOM_NAMESPACES = {
    "a": "http://www.w3.org/2005/Atom",
    "os": "http://a9.com/-/spec/opensearch/1.1/",
}
WEEK = timedelta(days=7)
TIMEOUT = 60
DASHES = str.maketrans({char: " " for char in "-‐‑‒–—―−"})
BASE_ID = re.compile(r"v\d+$")
EARLY_VERSION_REFERENCES = {
    "nerf": (date(2020, 3, 19), "https://arxiv.org/abs/2003.08934v1"),
    "3dgs": (date(2023, 7, 26), "https://doi.org/10.1145/3592433"),
    "4dgs": (date(2023, 10, 12), "https://arxiv.org/abs/2310.08528v1"),
}

CONTEXT = re.compile(
    r"\b(?:photogrammetr\w*|structure from motion|multi ?view stereo|sfm|"
    r"simultaneous locali[sz]ation (?:and|&) mapping|slam|visual (?:inertial )?odometry|"
    r"shape from (?:motion|shading|silhouettes?|stereo|texture)|"
    r"novel view synthesi[sz]\w*|view synthesis|radiance fields?|"
    r"nerfs?|(?:[234] ?d) ?gs|gaussian splatting|gaussian surfels?|"
    r"volumetric (?:video|capture|fusion)|rgb ?d fusion|spatial mapping|scene mapping|"
    r"occupancy mapping|depth (?:estimation|completion|fusion|prediction|recovery)|"
    r"image based (?:3 ?d )?model(?:l)?ing|active (?:3 ?d )?reconstruction|"
    r"(?:3 ?d|4 ?d|scene|surface|shape|geometry|object|point clouds?|mesh(?:es)?|"
    r"volumetric|dense mapping) (?:\w+ ){0,2}reconstruc\w*|"
    r"reconstruc\w* (?:\w+ ){0,3}(?:3 ?d|4 ?d|scenes?|surfaces?|"
    r"geometry|shapes?|point clouds?|mesh(?:es)?))\b"
)


def make_term(identifier, name, short, family, description, aliases, pattern):
    return (
        dict(id=identifier, name=name, short=short, description=description,
             family=family, aliases=aliases),
        re.compile(pattern),
    )


TERMS = (
    make_term("photogrammetry", "Photogrammetry", "Photogrammetry", "capture",
              "Geometric measurements and reconstruction from photographs.",
              ["photogrammetry", "photogrammetric"],
              r"\bphotogrammetr\w*\b"),
    make_term("shading", "Shape from Shading", "Shape from shading", "geometry",
              "Surface shape inferred from image brightness under assumptions about lighting and reflectance.",
              ["shape from shading", "shape-from-shading"],
              r"\bshape from shading\b"),
    make_term("sfm", "Structure from Motion", "SfM", "capture",
              "Camera motion and sparse geometry inferred from overlapping images.",
              ["SfM", "structure from motion"],
              r"\b(?:sfm|structure from motion)\b"),
    make_term("mvs", "Multi-View Stereo", "MVS", "capture",
              "Dense geometry estimated by matching multiple views.",
              ["MVS", "multi-view stereo", "multiview stereo"],
              r"\b(?:mvs|multi ?view stereo)\b"),
    make_term("slam", "Simultaneous Localization and Mapping", "SLAM", "capture",
              "Joint estimation of sensor trajectory and a scene map.",
              ["SLAM", "simultaneous localization/localisation and mapping"],
              r"\b(?:slam|simultaneous locali[sz]ation (?:and|&) mapping)\b"),
    make_term("depth", "Depth Estimation and Observations", "Depth", "capture",
              "Explicit references to depth estimation, measurements, maps, or supervision.",
              ["depth estimation", "depth maps", "monocular depth", "depth supervision", "RGB-D"],
              r"\b(?:rgb ?d|(?:monocular|stereo|inverse|scene|dense|sparse|metric) depth|"
              r"depth (?:estimat\w*|predict\w*|recover\w*|complet\w*|fusion|maps?|images?|"
              r"sensors?|measurements?|priors?|supervision))\b"),
    make_term("pointcloud", "Point Clouds", "Point clouds", "geometry",
              "Collections of sampled 3D points used as geometry or reconstruction inputs.",
              ["point cloud", "point-cloud", "pointcloud"],
              r"\bpoint ?clouds?\b"),
    make_term("mesh", "Meshes and Meshing", "Meshes", "geometry",
              "Explicit surface connectivity or conversion into a mesh.",
              ["mesh", "meshes", "meshing"],
              r"\bmesh(?:es|ing)?\b"),
    make_term("tsdf", "Truncated Signed Distance Fields", "TSDF", "geometry",
              "Signed distance fields restricted to a narrow band, commonly used for fusion.",
              ["TSDF", "truncated signed distance function/field/volume"],
              r"\b(?:tsdfs?|truncated signed distance (?:functions?|fields?|volumes?|transforms?))\b"),
    make_term("sdf", "Signed Distance Fields", "SDF", "geometry",
              "Fields that encode distance and the side of a surface. Explicit TSDF expansions are counted separately.",
              ["SDF", "signed distance function", "signed distance field"],
              r"\b(?:sdfs?|(?<!truncated )signed distance (?:functions?|fields?))\b"),
    make_term("sceneflow", "Scene Flow", "Scene flow", "motion",
              "Three-dimensional motion of scene points across observations.",
              ["scene flow", "scene-flow"],
              r"\bscene flow\b"),
    make_term("dynamic", "Dynamic Scene Reconstruction", "Dynamic scenes", "motion",
              "Dynamic scene descriptions and explicit non-rigid or deformable reconstruction terms.",
              ["dynamic scene", "dynamic 3D", "dynamic reconstruction", "deformable reconstruction"],
              r"\b(?:dynamic (?:scenes?|3 ?d|4 ?d|reconstruction|geometry|objects?|surfaces?|"
              r"radiance fields?|gaussians?)|(?:non ?rigid|deformable) (?:scenes?|3 ?d|"
              r"reconstruction|motion|geometry|objects?|surfaces?))\b"),
    make_term("nerf", "Neural Radiance Fields", "NeRF", "rendering",
              "NeRF by name or the expanded phrase neural radiance field.",
              ["NeRF", "NeRFs", "neural radiance field"],
              r"\b(?:nerfs?|neural radiance fields?)\b"),
    make_term("3dgs", "3D Gaussian Splatting", "3DGS", "rendering",
              "Explicit 3D Gaussian splatting names and acronyms, including papers that compare against 3DGS.",
              ["3DGS", "3D-GS", "3D Gaussian splatting", "3D Gaussian splats"],
              r"\b3 ?d(?: ?gs| gaussians? splat(?:s|ting)?)\b"),
    make_term("4dgs", "4D Gaussian Splatting", "4DGS", "motion",
              "Explicit 4D Gaussian names and acronyms. Generic dynamic Gaussian terms alone do not qualify.",
              ["4DGS", "4D-GS", "4D Gaussian splatting", "4D Gaussian splats"],
              r"\b4 ?d(?: ?gs| gaussians? splat(?:s|ting)?)\b"),
    make_term("voxel", "Voxels and Voxel Grids", "Voxels", "geometry",
              "Volumetric cells mentioned in geometry, modeling, or rendering.",
              ["voxel", "voxels", "voxel grid", "voxelization"],
              r"\b(?:voxels?|voxeli[sz]\w*)\b"),
)


def monday(day: date) -> date:
    return day - timedelta(days=day.weekday())


def weeks(first: date, end: date):
    while first < end:
        yield first
        first += WEEK


def normalized_text(title: str, abstract: str) -> str:
    value = unicodedata.normalize("NFKC", f"{title}\n{abstract}").casefold()
    return " ".join(value.translate(DASHES).split())


def normalized_id(value: str) -> str:
    path = urlparse(value).path
    return BASE_ID.sub("", path.removeprefix("/abs/"))


def atom_text(entry, tag: str) -> str:
    return entry.findtext(f"a:{tag}", default="", namespaces=ATOM_NAMESPACES)


def download_atom(url: str) -> bytes:
    for attempt in range(4):
        try:
            request = Request(url, headers={"User-Agent": "3dgs-reconstruction-atlas/1.0 (weekly metadata aggregation)"})
            with urlopen(request, timeout=TIMEOUT) as response:
                return response.read()
        except HTTPError as exc:
            if attempt == 3 or exc.code not in (429, 500, 502, 503, 504):
                raise
            retry_after = exc.headers.get("Retry-After", "")
            time.sleep(max(ATOM_DELAY * (attempt + 1), int(retry_after) if retry_after.isdigit() else 0))
        except (TimeoutError, URLError):
            if attempt == 3:
                raise
            time.sleep(ATOM_DELAY * (attempt + 1))
    raise AssertionError("unreachable")


def atom_week(cache: Path, start: date):
    category_query = " OR ".join(f"cat:{category}" for category in CATEGORIES)
    last_day = start + timedelta(days=6)
    time_range = f"[{start:%Y%m%d}0000 TO {last_day:%Y%m%d}2359]"
    query = f"({category_query}) AND submittedDate:{time_range}"
    start_index = 0
    results = []
    artifact_hashes = []
    total = None
    while total is None or start_index < total:
        url = ATOM_API + "?" + urlencode(dict(search_query=query, start=start_index,
                                                max_results=ATOM_BATCH, sortBy="submittedDate",
                                                sortOrder="ascending"))
        file = cache / f"{start.isoformat()}-{start_index:05d}.xml"
        if file.is_file():
            xml = file.read_bytes()
        else:
            print(f"arXiv Atom {start}: results from {start_index}", file=sys.stderr, flush=True)
            xml = download_atom(url)
            time.sleep(ATOM_DELAY)

        root = ElementTree.fromstring(xml)
        current_total = int(root.findtext("os:totalResults", namespaces=ATOM_NAMESPACES))
        entries = root.findall("a:entry", namespaces=ATOM_NAMESPACES)
        if total is not None and total != current_total:
            raise ValueError(f"Atom total changed while paginating {start}: {total} to {current_total}")
        total = current_total
        expected = min(total - start_index, ATOM_BATCH)
        if expected != len(entries):
            raise ValueError(f"Atom returned {len(entries)} of {expected} expected entries for {start}")
        for entry in entries:
            identifier = atom_text(entry, "id")
            published = datetime.fromisoformat(atom_text(entry, "published")).astimezone(timezone.utc)
            if not start <= published.date() <= last_day or not identifier:
                raise ValueError(f"Out-of-range or missing Atom entry for {start}: {identifier}")
            category_ids = {item.get("term") for item in entry.findall("a:category", ATOM_NAMESPACES)}
            if not category_ids.intersection(CATEGORIES):
                raise ValueError(f"Atom entry does not match requested categories: {identifier}")
            results.append((normalized_id(identifier), published.date(),
                            atom_text(entry, "title"), atom_text(entry, "summary")))
        if not file.is_file():
            file.write_bytes(xml)
        artifact_hashes.append(sha256(xml).hexdigest())
        start_index += len(entries)

    if len({entry[0] for entry in results}) != total:
        raise ValueError(f"Atom results for {start} contain duplicate base arXiv IDs")
    return results, artifact_hashes


def atom_rows(cache: Path, first: date, end: date):
    cache.mkdir(parents=True, exist_ok=True)
    for start in weeks(first, end):
        result, hashes = atom_week(cache, start)
        print(f"arXiv Atom {start}: {len(result)} unique records", file=sys.stderr, flush=True)
        yield start, result, hashes


def atom_version_one(cache: Path, identifier: str, published: date):
    cache.mkdir(parents=True, exist_ok=True)
    file = cache / f"v1-{identifier.replace('/', '_')}.xml"
    version_id = f"{identifier}v1"
    url = ATOM_API + "?" + urlencode({"id_list": version_id})
    if file.is_file():
        xml = file.read_bytes()
    else:
        print(f"arXiv version audit: {version_id}", file=sys.stderr, flush=True)
        xml = download_atom(url)
        time.sleep(ATOM_DELAY)

    root = ElementTree.fromstring(xml)
    entries = root.findall("a:entry", ATOM_NAMESPACES)
    if len(entries) != 1 or urlparse(atom_text(entries[0], "id")).path != f"/abs/{version_id}":
        raise ValueError(f"Atom did not return the requested original version of {identifier}")
    entry = entries[0]
    first_date = datetime.fromisoformat(atom_text(entry, "published")).astimezone(timezone.utc).date()
    if first_date != published:
        raise ValueError(f"Original version date disagrees with snapshot for {identifier}")
    if not file.is_file():
        file.write_bytes(xml)
    return normalized_text(atom_text(entry, "title"), atom_text(entry, "summary")), sha256(xml).hexdigest()


def audit_early_hits(identifier: str, published: date, bitset: int, cache: Path):
    suspects = [(index, term["id"], pattern) for index, (term, pattern) in enumerate(TERMS)
                if bitset & (1 << index) and term["id"] in EARLY_VERSION_REFERENCES
                and published < EARLY_VERSION_REFERENCES[term["id"]][0]]
    if not suspects:
        return bitset, []

    version_text, digest = atom_version_one(cache, identifier, published)
    checked = []
    for index, term, pattern in suspects:
        retained = pattern.search(version_text) is not None
        if not retained:
            bitset &= ~(1 << index)
        checked.append(dict(
            date=published.isoformat(), term=term, retained=retained,
            arxiv=f"https://arxiv.org/abs/{identifier}v1", sha256=digest,
        ))
    return bitset, checked


def snapshot_rows(directory: Path):
    import pyarrow.compute as pc
    import pyarrow.parquet as pq

    files = sorted(directory.glob("train-*-of-00011.parquet"))
    if len(files) != SNAPSHOT_SHARDS:
        raise ValueError(f"Expected {SNAPSHOT_SHARDS} snapshot shards in {directory}, got {len(files)}")

    total = 0
    regex = r"(?:^|\s)(?:" + "|".join(map(re.escape, CATEGORIES)) + r")(?:\s|$)"
    for path in files:
        parquet = pq.ParquetFile(path)
        total += parquet.metadata.num_rows
        print(f"Reading snapshot shard {path.name}: {parquet.metadata.num_rows:,} records",
              file=sys.stderr, flush=True)

        for batch in parquet.iter_batches(columns=["id", "title", "abstract", "categories", "versions"]):
            categories = batch.column(batch.schema.get_field_index("categories"))
            matching = batch.filter(pc.match_substring_regex(categories, regex))
            for row in matching.to_pylist():
                identifier = normalized_id(row["id"])
                versions = row.get("versions", [])
                v1 = next((item["created"] for item in versions if item["version"] == "v1"), None)
                if not identifier or not v1:
                    raise ValueError(f"Missing id or version-one date in snapshot: {row['id']}")
                published = parsedate_to_datetime(v1).astimezone(timezone.utc).date()
                yield identifier, published, row["title"] or "", row["abstract"] or ""

    if total != SNAPSHOT_ROWS:
        raise ValueError(f"Snapshot has {total:,} rows, expected {SNAPSHOT_ROWS:,}")


def assess_row(row):
    identifier, published, title, abstract = row
    value = normalized_text(title, abstract)
    if CONTEXT.search(value) is None:
        return None
    bitset = 0
    for index, (_, pattern) in enumerate(TERMS):
        if pattern.search(value):
            bitset |= 1 << index
    return identifier, published, bitset


def build(snapshot_dir: Path, atom_cache: Path, atom_start: date, as_of: date):
    end = monday(as_of)
    if atom_start >= end or atom_start != monday(atom_start):
        raise ValueError("--atom-start must be a UTC Monday before the current UTC week")

    records = {}
    snapshot_candidates = 0
    snapshot_latest = date.min
    snapshot_overlap = Counter()
    early_version_checks = []
    for row in snapshot_rows(snapshot_dir):
        snapshot_candidates += 1
        snapshot_latest = max(snapshot_latest, row[1])
        assessed = assess_row(row)
        if assessed is None:
            continue
        identifier, published, bitset = assessed
        if published >= atom_start:
            snapshot_overlap[monday(published)] += 1
        else:
            if identifier in records:
                raise ValueError(f"Duplicate base arXiv ID in snapshot: {identifier}")
            bitset, checked = audit_early_hits(identifier, published, bitset, atom_cache)
            early_version_checks.extend(checked)
            records[identifier] = (published, bitset)
    if snapshot_latest < atom_start:
        raise ValueError(f"Source gap between snapshot ending {snapshot_latest} and Atom starting {atom_start}")

    atom_source = []
    for start, api_rows, hashes in atom_rows(atom_cache, atom_start, end):
        context_n = 0
        for row in api_rows:
            assessed = assess_row(row)
            if assessed is None:
                continue
            identifier, published, bitset = assessed
            if identifier in records:
                raise ValueError(f"Duplicate base arXiv ID across inputs: {identifier}")
            records[identifier] = (published, bitset)
            context_n += 1
        atom_source.append(dict(date=start.isoformat(), subjectRecords=len(api_rows),
                                contextRecords=context_n, snapshotContextRecords=snapshot_overlap[start],
                                pageSha256=hashes))

    totals = Counter()
    per_term = defaultdict(lambda: [0] * len(TERMS))
    earliest_hits = [None] * len(TERMS)
    for identifier, (published, bitset) in records.items():
        week = monday(published)
        totals[week] += 1
        for index in range(len(TERMS)):
            if bitset & (1 << index):
                per_term[week][index] += 1
                hit = published, identifier
                if earliest_hits[index] is None or hit < earliest_hits[index]:
                    earliest_hits[index] = hit

    first = min(totals)
    term_rows = []
    for (term, _), first_hit in zip(TERMS, earliest_hits):
        term = dict(term)
        if first_hit is not None:
            published, identifier = first_hit
            term["firstObserved"] = {"date": published.isoformat(),
                                     "arxiv": f"https://arxiv.org/abs/{identifier}"}
        term_rows.append(term)
    time_series = [dict(date=day.isoformat(), n=totals[day], c=per_term[day])
                   for day in weeks(first, end)]

    return dict(
        terms=term_rows,
        weeks=time_series,
        source={
            "name": "arXiv metadata",
            "label": "arXiv weekly title and abstract matches",
            "url": "https://info.arxiv.org/help/bulk_data.html",
            "description": "One record per arXiv paper, grouped by its first submission date in UTC. "
                           "Terms are matched against the title and abstract available at retrieval, "
                           "which can reflect later versions. Early NeRF, 3DGS, and 4DGS matches "
                           "are checked against their records' original text. Counts measure mentions in the selected corpus.",
            "corpus": "Cross-listed or primary cs.CV, cs.GR, cs.RO, or eess.IV papers matched "
                      "by the published reconstruction and novel-view-synthesis context rule.",
            "categories": list(CATEGORIES),
            "asOf": as_of.isoformat(),
            "unit": "documents per UTC week",
            "firstWeekStart": first.isoformat(),
            "lastWeekStart": (end - WEEK).isoformat(),
            "lastWeekEnd": (end - timedelta(days=1)).isoformat(),
            "paperCount": len(records),
            "earlyVersionAudit": {
                "references": {term: dict(date=day.isoformat(), paper=url)
                               for term, (day, url) in EARLY_VERSION_REFERENCES.items()},
                "checks": sorted(early_version_checks, key=lambda check: (check["date"], check["arxiv"], check["term"])),
            },
            "snapshot": {
                "source": "https://www.kaggle.com/datasets/Cornell-University/arxiv",
                "mirror": f"https://huggingface.co/datasets/{SNAPSHOT}/tree/{REVISION}",
                "revision": REVISION,
                "allRecords": SNAPSHOT_ROWS,
                "shards": SNAPSHOT_SHARDS,
                "categoryRecords": snapshot_candidates,
                "latestSubjectSubmissionDate": snapshot_latest.isoformat(),
                "before": atom_start.isoformat(),
            },
            "atom": {
                "api": ATOM_API,
                "documentation": "https://info.arxiv.org/help/api/user-manual.html",
                "from": atom_start.isoformat(),
                "through": (end - timedelta(days=1)).isoformat(),
                "requestLimit": ATOM_BATCH,
                "weeks": atom_source,
            },
        },
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--snapshot-dir", type=Path)
    parser.add_argument("--atom-cache", type=Path, required=True)
    parser.add_argument("--atom-start", type=date.fromisoformat, default=date(2026, 10, 19))
    parser.add_argument("--as-of", type=date.fromisoformat, default=date(2026, 12, 5))
    parser.add_argument("--output", type=Path, default=Path(__file__).with_name("weeks.json"))
    parser.add_argument("--fetch-atom-only", action="store_true")
    args = parser.parse_args()

    if args.fetch_atom_only:
        for _ in atom_rows(args.atom_cache, args.atom_start, monday(args.as_of)):
            pass
        return
    if args.snapshot_dir is None:
        parser.error("--snapshot-dir is required to build weeks.json")

    result = build(args.snapshot_dir, args.atom_cache, args.atom_start, args.as_of)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary = args.output.with_name(f".{args.output.name}.tmp")
    temporary.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n",
                         encoding="utf-8")
    temporary.replace(args.output)
    print(f"{result['source']['paperCount']:,} papers, {len(result['weeks']):,} weeks, "
          f"{len(result['terms'])} terms → {args.output}")


if __name__ == "__main__":
    main()
