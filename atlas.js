"use strict";

const get = (id) => document.getElementById(id);
const svgNS = "http://www.w3.org/2000/svg";
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const formatDate = (iso) => dateFormat.format(new Date(iso + "T00:00:00Z"));
const utcDay = 86400000;
const dayTime = (iso) => Date.parse(iso + "T00:00:00Z");
const dayISO = (timestamp) => new Date(timestamp).toISOString().slice(0, 10);
function mondayOf(iso) {
  const timestamp = dayTime(iso);
  const weekday = new Date(timestamp).getUTCDay();
  return dayISO(timestamp - ((weekday + 6) % 7) * utcDay);
}
const sum = (items) => items.reduce((a, b) => a + b, 0);
const percent = (count, total) =>
  total ? ((100 * count) / total).toFixed(1) + "%" : "—";
const percentFormat = new Intl.NumberFormat("en-GB", {
  style: "percent", maximumSignificantDigits: 3,
});
const countLabel = (n, word) =>
  n.toLocaleString("en-US") + " " + word + (n === 1 ? "" : "s");

function element(tag, attrs = {}, text) {
  const node = document.createElementNS(svgNS, tag);
  Object.entries(attrs).forEach(([key, value]) =>
    node.setAttribute(key, value),
  );
  if (text !== undefined) node.textContent = text;
  return node;
}
function displayName(term) {
  if (term.id === "dynamic") return "Dynamic scene reconstruction";
  if (term.id === "depth") return "Depth & RGB-D";
  return term.short || term.name;
}

function bandPath(slices, term, positions) {
  const polygons = [];
  const right = [], left = [];
  const spanAt = index => slices[index]?.[term];
  const visible = span => span && span.right > span.left;
  const add = (span, y) => {
    right.push(span.right.toFixed(2) + "," + y.toFixed(2));
    left.push(span.left.toFixed(2) + "," + y.toFixed(2));
  };
  for (let i = 0; i < slices.length; i++) {
    const span = spanAt(i);
    if (!visible(span)) continue;
    const previous = spanAt(i - 1), next = spanAt(i + 1);
    // Stop at missing periods and taper to the midpoint of an observed zero.
    if (!right.length) add(previous || span, previous ? positions[i - 1].middle : positions[i].top);
    add(span, positions[i].middle);
    if (!visible(next)) {
      add(next || span, next ? positions[i + 1].middle : positions[i].bottom);
      polygons.push("M" + right.join("L") + "L" + left.reverse().join("L") + "Z");
      right.length = left.length = 0;
    }
  }
  return polygons.join("");
}

// Each sample lives at the calendar midpoint of its own (possibly partial) bin.
function labelPosition(slices, positions, term, halfWidth, halfHeight, occupied) {
  let best;
  for (let i = 0; i < slices.length; i++) {
    if (!slices[i]) continue;
    const y = positions[i].middle;
    const top = y - halfHeight, bottom = y + halfHeight;
    let left = slices[i][term].left, right = slices[i][term].right;
    // Test the full label's height against each segment of both boundaries.
    for (const direction of [-1, 1]) {
      const edge = direction < 0 ? top : bottom;
      let j = i;
      while (true) {
        const k = j + direction;
        const a = slices[j][term];
        if (!slices[k]) {
          if (edge < positions[j].top || edge > positions[j].bottom) right = -Infinity;
          break;
        }
        const b = slices[k][term];
        const t = Math.min(1, (edge - positions[j].middle) / (positions[k].middle - positions[j].middle));
        left = Math.max(left, a.left + (b.left - a.left) * t);
        right = Math.min(right, a.right + (b.right - a.right) * t);
        if (t < 1 || right - left < 2 * halfWidth) break;
        j = k;
      }
    }
    const width = right - left;
    if (width < 2 * halfWidth || (best && width <= best.width)) continue;
    const x = (left + right) / 2;
    if (occupied.some((other) => Math.abs(x - other.x) < halfWidth + other.halfWidth
        && Math.abs(y - other.y) < halfHeight + other.halfHeight)) continue;
    best = { x, y, width, halfWidth, halfHeight };
  }
  return best;
}

function samplePeriods(weeks, columns, start, end, size) {
  // Keep nearby date selections comparable. The outer bins only count visible weeks.
  const anchor = (dayTime("2016-01-04") - dayTime(weeks[0].date)) / (7 * utcDay);
  const result = [];
  let first = start;
  let boundary = anchor + (Math.floor((start - anchor) / size) + 1) * size;
  while (first <= end) {
    const last = Math.min(end, boundary - 1);
    const counts = columns.map(() => 0);
    let papers = 0;
    for (let i = first; i <= last; i++) {
      papers += weeks[i].n;
      columns.forEach((column, j) => { counts[j] += weeks[i].c[column]; });
    }
    result.push({first, last, counts, mentions: sum(counts), papers});
    first = last + 1;
    boundary += size;
  }
  return result;
}

// Choose four equal, readable intervals above the largest observed share.
function shareScale(peak) {
  if (!peak) return 1;
  const quarter = peak / 4;
  const unit = 10 ** Math.floor(Math.log10(quarter));
  const step = [1, 2, 2.5, 5, 10].find(value => value * unit >= quarter);
  return Math.min(1, 4 * step * unit);
}

function setChartMode(interactive) {
  ["filter-toggle", "chart-form", "scale-form", "plot", "key-panel", "early-weeks", "family-control"].forEach((id) => {
    const node = get(id);
    if (node) node.hidden = !interactive;
  });
  get("early-source").hidden = interactive;
  if (!interactive) {
    ["scroll-hint", "chart-footer"].forEach((id) => {
      const node = get(id);
      if (node) node.hidden = true;
    });
    const snapshot = get("chart-fallback");
    if (snapshot) snapshot.hidden = false;
  }
}

