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

function edgePath(points, command, smooth) {
  const coordinate = ([x, y]) => x.toFixed(2) + "," + y.toFixed(2);
  let path = command + coordinate(points[0]);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (!smooth || a[0] === b[0]) {
      path += "L" + coordinate(b);
      continue;
    }
    // Time runs linearly; the same bounded easing of x keeps stacked edges ordered.
    const third = (b[1] - a[1]) / 3;
    path += "C" + coordinate([a[0], a[1] + third]) + " "
      + coordinate([b[0], b[1] - third]) + " " + coordinate(b);
  }
  return path;
}

function bandPaths(slices, term, positions, bevel, smooth) {
  const fills = [], lights = [], shades = [];
  const at = (i) => slices[i] && slices[i][term];
  const hasSpan = (span) => span && span.right > span.left;
  let right = [], left = [], lightEdge = [], shadeEdge = [];
  const polygon = (outward, back) => edgePath(outward, "M", smooth) + edgePath(back, "L", smooth) + "Z";
  const add = (span, y) => {
    const width = span.right - span.left;
    // Each face stays inside the measured band and tapers to zero with its share.
    right.push([span.right, y]);
    left.push([span.left, y]);
    lightEdge.push([span.left + Math.min(bevel * 0.7, width * 0.14), y]);
    shadeEdge.push([span.right - Math.min(bevel, width * 0.18), y]);
  };
  for (let i = 0; i < slices.length; i++) {
    const span = at(i);
    if (!hasSpan(span)) continue;
    const previous = at(i - 1),
      next = at(i + 1);
    // At an observed zero the ribbon converges at the shared boundary. At a gap
    // it ends at the edge of its own period, leaving the entire gap undrawn.
    if (!right.length) {
      add(previous || span, previous ? positions[i - 1].middle : positions[i].top);
    }
    add(span, positions[i].middle);
    if (!hasSpan(next)) {
      add(next || span, next ? positions[i + 1].middle : positions[i].bottom);
      left.reverse();
      fills.push(polygon(right, left));
      lights.push(polygon(lightEdge, left));
      shades.push(polygon(right, shadeEdge.reverse()));
      right = [];
      left = [];
      lightEdge = [];
      shadeEdge = [];
    }
  }
  return { fill: fills.join(""), light: lights.join(""), shade: shades.join("") };
}

function labelTone(color) {
  const linear = (hex) => {
    const s = parseInt(hex, 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const luminance = (color) =>
    0.2126 * linear(color.slice(1, 3)) +
    0.7152 * linear(color.slice(3, 5)) +
    0.0722 * linear(color.slice(5, 7));
  const bg = luminance(color);
  return (bg + 0.05) / (luminance("#172c26") + 0.05) >= 1.05 / (bg + 0.05)
    ? "dark"
    : "light";
}

// Each sample lives at the calendar midpoint of its own (possibly partial) bin.
function labelPosition(slices, positions, term, halfWidth, halfHeight, occupied, smooth) {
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
        const weight = smooth ? t * t * (3 - 2 * t) : t;
        left = Math.max(left, a.left + (b.left - a.left) * weight);
        right = Math.min(right, a.right + (b.right - a.right) * weight);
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
  const dataUrl = "data/weeks.json?v=taxonomy-2";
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
    if (result.weeks?.length && result.terms?.length) {
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify({loaded: Date.now(), archive: result}));
      } catch { /* The loaded data still works when storage is full or disabled. */ }
    }
    return result;
  } finally {
    clearTimeout(timer);
  }
}

async function init() {
  const { terms: vocabulary, weeks } = await loadArchive();
  const view = document.body.dataset.view || (location.pathname.endsWith("/representations.html") ? "representations" : "methods");
  const group = view === "methods" ? "term" : "representation";
  const families = atlasTaxonomy.families[view];
  const allIds = atlasTaxonomy[view];
  const sourceIndex = new Map(vocabulary.map((term, index) => [term.id, index]));
  if (!weeks.length || !allIds.length || allIds.some(id => !sourceIndex.has(id))) {
    throw new Error("Vocabulary does not match the weekly archive");
  }
  const chart = get("chart");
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
  const chartLinks = Array.from(document.querySelectorAll('.view-nav a[href="./"], .view-nav a[href="representations.html"]'),
    link => ({link, path: link.getAttribute("href")}));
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
  let downPointer = null;
  let rows = [];
  let selectedRange;
  let geometry;
  const bandLayers = [];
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
    bandLayers.forEach((layer, j) => {
      const opacity = active === null || j === active ? "1" : ".45";
      layer.style.opacity = opacity;
      if (labels[j]) labels[j].style.opacity = opacity;
    });
    keys.forEach((key, j) => {
      key.dataset.selected = String(active === j);
      if (key.tagName === "BUTTON")
        key.setAttribute("aria-pressed", String(pinned === j));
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
      const goesToPapers = term.id === "3dgs";
      const item = document.createElement(goesToPapers ? "a" : "button");
      item.className = "term";
      item.id = "term-" + term.id;
      item.style.setProperty("--color", palette[j]);
      if (goesToPapers) {
        item.href = "3dgs.html";
        item.setAttribute("aria-label", term.name + ", open conference paper timeline");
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
      if (goesToPapers) {
        const icon = element("svg", {
          class: "term-link",
          viewBox: "0 0 16 16",
          fill: "none",
          stroke: "currentColor",
          "aria-hidden": "true",
        });
        icon.append(
          element("path", {
            d: "M6.5 9.5l3-3m-5 1-1.2 1.2a2.8 2.8 0 0 0 4 4l2-2m-2.6-5 2-2a2.8 2.8 0 0 1 4 4l-1.3 1.3",
          }),
        );
        item.append(icon);
        const group = document.createElement("div");
        group.className = "term-tools";
        const info = document.createElement("button");
        info.type = "button";
        info.className = "term-info";
        const infoIcon = element("svg", {
          width: 16, height: 16, viewBox: "0 0 16 16", fill: "none",
          stroke: "currentColor", "stroke-width": 1.3, "aria-hidden": "true",
        });
        infoIcon.append(
          element("circle", { cx: 8, cy: 8, r: 6.25 }),
          element("path", { d: "M8 7.2v4m0-6.5v.3", "stroke-linecap": "round" }),
        );
        info.append(infoIcon);
        info.setAttribute("aria-label", "About " + term.name);
        info.addEventListener("click", (event) => toggleTerm(j, info, event));
        listenToKey(info, j);
        group.append(item, info);
        groups.get(term.id).append(group);
      } else {
        groups.get(term.id).append(item);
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

  function updateLinks() {
    const url = new URL(location.href);
    const query = new URLSearchParams();
    const values = {
      from: start === defaultStart ? null : weeks[start].date,
      to: end === lastWeek ? null : weeks[end].date,
      weeks: windowSize === defaultWindow ? null : String(windowSize),
    };
    for (const [name, value] of Object.entries(values)) {
      if (value === null) url.searchParams.delete(name);
      else {
        url.searchParams.set(name, value);
        query.set(name, value);
      }
    }
    if (family) url.searchParams.set("family", family.id);
    else url.searchParams.delete("family");
    if (url.href !== location.href) history.replaceState(history.state, "", url);
    chartLinks.forEach(({link, path}) => {
      const params = new URLSearchParams(query);
      if (family && link.getAttribute("aria-current") === "page") params.set("family", family.id);
      const search = params.toString();
      link.setAttribute("href", path + (search ? "?" + search : ""));
    });
  }

  function syncSettings() {
    startInput.value = weeks[start].date;
    endInput.value = weeks[end].date;
    windowInput.value = windowSize;
    const summary = windowSize + (windowSize === 1 ? " week" : " weeks");
    get("filter-summary").textContent = summary;
    updateLinks();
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
    updateLinks();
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
    labels.length = 0;
    const occupied = [];
    const sizes = canvas.clientWidth >= 650 ? [19, 17, 15, 13, 11] : [15, 13, 12, 11];
    terms.forEach((term, j) => {
      const name = displayName(term);
      const label = element(
        "text",
        {
          class: "band-label",
          stroke: palette[j],
          "data-tone": labelTone(palette[j]),
          "text-anchor": "middle",
          "dominant-baseline": "central",
          "aria-hidden": "true",
          visibility: "hidden",
        },
        name,
      );
      marks.append(label);
      for (const size of sizes) {
        label.setAttribute("font-size", size);
        const textWidth =
          label.getComputedTextLength() || name.length * size * 0.63;
        const position = labelPosition(
          slices,
          positions,
          j,
          textWidth / 2 + 4,
          size * 0.58 + 2,
          occupied,
          windowSize > 1,
        );
        if (!position) continue;
        label.setAttribute("x", position.x.toFixed(2));
        label.setAttribute("y", position.y.toFixed(2));
        label.removeAttribute("visibility");
        occupied.push(position);
        labels[j] = label;
        return;
      }
      label.remove();
    });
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
    const height = Math.round(574 * Math.max(1, length / fixedWeeks));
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
        stroke: "#c8c5b6",
        "stroke-width": 0.65,
      }),
    );
    defs.append(hatch);
    chart.append(defs);
    const back = element("g");
    const bands = element("g");
    const marks = element("g", { "pointer-events": "none" });
    chart.append(back, bands, marks);
    back.append(
      element("rect", { x: axis, y: 0, width: w, height, fill: "#f7f3e8" }),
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
    const bevel = Math.min(2.8, Math.max(1.4, w * 0.003));
    bandLayers.length = 0;
    for (let j = 0; j < terms.length; j++) {
      const surfaces = bandPaths(slices, j, positions, bevel, windowSize > 1);
      const layer = element("g", { class: "band-layer" });
      const path = element("path", {
        d: surfaces.fill,
        fill: palette[j],
        class: "band",
        "data-term": j,
        "data-id": terms[j].id,
      });
      layer.append(path);
      if (surfaces.fill) {
        const relief = element("g", { "aria-hidden": "true", "pointer-events": "none" });
        relief.append(
          element("path", { class: "band-light", d: surfaces.light, fill: "#fff8e8", "fill-opacity": 0.52 }),
          element("path", { class: "band-shade", d: surfaces.shade, fill: "#263d36", "fill-opacity": 0.20 }),
        );
        layer.append(relief);
      }
      if (terms[j].id === "3dgs") {
        path.dataset.link = "true";
        const link = element("a", {
          href: "3dgs.html",
          "aria-label": "Open 3DGS paper timeline",
        });
        link.append(layer);
        bands.append(link);
      } else bands.append(layer);
      bandLayers.push(layer);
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
        stroke: "#768b79", "stroke-width": 1,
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
    marks.append(
      element("line", {
        id: "week-line",
        x1: axis,
        x2: width,
        y1: 0,
        y2: 0,
        stroke: "#264439",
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
    if (tip.contains(event.relatedTarget)) return;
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
    } else if (anchor.left - box.width - 6 >= left) {
      // Place a legend note beside its row so the neighboring terms remain accessible.
      x = anchor.left - box.width - 6;
      y = anchor.top + (anchor.height - box.height) / 2;
    } else {
      x = anchor.left;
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
    connections.hidden = view !== "representations" && term.id !== "depth";
    if (connections.hidden) connections.removeAttribute("href");
    else {
      connections.href = "relationships.html#rep-" + term.id;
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
    } else showTerm(id, owner, {period: selectedRange, fromTouch});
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
    owner.addEventListener("focus", () => showTerm(id, owner, {period: selectedRange}));
    owner.addEventListener("blur", leaveTrigger);
  }

  tip.addEventListener("pointerenter", () => clearTimeout(closeTimer));
  tip.addEventListener("focusin", () => clearTimeout(closeTimer));
  tip.addEventListener("pointerleave", leaveTrigger);
  tip.addEventListener("focusout", leaveTrigger);

  chart.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    if (!pointSample(event)) {
      endHover();
      return;
    }
    const path = event.target.closest(".band");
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
    const path = event.target.querySelector("path[data-link]");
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
    const path = event.target.closest(".band");
    if (path?.dataset.link || !pointSample(event)) return;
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
  });

  document.addEventListener("pointerdown", (event) => {
    if (
      !tip.hidden &&
      !tip.contains(event.target) &&
      !event.target.closest(".band,.term,.term-info")
    )
      endHover();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || tip.hidden) return;
    if (tip.contains(document.activeElement)) {
      const trigger = chart.contains(tipOwner) ? tipOwner.closest("a") || plot : tipOwner;
      trigger.focus({ preventScroll: true });
    }
    endHover();
  });
  // Dismiss touch notes when the reader swipes the chart.
  document.addEventListener(
    "touchmove",
    () => {
      if (touchReference) endHover();
    },
    { passive: true },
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
      if (tipOwner === document.activeElement || tip.contains(document.activeElement))
        placeTip(tipOwner);
      else endHover();
    },
    { capture: true, passive: true },
  );

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (applySettings()) syncSettings();
  });
  form.addEventListener("input", clearError);
  form.addEventListener("change", applySettings);
  form.addEventListener("focusout", (event) => {
    if (event.target.matches("input") && applySettings()) syncSettings();
  });
  get("scale-form").addEventListener("submit", (event) => {
    event.preventDefault();
    applyScale();
  });
  fixedYearsInput.addEventListener("change", applyScale);
  fixedYearsInput.addEventListener("blur", applyScale);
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
    updateLinks();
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
      updateLinks();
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
        location.replace(url);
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
  window.addEventListener("hashchange", followAtlasLink);
  setChartMode(true);
  draw();
  plot.setAttribute("aria-busy", "false");
  followAtlasLink();
  let measured = [plot.clientWidth, canvas.clientWidth];
  const redraw = () => {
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
  } else {
    window.addEventListener("resize", redraw);
    canvas.addEventListener("pointerup", redraw);
  }
  const snapshot = get("chart-fallback");
  if (snapshot) snapshot.hidden = true;
}
init().catch((error) => {
  console.error(error);
  setChartMode(false);
  get("early-source").href = "https://github.com/Leng-mx/reconstruction-atlas/blob/3dgs/data/weeks.json";
  get("plot").setAttribute("aria-busy", "false");
  get("load-error").hidden = false;
});