async function loadArchive() {
  const timeout = 8000;
  const dataUrl = "data/weeks.json?v=physical-scenes-1";
  // Reuse the same weekly snapshot while a reader moves between trends and the map.
  const cacheKey = "reconstruction-atlas:" + new URL(dataUrl, location.href).href;
  try {
    const cached = JSON.parse(sessionStorage.getItem(cacheKey));
    const age = Date.now() - cached?.loaded;
    if (age >= 0 && age < 5 * 60 * 1000 && cached.archive?.weeks?.length && cached.archive?.terms?.length) {
      return cached.archive;
    }
  } catch { /* Storage can be unavailable in private browsing. */ }
  let timer;
  const abort = typeof AbortController === "function" ? new AbortController() : null;
  const archive = typeof fetch === "function"
    ? fetch(dataUrl, abort ? { signal: abort.signal } : undefined).then((response) => {
        if (!response.ok) throw new Error("Could not load weekly records");
        return response.json();
      })
    : new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open("GET", dataUrl);
        request.timeout = timeout;
        const fail = () => reject(new Error("Could not load weekly records"));
        request.onerror = request.ontimeout = fail;
        request.onload = () => {
          if (request.status < 200 || request.status >= 300) return fail();
          try { resolve(JSON.parse(request.responseText)); }
          catch (error) { reject(error); }
        };
        request.send();
      });
  try {
    const result = await Promise.race([archive, new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("Weekly records timed out"));
        if (abort) abort.abort();
      }, timeout);
    })]);
    if (!result?.weeks?.length || !result.terms?.length) throw new Error("Weekly archive is empty");
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify({loaded: Date.now(), archive: result}));
    } catch { /* The loaded data still works when storage is full or disabled. */ }
    return result;
  } finally {
    clearTimeout(timer);
  }
}

let archivePromise;

async function initializeTrend(signal) {
  if (!archivePromise) {
    archivePromise = loadArchive().catch(error => {
      archivePromise = undefined;
      throw error;
    });
  }
  try {
    const archive = await archivePromise;
    if (!signal.aborted) drawTrend(archive, signal);
  } catch (error) {
    if (signal.aborted) return;
    console.error(error);
    setChartMode(false);
    get("early-source").href = "https://github.com/Leng-mx/reconstruction-atlas/blob/main/data/weeks.json";
    get("plot").setAttribute("aria-busy", "false");
    get("load-error").hidden = false;
  }
}

function drawTrend({terms: vocabulary, weeks}, signal) {
  const view = document.body.dataset.view || (location.pathname.endsWith("/representations.html") ? "representations" : "methods");
  const group = view === "methods" ? "term" : "representation";
  const families = atlasTaxonomy.families[view];
  const allIds = atlasTaxonomy[view];
  const sourceIndex = new Map(vocabulary.map((term, index) => [term.id, index]));
  if (!weeks.length || !allIds.length || allIds.some(id => !sourceIndex.has(id))) {
    throw new Error("Vocabulary does not match the weekly archive");
  }
  const researchConnections = {
    "mllm-reconstruction": "approach-scene-programs",
    "real-to-sim": "rep-simulation-model",
  };
  const chart = get("chart");
  const paperTimeline = get("tip-papers").getAttribute("href");
  const plot = get("plot");
  const canvas = get("plot-canvas");
  const form = get("chart-form");
  const filterToggle = get("filter-toggle");
  const startInput = get("start-date"),
    endInput = get("end-date");
  const windowInput = get("smoothing");
  const errorMessage = get("settings-error");
  const fixedYearsInput = get("fixed-years");
  const sizeError = get("size-error");
  const familyFilter = get("family-filter");
  familyFilter.replaceChildren(new Option("All categories", ""),
    ...families.map(family => new Option(family.label, family.id)));
  let family, columns, terms, palette, corpusShare, scaleMax;
  const lastWeek = weeks.length - 1;
  const overview = weeks.findIndex((w) => w.date >= "2016-01-01");
  const defaultStart = Math.max(0, overview);
  const defaultWindow = 13;
  const firstDate = weeks[0].date;
  const lastDate = dayISO(dayTime(weeks[lastWeek].date) + 6 * utcDay);
  const indices = new Map(weeks.map((w, i) => [w.date, i]));
  let windowSize = defaultWindow;
  let fixedYears = Number(fixedYearsInput.defaultValue);
  let start = defaultStart,
    end = lastWeek;
  let sample = 0;
  let pinned = null;
  // Undefined means no hover; null marks a period with no term under the pointer.
  let over;
  let touchReference = false;
  const tip = get("tip");
  let tipOwner = null, tipTerm = null, tipPeriod = null, closeTimer;
  signal.addEventListener("abort", () => clearTimeout(closeTimer), {once: true});
  let downPointer = null;
  let rows = [];
  let selectedRange;
  let geometry;
  const bandLayers = [];
  let lift;
  const labels = [];
  const keys = [];
  function selectFamily(id) {
    family = families.find(item => item.id === id);
    familyFilter.value = family?.id || "";
    const ids = family?.terms || allIds;
    corpusShare = Boolean(family && ids.length === 1);
    columns = ids.map(termId => sourceIndex.get(termId));
    terms = columns.map(column => vocabulary[column]);
    palette = ids.map(termId => atlasTaxonomy.colors[termId]);
    document.querySelector(".measure-title").textContent = corpusShare ? "Share of corpus papers"
      : family ? "Share within category" : "Share of " + group + " mentions";
    get("gap-label").textContent = corpusShare ? "No corpus papers in period" : "No matching mentions in period";
    hideTip();
    plot.after(tip);
    get("terms").replaceChildren();
    keys.length = 0;
    pinned = null;
    over = undefined;
    calculate();
    buildKeys();
  }

  function calculate() {
    rows = samplePeriods(weeks, columns, start, end, windowSize);
    const counts = columns.map((_, j) => sum(rows.map(row => row.counts[j])));
    selectedRange = {first: start, last: end, counts, mentions: sum(counts), papers: sum(rows.map(row => row.papers))};
    scaleMax = corpusShare ? shareScale(Math.max(...rows.map(row => row.papers ? row.counts[0] / row.papers : 0))) : 1;
    document.querySelectorAll(".ruler .ticks span").forEach((tick, i) => {
      tick.textContent = percentFormat.format(scaleMax * i / 4);
    });
    sample = rows.length - 1;
  }

  function highlight() {
    const active = over === undefined ? pinned : over;
    if (lift) {
      const band = active == null ? null : bandLayers[active];
      if (band?.getAttribute("d")) {
        lift.setAttribute("href", "#" + band.id);
        lift.style.setProperty("--color", palette[active]);
        lift.setAttribute("visibility", "visible");
      } else {
        lift.removeAttribute("href");
        lift.setAttribute("visibility", "hidden");
      }
    }
    bandLayers.forEach((band, j) => {
      const emphasis = active == null ? "neutral" : active === j ? "active" : "muted";
      band.dataset.emphasis = emphasis;
      if (labels[j]) {
        labels[j].dataset.emphasis = emphasis;
        const callout = labels[j].closest(".band-callout");
        if (callout) callout.dataset.emphasis = emphasis;
      }
    });
    keys.forEach((key, j) => {
      key.dataset.emphasis = bandLayers[j]?.dataset.emphasis || "neutral";
      key.dataset.selected = String(active === j);
      if (key.tagName === "BUTTON") key.setAttribute("aria-pressed", String(pinned === j));
    });
  }

  function buildKeys() {
    const groups = new Map();
    for (const category of family ? [family] : families) {
      const section = document.createElement("div");
      section.className = "term-family";
      section.setAttribute("role", "group");
      const label = document.createElement("h3");
      label.id = "key-" + category.id;
      label.className = "family-name";
      label.textContent = category.label;
      section.setAttribute("aria-labelledby", label.id);
      const items = document.createElement("div");
      items.className = "family-terms";
      section.append(label, items);
      get("terms").append(section);
      category.terms.forEach(id => groups.set(id, items));
    }
    terms.forEach((term, j) => {
      const linksToTimeline = term.id === "3dgs";
      const item = document.createElement(linksToTimeline ? "a" : "button");
      item.className = "term";
      item.id = "term-" + term.id;
      item.style.setProperty("--color", palette[j]);
      if (linksToTimeline) {
        item.href = paperTimeline;
        item.setAttribute("aria-label", "3DGS, open the paper timeline");
      } else {
        item.type = "button";
        item.addEventListener("click", (event) => toggleTerm(j, item, event));
      }
      const chip = document.createElement("span");
      chip.className = "swatch";
      const name = document.createElement("span");
      name.className = "term-name";
      name.textContent = displayName(term);
      item.append(chip, name);
      groups.get(term.id).append(item);
      if (linksToTimeline) {
        // Touch readers can inspect the term separately from opening its timeline.
        const info = document.createElement("button");
        info.className = "term-info";
        info.type = "button";
        info.textContent = "ⓘ";
        info.setAttribute("aria-label", "About 3DGS and its paper count");
        info.addEventListener("click", event => toggleTerm(j, info, event));
        listenToKey(info, j);
        item.after(info);
      }
      listenToKey(item, j);
      keys.push(item);
    });
  }

  function sizeOf(value) {
    if (!value || !/^[0-9]+$/.test(value)) return null;
    const size = Number(value);
    return Number.isSafeInteger(size) && size >= 1 ? size : null;
  }

  function readQuery() {
    const params = new URLSearchParams(location.search);
    const indexOfDate = (value) => {
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
      const timestamp = dayTime(value);
      if (!Number.isFinite(timestamp) || dayISO(timestamp) !== value) return undefined;
      if (value < firstDate) return 0;
      if (value > lastDate) return lastWeek;
      return indices.get(mondayOf(value));
    };
    const from = indexOfDate(params.get("from")), to = indexOfDate(params.get("to"));
    const a = from ?? (to !== undefined && to < defaultStart ? 0 : defaultStart);
    const b = to ?? lastWeek;
    if (a <= b) {
      start = a;
      end = b;
    }
    windowSize = sizeOf(params.get("weeks")) ?? defaultWindow;
  }

  function updateSettingsURL() {
    const url = new URL(location.href);
    const values = {
      from: start === defaultStart ? null : weeks[start].date,
      to: end === lastWeek ? null : weeks[end].date,
      weeks: windowSize === defaultWindow ? null : String(windowSize),
    };
    for (const [name, value] of Object.entries(values)) {
      if (value === null) url.searchParams.delete(name);
      else url.searchParams.set(name, value);
    }
    if (family) url.searchParams.set("family", family.id);
    else url.searchParams.delete("family");
    if (url.href !== location.href) {
      history.replaceState(history.state, "", url);
      document.dispatchEvent(new Event("atlas:settings"));
    }
  }

  function syncSettings() {
    startInput.value = weeks[start].date;
    endInput.value = weeks[end].date;
    windowInput.value = windowSize;
    const summary = windowSize + (windowSize === 1 ? " week" : " weeks");
    get("filter-summary").textContent = summary;
    updateSettingsURL();
    filterToggle.setAttribute("aria-label", `Edit date range and weeks per point, ${startInput.value} to ${endInput.value}, ${summary}`);
  }

  filterToggle.addEventListener("click", () => {
    const open = filterToggle.getAttribute("aria-expanded") === "true";
    filterToggle.setAttribute("aria-expanded", String(!open));
  });
  form.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && filterToggle.offsetWidth) {
      filterToggle.setAttribute("aria-expanded", "false");
      filterToggle.focus();
    }
  });

  function clearError() {
    errorMessage.hidden = true;
    [startInput, endInput, windowInput].forEach((input) =>
      input.removeAttribute("aria-invalid"),
    );
  }

  function invalid(input, message) {
    input.setAttribute("aria-invalid", "true");
    errorMessage.textContent = message;
    errorMessage.hidden = false;
  }

  function commit(a, b, size) {
    if (start === a && end === b && windowSize === size) return;
    start = a;
    end = b;
    windowSize = size;
    pinned = null;
    over = undefined;
    calculate();
    updateSettingsURL();
    hideTip();
    draw();
  }

  function applySettings() {
    clearError();
    for (const [input, name] of [
      [startInput, "a start"],
      [endInput, "an end"],
    ]) {
      if (
        !input.value ||
        input.validity.rangeUnderflow ||
        input.validity.rangeOverflow
      ) {
        invalid(
          input,
          `Choose ${name} date from ${firstDate} through ${lastDate}.`,
        );
        return;
      }
    }
    if (startInput.valueAsNumber > endInput.valueAsNumber) {
      invalid(endInput, "The end date must be on or after the start date.");
      return;
    }
    const a = indices.get(mondayOf(startInput.value)),
      b = indices.get(mondayOf(endInput.value));
    if (a === undefined || b === undefined) {
      invalid(
        a === undefined ? startInput : endInput,
        "Choose a date within the archived weeks.",
      );
      return;
    }
    const size = sizeOf(windowInput.value.trim());
    if (!size) {
      invalid(windowInput, "Enter a positive whole number of weeks.");
      return;
    }
    commit(a, b, size);
    return true;
  }

  function applyScale() {
    const years = fixedYearsInput.valueAsNumber;
    if (!fixedYearsInput.validity.valid || !Number.isInteger(years)) {
      fixedYearsInput.setAttribute("aria-invalid", "true");
      sizeError.textContent = `Enter a whole number from ${fixedYearsInput.min} to ${fixedYearsInput.max}.`;
      sizeError.hidden = false;
      return;
    }
    fixedYearsInput.removeAttribute("aria-invalid");
    sizeError.hidden = true;
    fixedYearsInput.value = String(years);
    if (years === fixedYears) return;
    fixedYears = years;
    over = undefined;
    hideTip();
    draw();
  }

  function drawBandLabels(marks, slices, positions) {
    // Keep a separate annotation group so a redraw after fonts load replaces entire callouts.
    marks.querySelector(".band-annotations")?.remove();
    const annotations = element("g", {class: "band-annotations", "aria-hidden": "true"});
    marks.append(annotations);
    labels.length = 0;
    const occupied = [];
    const pending = [];
    const sizes = canvas.clientWidth >= 650 ? [14, 12, 11] : [12, 11, 10];

    function measure(label, lines, size) {
      label.replaceChildren();
      label.setAttribute("font-size", size);
      lines.forEach((line, index) => {
        if (index) label.append(" ");
        label.append(element("tspan", {x: 0, y: index * size * 1.1}, line));
      });
      return label.getBBox();
    }

    function place(label, box, x, y, vertical = false) {
      const dx = -(box.x + box.width / 2), dy = -(box.y + box.height / 2);
      label.setAttribute("transform", `translate(${x} ${y}) rotate(${vertical ? -90 : 0}) translate(${dx} ${dy})`);
      label.removeAttribute("visibility");
    }

    terms.forEach((term, j) => {
      const spans = slices.flatMap((slice, i) => {
        const span = slice?.[j];
        return span && span.right > span.left ? [{
          x: (span.left + span.right) / 2, y: positions[i].middle,
          width: span.right - span.left, sample: i,
        }] : [];
      });
      if (!spans.length) return;
      const name = displayName(term);
      const compact = term.id === "shading" ? "SfS" : term.short || name;
      const label = element("text", {
        class: "band-label", "data-id": term.id, "text-anchor": "middle",
        "dominant-baseline": "central", visibility: "hidden",
      });
      label.style.setProperty("--color", palette[j]);
      annotations.append(label);
      labels[j] = label;

      const variants = [[name]];
      if (compact !== name) variants.push([compact]);
      const words = compact.split(" ");
      if (words.length > 1) {
        // Split at the space closest to the middle, keeping complete words on each line.
        const split = words.slice(1).reduce((best, _, i) =>
          Math.abs(words.slice(0, i + 1).join(" ").length - compact.length / 2) <
          Math.abs(words.slice(0, best).join(" ").length - compact.length / 2) ? i + 1 : best, 1);
        variants.push([words.slice(0, split).join(" "), words.slice(split).join(" ")]);
      }
      const layouts = variants.map(lines => ({lines, vertical: false}));
      layouts.push({lines: [compact], vertical: true});
      for (const {lines, vertical} of layouts) {
        for (const size of sizes) {
          const box = measure(label, lines, size);
          const halfWidth = (vertical ? box.height : box.width) / 2 + 2;
          const halfHeight = (vertical ? box.width : box.height) / 2 + 1.5;
          const position = labelPosition(slices, positions, j, halfWidth, halfHeight, occupied);
          if (position) {
            place(label, box, position.x, position.y, vertical);
            occupied.push(position);
            return;
          }
        }
      }
      pending.push({j, label, name: term.short || name, spans});
    });

    // A tag with a leader preserves the true width of ribbons thinner than a letter.
    for (const {j, label, name, spans} of pending) {
      const box = measure(label, [name], 11);
      const halfWidth = box.width / 2 + 4, halfHeight = box.height / 2 + 2;
      const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
      let tag;
      for (const anchor of spans.sort((a, b) => b.width - a.width)) {
        // At coarse zoom several narrow bands can peak on the same date.
        // Try the nearest clear row above or below each existing label.
        const rowCandidates = [anchor.y, anchor.y - 2 * halfHeight, anchor.y + 2 * halfHeight];
        for (const other of occupied) {
          rowCandidates.push(other.y - other.halfHeight - halfHeight - 3,
            other.y + other.halfHeight + halfHeight + 3);
        }
        rowCandidates.sort((a, b) => Math.abs(a - anchor.y) - Math.abs(b - anchor.y));
        for (const row of rowCandidates) {
          const y = clamp(row, halfHeight + 1, geometry.height - halfHeight - 1);
          for (const side of [1, -1]) {
            const x = clamp(anchor.x + side * (halfWidth + 9),
              geometry.axis + halfWidth + 1, geometry.width - halfWidth - 1);
            const edgeX = clamp(anchor.x, x - halfWidth, x + halfWidth);
            const edgeY = clamp(anchor.y, y - halfHeight, y + halfHeight);
            if (Math.hypot(edgeX - anchor.x, edgeY - anchor.y) < 4) continue;
            if (occupied.some(p => Math.abs(x - p.x) < halfWidth + p.halfWidth + 2 &&
                Math.abs(y - p.y) < halfHeight + p.halfHeight + 2)) continue;
            tag = {x, y, halfWidth, halfHeight, edgeX, edgeY, anchor};
            break;
          }
          if (tag) break;
        }
        if (tag) break;
      }
      if (!tag) {
        label.remove();
        delete labels[j];
        continue;
      }
      const {x, y, edgeX, edgeY, anchor} = tag;
      const color = palette[j];
      const linksToTimeline = terms[j].id === "3dgs";
      const callout = element(linksToTimeline ? "a" : "g", {class: "band-callout", "data-id": terms[j].id,
        "data-term": j, "data-sample": anchor.sample});
      if (linksToTimeline) {
        callout.setAttribute("href", paperTimeline);
        // The ribbon already supplies the keyboard link for this annotation.
        callout.setAttribute("tabindex", "-1");
      }
      callout.style.setProperty("--color", color);
      callout.append(
        element("line", {class: "label-leader", x1: anchor.x, y1: anchor.y,
          x2: edgeX, y2: edgeY, stroke: "#382e24", "stroke-width": 1}),
        element("circle", {class: "label-anchor", cx: anchor.x, cy: anchor.y, r: 2,
          fill: color, stroke: "#fffbef", "stroke-width": 0.8}),
        element("rect", {class: "label-plate", x: x - halfWidth, y: y - halfHeight,
          width: 2 * halfWidth, height: 2 * halfHeight, rx: 2, fill: color, "pointer-events": "all"}),
        label,
      );
      annotations.append(callout);
      place(label, box, x, y);
      occupied.push(tag, {x: anchor.x, y: anchor.y, halfWidth: 2, halfHeight: 2});
    }
  }

  function draw() {
    const length = end - start + 1;
    const short = length < 105;
    plot.dataset.ticks = short ? "months" : "years";
    const axis = parseFloat(getComputedStyle(plot).getPropertyValue("--axis"));
    const width = Math.max(axis + 1, canvas.clientWidth);
    const overflow = width > plot.clientWidth;
    plot.tabIndex = overflow ? 0 : -1;
    get("scroll-hint").hidden = !overflow;
    if (overflow) plot.setAttribute("aria-describedby", "scroll-hint");
    else plot.removeAttribute("aria-describedby");
    // Quantize the mean Gregorian year to whole plotted weeks. Beyond the
    // threshold, preserve the pixels per week reached at that span.
    const fixedWeeks = Math.round(fixedYears * 365.2425 / 7);
    const baseHeight = Math.max(350, Math.min(650, (plot.clientWidth - axis) * 0.70));
    const height = Math.round(baseHeight * Math.max(1, length / fixedWeeks));
    const w = width - axis;
    const rowH = height / length;
    const positions = rows.map(({first, last}) => {
      const top = (first - start) * rowH, bottom = (last + 1 - start) * rowH;
      return {top, bottom, middle: (top + bottom) / 2};
    });
    geometry = { axis, height, width, rowH, positions };
    chart.dataset.nodeCount = String(rows.length);
    const scope = family?.label || (view === "methods" ? "Research" : "Representations");
    const metric = corpusShare ? "share of corpus papers" : "share of mentions";
    chart.setAttribute("aria-label", `${scope}, ${metric} across ${rows.length} periods of up to ${windowSize} weeks`);
    get("figure-desc").textContent = (corpusShare
      ? `Time increases downward. Band width shows the share of all corpus papers in each period mentioning this term, on a scale from zero to ${percentFormat.format(scaleMax)}.`
      : "Time increases downward. Each band shows a share of the term mentions in view.") +
      " Focus a term below the chart and use the arrow keys to explore the periods.";
    chart.setAttribute("viewBox", "0 0 " + width + " " + height);
    chart.style.height = height + "px";
    Array.from(chart.children).forEach((node) => {
      if (node.localName === "g" || node.localName === "defs") node.remove();
    });
    const defs = element("defs");
    const hatch = element("pattern", {
      id: "hatch",
      width: 7,
      height: 7,
      patternUnits: "userSpaceOnUse",
    });
    hatch.append(
      element("path", {
        d: "M-1 1l2-2M0 7l7-7m-1 8l2-2",
        fill: "none",
        stroke: "#b5a588",
        "stroke-width": 0.65,
      }),
    );
    defs.append(hatch);
    chart.append(defs);
    const back = element("g");
    const bands = element("g");
    const marks = element("g", { "pointer-events": "none" });
    lift = element("use", {class: "band-lift", "pointer-events": "none", "aria-hidden": "true", visibility: "hidden"});
    // Keep the hit-tested bands and the share grid fixed while the active band casts its shadow.
    bands.append(lift);
    chart.append(back, bands, marks);
    back.append(
      element("rect", { x: axis, y: 0, width: w, height, fill: "#e8dcc4" }),
    );
    const slices = rows.map((row, i) => {
      const total = corpusShare ? row.papers : row.mentions;
      if (!total) {
        const {top, bottom} = positions[i];
        back.append(element("rect", {x: axis, y: top, width: w, height: bottom - top, fill: "url(#hatch)"}));
        return null;
      }
      let x = axis;
      return row.counts.map((count) => {
        const left = x;
        x += w * count / total / scaleMax;
        return { left, right: x };
      });
    });
    get("chart-footer").hidden = !slices.includes(null);
    bandLayers.length = 0;
    for (let j = 0; j < terms.length; j++) {
      const band = element("path", {
        class: "band",
        id: "ribbon-" + terms[j].id,
        d: bandPath(slices, j, positions),
        fill: palette[j],
        "data-term": j,
        "data-id": terms[j].id,
      });
      band.style.setProperty("--color", palette[j]);
      if (terms[j].id === "3dgs" && band.getAttribute("d")) {
        const link = element("a", {href: paperTimeline, "aria-label": "Open the 3DGS paper timeline"});
        link.append(band);
        bands.insertBefore(link, lift);
      } else bands.insertBefore(band, lift);
      bandLayers.push(band);
    }
    // Subdivide the four labelled intervals on the active share scale.
    const wideGrid = w >= 720;
    const divisionsPerQuarter = wideGrid ? 5 : 2;
    const divisions = 4 * divisionsPerQuarter;
    plot.style.setProperty("--minor-tick-step", `${100 / divisions}%`);
    for (let i = 1; i < divisions; i++) {
      const x = axis + w * i / divisions;
      marks.append(element("line", {
        class: i % divisionsPerQuarter === 0 ? "share-rule major" : "share-rule",
        x1: x, x2: x, y1: 0, y2: height,
      }));
    }
    rows.forEach((row, i) => {
      const y = positions[i].middle;
      marks.append(element("line", {
        class: "sample-tick", x1: axis - 5, x2: axis - 2, y1: y, y2: y,
        stroke: "#a79574", "stroke-width": 1,
        visibility: positions[i].bottom - positions[i].top >= 4 ? "visible" : "hidden",
        "data-start": weeks[row.first].date, "data-end": weeks[row.last].date,
      }));
    });
    const tickSpacing = short ? 29 : 14;
    const minGridGap = wideGrid ? 12 : 18;
    const monthHeight = rowH * (365.2425 / 12 / 7);
    const monthStep = [1, 3, 6].find(step => step * monthHeight >= minGridGap);
    let lastTick = -tickSpacing;
    let lastGuide = -minGridGap;
    for (let i = 0; i < length; i++) {
      const date = weeks[start + i].date;
      const previous = i ? weeks[start + i - 1].date : "";
      const boundary = short
        ? date.slice(0, 7) !== previous.slice(0, 7)
        : date.slice(0, 4) !== previous.slice(0, 4);
      const y = i * rowH;
      if (boundary && y - lastTick >= tickSpacing && height - y > 16) {
        const label = short
          ? new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", {
              month: "short",
              year: "2-digit",
              timeZone: "UTC",
            })
          : date.slice(0, 4);
        const major = short
          ? ["01", "07"].includes(date.slice(5, 7))
          : Number(date.slice(0, 4)) % 5 === 0;
        marks.append(
          element("text", { x: 0, y: y + 12, class: major ? "year-label major" : "year-label" }, label),
        );
        marks.append(
          element("line", {
            class: major ? "time-rule major" : "time-rule",
            x1: axis - 8,
            x2: width,
            y1: y,
            y2: y,
          }),
        );
        lastTick = y;
        lastGuide = y;
      } else if (y - lastGuide >= minGridGap && height - y >= minGridGap / 2) {
        const month = Number(date.slice(5, 7));
        const startsMonth = date.slice(0, 7) !== previous.slice(0, 7);
        const monthGuide = startsMonth && monthStep && (month - 1) % monthStep === 0;
        // For close-up views, the first and third archive Mondays split each month.
        const day = Number(date.slice(8));
        const weekGuide = short && (rowH >= minGridGap ||
          (2 * rowH >= minGridGap && day >= 15 && day <= 21));
        if (monthGuide || weekGuide) {
          marks.append(element("line", {
            class: "time-guide", x1: axis, x2: width, y1: y, y2: y,
          }));
          lastGuide = y;
        }
      }
    }
    drawBandLabels(marks, slices, positions);
    if (document.fonts?.status === "loading") {
      document.fonts.ready.then(() => {
        if (signal.aborted || !marks.isConnected) return;
        drawBandLabels(marks, slices, positions);
        highlight();
      });
    }
    marks.append(
      element("line", {
        id: "week-line",
        x1: axis,
        x2: width,
        y1: 0,
        y2: 0,
        stroke: "#2c2416",
        "stroke-width": 1.25,
        visibility: "hidden",
      }),
    );
    highlight();
  }

  function hideTip() {
    clearTimeout(closeTimer);
    tip.hidden = true;
    touchReference = false;
    if (tipOwner) tipOwner.removeAttribute("aria-details");
    tipOwner = null;
    tipTerm = null;
    tipPeriod = null;
    const line = get("week-line");
    if (line) line.setAttribute("visibility", "hidden");
  }

  function endHover() {
    pinned = null;
    over = undefined;
    hideTip();
    highlight();
  }

  function leaveTrigger(event) {
    if (signal.aborted || tip.contains(event.relatedTarget)) return;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (!tip.contains(document.activeElement) && !tip.matches(":hover")) endHover();
    }, 180);
  }

  function pointSample(event) {
    const box = chart.getBoundingClientRect();
    const x = ((event.clientX - box.left) * geometry.width) / box.width;
    if (x < geometry.axis) return false;
    const y = ((event.clientY - box.top) * geometry.height) / box.height;
    const week = Math.max(start, Math.min(end, start + Math.floor(y / geometry.rowH)));
    const size = windowSize;
    sample = week <= rows[0].last ? 0 : 1 + Math.floor((week - rows[0].last - 1) / size);
    return true;
  }

  function locate() {
    const y = geometry.positions[sample].middle;
    const line = get("week-line");
    line.setAttribute("y1", y);
    line.setAttribute("y2", y);
    line.setAttribute("visibility", "visible");
  }

  function placeTip(owner, point) {
    const view = window.visualViewport;
    const left = view ? view.offsetLeft : 0,
      top = view ? view.offsetTop : 0;
    const right = left + (view ? view.width : innerWidth),
      bottom = top + (view ? view.height : innerHeight);
    const box = tip.getBoundingClientRect();
    const anchor = point || owner.getBoundingClientRect();
    let x, y;
    if (point) {
      x = anchor.left + 8;
      if (x + box.width > right - 5) x = anchor.left - box.width - 8;
      y = anchor.top + 5;
      if (y + box.height > bottom - 5) y = anchor.top - box.height - 5;
    } else {
      // Keep the entire row available when moving between legend terms.
      x = anchor.left + (anchor.width - box.width) / 2;
      y = anchor.bottom + 6;
      if (y + box.height > bottom - 5) y = anchor.top - box.height - 6;
    }
    tip.style.left = Math.max(left + 5, Math.min(right - box.width - 5, x)) + "px";
    tip.style.top = Math.max(top + 5, Math.min(bottom - box.height - 5, y)) + "px";
  }

  function showTerm(id, owner, {period = rows[sample], point, fromTouch = false} = {}) {
    clearTimeout(closeTimer);
    touchReference = fromTouch;
    const sameTerm = tipOwner === owner && tipTerm === id && !tip.hidden;
    if (!sameTerm || tipPeriod !== period) {
      over = id;
      highlight();
      if (period === selectedRange) get("week-line").setAttribute("visibility", "hidden");
      else locate();
      const lastDay = dayISO(dayTime(weeks[period.last].date) + 6 * utcDay);
      const total = corpusShare ? period.papers : period.mentions;
      const denominator = corpusShare ? "corpus papers" : (family ? "category" : group) + " mentions";
      get("tip-period").textContent = formatDate(weeks[period.first].date) + " – " + formatDate(lastDay);
      if (total) {
        const share = corpusShare ? percentFormat.format(period.counts[id] / total) : percent(period.counts[id], total);
        get("tip-metric").textContent = countLabel(period.counts[id], "paper") + " · " + share + " of " + denominator;
      } else {
        get("tip-metric").textContent = (period === selectedRange ? "0 papers · " : "") + "No " + denominator;
      }
      tipPeriod = period;
    }
    if (sameTerm) {
      // Keep a still target for the source link while the pointer inspects nearby periods.
      if (point) {
        const rect = tip.getBoundingClientRect();
        if (
          point.left < rect.left - 150 ||
          point.left > rect.right + 150 ||
          point.top < rect.top - 110 ||
          point.top > rect.bottom + 110
        )
          placeTip(owner, point);
      }
      return;
    }
    if (tipOwner) tipOwner.removeAttribute("aria-details");
    tipOwner = owner;
    tipTerm = id;
    const term = terms[id];
    const ref = typeof termReferences === "undefined" ? null : termReferences[term.id];
    tip.style.setProperty("--color", palette[id]);
    get("tip-name").textContent = term.id === "depth" ? displayName(term) : term.name;
    get("tip-definition").textContent = ref ? ref.definition : term.description;
    const source = get("tip-source");
    const url = ref ? ref.url : term.firstObserved?.arxiv;
    source.hidden = !url;
    if (url) {
      source.href = url;
      source.textContent = ref ? ref.citation : "First mention in this archive";
    } else source.removeAttribute("href");
    const connections = get("tip-connections");
    get("tip-papers").hidden = term.id !== "3dgs" && term.id !== "4dgs";
    const graphNode = view === "representations" || term.id === "depth"
      ? "rep-" + term.id : researchConnections[term.id];
    connections.hidden = !graphNode;
    if (connections.hidden) connections.removeAttribute("href");
    else {
      connections.href = "relationships.html#" + graphNode;
      connections.textContent = term.id === "depth" ? "Depth map connections" : "See connections";
    }
    // Keep the links next in keyboard order after their trigger.
    (chart.contains(owner) ? plot : owner).after(tip);
    owner.setAttribute("aria-details", "tip");
    tip.hidden = false;
    placeTip(owner, point);
  }

  function toggleTerm(id, owner, event) {
    pinned = pinned === id ? null : id;
    const fromTouch =
      event.pointerType === "touch" || (event.detail > 0 && downPointer === "touch");
    downPointer = null;
    if (pinned === null && fromTouch) {
      endHover();
    } else {
      showTerm(id, owner, {period: selectedRange, fromTouch});
      highlight();
    }
  }

  function listenToKey(owner, id) {
    owner.addEventListener("keydown", (event) => {
      const step = {ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1}[event.key];
      if (!step && event.key !== "Home" && event.key !== "End") return;
      event.preventDefault();
      if (event.key === "Home") sample = 0;
      else if (event.key === "End") sample = rows.length - 1;
      else sample = Math.max(0, Math.min(rows.length - 1, sample + step));
      showTerm(id, owner);
    });
    owner.addEventListener("pointerdown", (event) => {
      downPointer = event.pointerType;
    });
    owner.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "touch") showTerm(id, owner, {period: selectedRange});
    });
    owner.addEventListener("pointerleave", (event) => {
      if (event.pointerType !== "touch") leaveTrigger(event);
    });
    owner.addEventListener("focus", () => {
      const strip = get("terms");
      const bounds = strip.getBoundingClientRect(), item = owner.getBoundingClientRect();
      if (item.left < bounds.left) strip.scrollLeft += item.left - bounds.left;
      else if (item.right > bounds.right) strip.scrollLeft += item.right - bounds.right;
      showTerm(id, owner, {period: selectedRange});
    });
    owner.addEventListener("blur", leaveTrigger);
  }

  tip.addEventListener("pointerenter", () => clearTimeout(closeTimer));
  tip.addEventListener("focusin", () => clearTimeout(closeTimer));
  tip.addEventListener("pointerleave", leaveTrigger);
  tip.addEventListener("focusout", leaveTrigger);

  function hitBand(target) {
    const tag = target.closest(".band-callout");
    if (!tag) return target.closest(".band");
    sample = Number(tag.dataset.sample);
    return bandLayers[Number(tag.dataset.term)];
  }

  chart.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    if (!pointSample(event)) {
      endHover();
      return;
    }
    const path = hitBand(event.target);
    if (path || corpusShare)
      showTerm(path ? Number(path.dataset.term) : 0, path || chart, {
        point: {left: event.clientX, top: event.clientY},
      });
    else {
      over = null;
      hideTip();
      highlight();
      locate();
    }
  });
  chart.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") leaveTrigger(event);
  });
  chart.addEventListener("focusin", (event) => {
    const path = event.target.querySelector(".band");
    if (path) showTerm(Number(path.dataset.term), event.target);
  });
  chart.addEventListener("focusout", leaveTrigger);
  chart.addEventListener("pointerdown", (event) => {
    downPointer = event.pointerType;
  });
  chart.addEventListener("pointercancel", () => {
    downPointer = null;
    endHover();
  });
  chart.addEventListener("click", (event) => {
    const fromTouch =
      event.pointerType === "touch" || (downPointer === "touch" && event.detail > 0);
    downPointer = null;
    if (event.target.closest("a") || !pointSample(event)) return;
    const path = hitBand(event.target);
    if (!path && !corpusShare) {
      over = null;
      pinned = null;
      hideTip();
      highlight();
      locate();
      return;
    }
    const id = path ? Number(path.dataset.term) : 0;
    pinned = id;
    showTerm(id, path || chart, {point: {left: event.clientX, top: event.clientY}, fromTouch});
    highlight();
  });

  document.addEventListener("pointerdown", (event) => {
    if (
      !tip.hidden &&
      !tip.contains(event.target) &&
      !event.target.closest(".band,.band-callout,.term,.term-info")
    )
      endHover();
  }, {signal});
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || tip.hidden) return;
    if (tip.contains(document.activeElement)) {
      const trigger = chart.contains(tipOwner) ? tipOwner.closest("a") || plot : tipOwner;
      trigger.focus({ preventScroll: true });
    }
    endHover();
  }, {signal});
  // Dismiss touch notes when the reader swipes the chart.
  document.addEventListener(
    "touchmove",
    () => {
      if (touchReference) endHover();
    },
    { passive: true, signal },
  );
  window.addEventListener(
    "scroll",
    (event) => {
      if (
        tip.hidden ||
        touchReference ||
        (event.target instanceof Node && tip.contains(event.target))
      )
        return;
      if (tipOwner === document.activeElement || tip.contains(document.activeElement) || tipOwner?.matches(".term:hover"))
        placeTip(tipOwner);
      else endHover();
    },
    { capture: true, passive: true, signal },
  );

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (applySettings()) syncSettings();
  });
  form.addEventListener("input", clearError);
  form.addEventListener("change", applySettings);
  form.addEventListener("focusout", (event) => {
    if (event.target.matches("input") && applySettings()) syncSettings();
  }, {signal});
  get("scale-form").addEventListener("submit", (event) => {
    event.preventDefault();
    applyScale();
  });
  fixedYearsInput.addEventListener("change", applyScale);
  fixedYearsInput.addEventListener("blur", applyScale, {signal});
  fixedYearsInput.addEventListener("input", () => {
    fixedYearsInput.removeAttribute("aria-invalid");
    sizeError.hidden = true;
  });
  windowInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (applySettings()) syncSettings();
  });
  get("early-weeks").addEventListener("click", () => {
    clearError();
    commit(0, lastWeek, windowSize);
    syncSettings();
    plot.focus({ preventScroll: true });
  });

  readQuery();
  selectFamily(new URLSearchParams(location.search).get("family"));
  familyFilter.addEventListener("change", () => {
    selectFamily(familyFilter.value);
    // A stale term hash would re-open the previous category on refresh.
    if (location.hash.startsWith("#term-") && !keys.some(key => "#" + key.id === location.hash)) {
      const url = new URL(location.href);
      url.hash = "";
      history.replaceState(history.state, "", url);
    }
    updateSettingsURL();
    draw();
  });
  [startInput, endInput].forEach((input) => {
    input.min = firstDate;
    input.max = lastDate;
  });
  syncSettings();
  fixedYearsInput.value = String(fixedYears);
  const n = sum(weeks.map((w) => w.n)).toLocaleString("en-US");
  get("paper-count").textContent = n + " arXiv papers";
  get("sample").textContent =
    `First arXiv submissions from ${formatDate(firstDate)} to ${formatDate(lastDate)}, grouped by UTC week.`;
  const methodNotes = get("method-notes");
  function followAtlasLink() {
    if (location.hash === "#method") methodNotes.open = true;
    if (!location.hash.startsWith("#term-")) return;
    const id = location.hash.slice("#term-".length);
    if (family && allIds.includes(id) && !family.terms.includes(id)) {
      selectFamily(families.find(item => item.terms.includes(id)).id);
      updateSettingsURL();
      draw();
    }
    const index = keys.findIndex(key => "#" + key.id === location.hash);
    if (index < 0) {
      // Keep links to the original combined atlas pointing at their actual series.
      const other = view === "methods" ? "representations" : "methods";
      if (atlasTaxonomy[other].some(id => location.hash === "#term-" + id)) {
        const path = other === "methods" ? "index.html" : "representations.html";
        const url = new URL(path, location.href);
        url.search = location.search;
        url.searchParams.delete("family");
        url.hash = location.hash;
        if (window.atlasNavigate) window.atlasNavigate(url, {replace: true});
        else location.replace(url);
      }
      return;
    }
    for (let i = rows.length - 1; i >= 0; i--) {
      if (rows[i].counts[index]) {
        sample = i;
        break;
      }
    }
    pinned = index;
    keys[index].scrollIntoView({block: "nearest", inline: "nearest"});
    keys[index].focus({preventScroll: true});
    showTerm(index, keys[index]);
  }
  window.addEventListener("hashchange", followAtlasLink, {signal});
  setChartMode(true);
  draw();
  plot.setAttribute("aria-busy", "false");
  let measured = [plot.clientWidth, canvas.clientWidth];
  const redraw = () => {
    if (signal.aborted) return;
    const next = [plot.clientWidth, canvas.clientWidth];
    if (next.every((width, i) => width === measured[i])) return;
    measured = next;
    over = undefined;
    hideTip();
    draw();
  };
  if (typeof ResizeObserver === "function") {
    const resize = new ResizeObserver(redraw);
    resize.observe(plot);
    resize.observe(canvas);
    signal.addEventListener("abort", () => resize.disconnect(), {once: true});
  } else {
    window.addEventListener("resize", redraw, {signal});
    canvas.addEventListener("pointerup", redraw);
  }
  const snapshot = get("chart-fallback");
  if (snapshot) snapshot.hidden = true;
  followAtlasLink();
}
