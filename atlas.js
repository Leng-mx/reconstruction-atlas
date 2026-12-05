"use strict";

const get = (id) => document.getElementById(id);
const svgNS = "http://www.w3.org/2000/svg";
const ink = {
  photogrammetry: "#947e57",
  shading: "#aa8b8d",
  sfm: "#729785",
  mvs: "#a3b99a",
  slam: "#788faa",
  depth: "#c1bf94",
  pointcloud: "#80a5ae",
  mesh: "#c7a783",
  tsdf: "#b48575",
  sdf: "#9992ae",
  sceneflow: "#b89ba7",
  dynamic: "#839ca1",
  nerf: "#c68e64",
  "3dgs": "#347364",
  "4dgs": "#816a88",
  voxel: "#a2ad81",
  "mllm-reconstruction": "#5c6489",
};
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
  return term.short || term.name;
}

function bandPaths(slices, term, rowH, bevel) {
  const fills = [], lights = [], shades = [];
  const at = (i) => slices[i] && slices[i][term];
  const hasSpan = (span) => span && span.right > span.left;
  let right = [], left = [], lightEdge = [], shadeEdge = [];
  const polygon = (outward, back) => "M" + outward.join("L") + "L" + back.join("L") + "Z";
  const add = (span, y) => {
    const ordinate = (rowH * y).toFixed(2);
    const point = (x) => x.toFixed(2) + "," + ordinate;
    const width = span.right - span.left;
    // Each face stays inside the measured band and tapers to zero with its share.
    right.push(point(span.right));
    left.push(point(span.left));
    lightEdge.push(point(span.left + Math.min(bevel * 0.7, width * 0.14)));
    shadeEdge.push(point(span.right - Math.min(bevel, width * 0.18)));
  };
  for (let i = 0; i < slices.length; i++) {
    const span = at(i);
    if (!hasSpan(span)) continue;
    const previous = at(i - 1),
      next = at(i + 1);
    // At an observed zero the ribbon converges at the shared boundary. At a gap
    // it ends at the edge of its own week, leaving the entire gap undrawn.
    if (!right.length) {
      add(previous || span, previous ? i - 0.5 : i);
    }
    add(span, i + 0.5);
    if (!hasSpan(next)) {
      add(next || span, next ? i + 1.5 : i + 1);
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

function labelPosition(slices, term, rowH, halfWidth, halfHeight, occupied) {
  let best = null;
  const radius = halfHeight / rowH;
  const spanAt = (y) => {
    const i = Math.floor(y - 0.5);
    const a = slices[i] && slices[i][term],
      b = slices[i + 1] && slices[i + 1][term];
    if (!a) return y >= i + 1 ? b : null;
    if (!b) return y <= i + 1 ? a : null;
    const t = y - i - 0.5;
    return {
      left: a.left + t * (b.left - a.left),
      right: a.right + t * (b.right - a.right),
    };
  };
  // Check the edges of the label and each slice between them against the actual
  // ribbon. The half-week caps also let short single-week views show labels.
  for (let i = 0; i < slices.length; i++) {
    const top = i + 0.5 - radius,
      bottom = i + 0.5 + radius;
    if (top < 0 || bottom > slices.length) continue;
    const a = spanAt(top),
      b = spanAt(bottom);
    if (!a || !b) continue;
    let left = Math.max(a.left, b.left),
      right = Math.min(a.right, b.right);
    for (let k = Math.ceil(top - 0.5); k + 0.5 < bottom; k++) {
      const span = slices[k] && slices[k][term];
      if (!span) {
        right = -Infinity;
        break;
      }
      left = Math.max(left, span.left);
      right = Math.min(right, span.right);
      if (right - left < 2 * halfWidth) break;
    }
    const width = right - left;
    if (
      !Number.isFinite(width) ||
      width < 2 * halfWidth ||
      (best && width <= best.width)
    )
      continue;
    const x = (left + right) / 2,
      y = (i + 0.5) * rowH;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (
      occupied.some(
        (label) =>
          Math.abs(x - label.x) < halfWidth + label.halfWidth &&
          Math.abs(y - label.y) < halfHeight + label.halfHeight,
      )
    )
      continue;
    best = { x, y, width, halfWidth, halfHeight };
  }
  return best;
}

function setChartMode(interactive) {
  const sheet = get("chart-sheet");
  if (sheet) sheet.classList.toggle("static-sheet", !interactive);
  ["filter-toggle", "chart-form", "scale-form", "plot", "key-panel", "early-weeks"].forEach((id) => {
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
  const dataUrl = "data/weeks.json?v=mllm-1";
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
    return await Promise.race([archive, new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("Weekly records timed out"));
        if (abort) abort.abort();
      }, timeout);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

async function init() {
  const { terms, weeks } = await loadArchive();
  if (!weeks.length || !terms.length) throw new Error("Empty archive");
  const chart = get("chart");
  const plot = get("plot");
  const canvas = get("plot-canvas");
  const slider = get("week");
  const form = get("chart-form");
  const filterToggle = get("filter-toggle");
  const startInput = get("start-date"),
    endInput = get("end-date");
  const windowInput = get("smoothing");
  const errorMessage = get("settings-error");
  const fixedYearsInput = get("fixed-years");
  const sizeError = get("size-error");
  const palette = terms.map((t) => ink[t.id] || "#838d82");
  const lastWeek = weeks.length - 1;
  const overview = weeks.findIndex((w) => w.date >= "2016-01-01");
  const defaultStart = Math.max(0, overview);
  const defaultWindow = "13";
  const firstDate = weeks[0].date;
  const lastDate = dayISO(dayTime(weeks[lastWeek].date) + 6 * utcDay);
  const indices = new Map(weeks.map((w, i) => [w.date, i]));
  let windowSize = defaultWindow;
  let fixedYears = Number(fixedYearsInput.defaultValue);
  let start = defaultStart,
    end = lastWeek;
  let week = end;
  let pinned = null;
  // Undefined means no hover; null marks an inspected week without a term.
  let over;
  let lastInspected = null;
  let touchReference = false;
  const tip = get("tip");
  let tipOwner = null, tipTerm = null, closeTimer;
  let downPointer = null;
  let rows = [];
  let geometry;
  const bandLayers = [];
  const labels = [];
  const keys = [];
  const meterFills = [];

  function calculate() {
    const trailing = Math.min(Number(windowSize), weeks.length);
    const totals = terms.map(() => 0);
    rows = weeks.map((entry, i) => {
      entry.c.forEach((value, j) => {
        totals[j] += value;
        if (i >= trailing) totals[j] -= weeks[i - trailing].c[j];
      });
      return { counts: [...totals], total: sum(totals) };
    });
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
    inspect();
  }

  let previousLegendRow;
  function updateLegend() {
    const row = rows[week];
    if (row === previousLegendRow) return;
    previousLegendRow = row;
    const label = windowSize === "1" ? "Weekly share" : windowSize + "-week share";
    get("legend-metric").textContent = row.total ? label : "No mentions";
    meterFills.forEach((fill, j) => {
      fill.parentElement.hidden = !row.total;
      const share = row.total ? 100 * row.counts[j] / row.total : 0;
      fill.style.width = share + "%";
      keys[j].setAttribute("aria-description",
        row.total ? label + ", " + percent(row.counts[j], row.total) : "No mentions in this window");
    });
  }

  let previousReading = "";
  function inspect() {
    // Leave the last reading available when the pointer moves into the sidebar.
    const active = over === undefined ? (pinned ?? lastInspected) : over;
    const reading = [week, active, windowSize].join("/");
    if (reading === previousReading) return;
    previousReading = reading;
    updateLegend();

    const record = weeks[week];
    const date = formatDate(record.date);
    get("inspect-date").textContent = date;
    slider.value = week;
    slider.setAttribute("aria-valuetext", date);
    get("inspect-name").textContent =
      active === null ? "Weekly record" : terms[active].name;
    const total = sum(record.c);
    const metrics =
      active === null
        ? [
            ["Corpus", countLabel(record.n, "paper")],
            ["Term mentions", total.toLocaleString("en-US")],
          ]
        : [
            ["This week", countLabel(record.c[active], "paper")],
            ["Weekly share", percent(record.c[active], total)],
          ];
    if (active !== null && windowSize !== "1") {
      const available = week + 1 < Number(windowSize) ? ` (${week + 1} observed)` : "";
      metrics.push([
        windowSize + "-week share" + available,
        percent(rows[week].counts[active], rows[week].total),
      ]);
    }
    get("inspect-value").replaceChildren(
      ...metrics.map(([label, value]) => {
        const row = document.createElement("div");
        const dt = document.createElement("dt"),
          dd = document.createElement("dd");
        dt.textContent = label;
        dd.textContent = value;
        row.append(dt, dd);
        return row;
      }),
    );
  }

  function buildKeys() {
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
        get("terms").append(group);
      } else {
        get("terms").append(item);
      }
      const meter = document.createElement("span");
      meter.className = "term-meter";
      meter.setAttribute("aria-hidden", "true");
      const fill = document.createElement("i");
      meter.append(fill);
      item.append(meter);
      meterFills.push(fill);
      listenToKey(item, j);
      keys.push(item);
    });
  }

  function syncSettings() {
    startInput.value = weeks[start].date;
    endInput.value = weeks[end].date;
    windowInput.value = windowSize;
    const summary = windowSize + (windowSize === "1" ? " week" : " weeks");
    get("filter-summary").textContent = summary;
    filterToggle.setAttribute("aria-label", `Edit date range and smoothing, ${startInput.value} to ${endInput.value}, ${summary}`);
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

  function commit(a, b, smoothing) {
    if (start === a && end === b && windowSize === smoothing) return;
    const refresh = windowSize !== smoothing;
    start = a;
    end = b;
    windowSize = smoothing;
    over = undefined;
    if (refresh) calculate();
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
    const rawWindow = windowInput.value.trim();
    const smoothing = rawWindow.replace(/^0+/, "");
    if (!smoothing || !/^[0-9]+$/.test(rawWindow)) {
      invalid(windowInput, "Enter a positive whole number of weeks.");
      return;
    }
    commit(a, b, smoothing);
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

  function drawBandLabels(marks, slices, rowH) {
    labels.length = 0;
    const occupied = [];
    const sizes = canvas.clientWidth >= 650 ? [15, 14, 13, 12, 11] : [13, 12, 11, 10];
    terms.forEach((term, j) => {
      const name = displayName(term);
      const label = element(
        "text",
        {
          class: "band-label",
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
          j,
          rowH,
          textWidth / 2 + 4,
          size * 0.58 + 2,
          occupied,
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
    week = Math.min(end, Math.max(start, week));
    slider.min = start;
    slider.max = end;
    slider.disabled = start === end;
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
    geometry = { axis, height, width, rowH };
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
        stroke: "#e1e6dc",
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
      element("rect", { x: axis, y: 0, width: w, height, fill: "#f6f7f1" }),
    );
    back.append(
      element("rect", { x: axis, y: 0, width: w, height, fill: "url(#hatch)" }),
    );

    const slices = rows.slice(start, end + 1).map((row, i) => {
      if (!row.total || !weeks[start + i].n) return null;
      let x = axis;
      return row.counts.map((count) => {
        const left = x;
        x += (w * count) / row.total;
        return { left, right: x };
      });
    });
    get("chart-footer").hidden = !slices.includes(null);
    const bevel = Math.min(5, Math.max(2, w * 0.006));
    bandLayers.length = 0;
    for (let j = 0; j < terms.length; j++) {
      const surfaces = bandPaths(slices, j, rowH, bevel);
      const layer = element("g", { class: "band-layer" });
      const path = element("path", {
        d: surfaces.fill,
        fill: palette[j],
        class: "band",
        "data-term": j,
      });
      layer.append(path);
      if (surfaces.fill) {
        const relief = element("g", { "aria-hidden": "true", "pointer-events": "none" });
        relief.append(
          element("path", { class: "band-light", d: surfaces.light, fill: "#fff8e8", "fill-opacity": 0.40 }),
          element("path", { class: "band-shade", d: surfaces.shade, fill: "#263d36", "fill-opacity": 0.32 }),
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
    for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
      const x = axis + w * fraction;
      marks.append(
        element("line", {
          x1: x,
          x2: x,
          y1: 0,
          y2: height,
          stroke: "#536d5a",
          "stroke-opacity": 0.16,
          "stroke-width": 0.7,
          "stroke-dasharray": "2 5",
        }),
      );
    }
    const tickSpacing = short ? 29 : 14;
    let lastTick = -tickSpacing;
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
            stroke: "#536d5a",
            "stroke-opacity": 0.22,
            "stroke-width": 0.7,
          }),
        );
        lastTick = y;
      }
    }
    drawBandLabels(marks, slices, rowH);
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
    const line = get("week-line");
    if (line) line.setAttribute("visibility", "hidden");
  }

  function endHover() {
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

  function pointWeek(event) {
    const box = chart.getBoundingClientRect();
    const x = ((event.clientX - box.left) * geometry.width) / box.width;
    if (x < geometry.axis) return false;
    const y = Math.max(0, ((event.clientY - box.top) * geometry.height) / box.height);
    week = Math.min(end, start + Math.floor(y / geometry.rowH));
    return true;
  }

  function locate() {
    const y = (week - start + 0.5) * geometry.rowH;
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
    const pane = get("key-panel").getBoundingClientRect();
    // On wide layouts the note should never obscure the readings beside the chart.
    const chartRight =
      pane.width &&
      pane.left >= plot.getBoundingClientRect().right &&
      chart.contains(owner)
        ? Math.min(right, pane.left)
        : right;
    const panel = get("inspect-name").closest(".inspector");
    const panelBounds = panel.getBoundingClientRect();
    const noteTop =
      getComputedStyle(panel).position === "sticky" &&
      panelBounds.top <= top + 1 &&
      bottom - panelBounds.bottom >= box.height + 12
        ? Math.max(top, panelBounds.bottom)
        : top;
    if (point) {
      x = anchor.left + 8;
      if (x + box.width > chartRight - 5) x = anchor.left - box.width - 8;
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
    tip.style.left = Math.max(left + 5, Math.min(chartRight - box.width - 5, x)) + "px";
    tip.style.top = Math.max(noteTop + 5, Math.min(bottom - box.height - 5, y)) + "px";
  }

  function showTerm(id, owner, point, fromTouch = false) {
    clearTimeout(closeTimer);
    touchReference = fromTouch;
    over = id;
    lastInspected = id;
    highlight();
    locate();
    if (tipOwner === owner && tipTerm === id && !tip.hidden) {
      // Keep a still target for the source link while the pointer inspects nearby weeks.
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
    get("tip-name").textContent = term.name;
    get("tip-definition").textContent = ref ? ref.definition : term.description;
    const source = get("tip-source");
    const url = ref ? ref.url : term.firstObserved?.arxiv;
    source.hidden = !url;
    if (url) {
      source.href = url;
      source.textContent = ref ? ref.citation : "First mention in this archive";
    } else source.removeAttribute("href");
    // Keep the citation next in keyboard order after its trigger.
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
      lastInspected = null;
      endHover();
    } else showTerm(id, owner, null, fromTouch);
  }

  function listenToKey(owner, id) {
    owner.addEventListener("pointerdown", (event) => {
      downPointer = event.pointerType;
    });
    owner.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "touch") showTerm(id, owner);
    });
    owner.addEventListener("pointerleave", (event) => {
      if (event.pointerType !== "touch") leaveTrigger(event);
    });
    owner.addEventListener("focus", () => showTerm(id, owner));
    owner.addEventListener("blur", leaveTrigger);
  }

  tip.addEventListener("pointerenter", () => clearTimeout(closeTimer));
  tip.addEventListener("focusin", () => clearTimeout(closeTimer));
  tip.addEventListener("pointerleave", leaveTrigger);
  tip.addEventListener("focusout", leaveTrigger);

  chart.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    if (!pointWeek(event)) {
      endHover();
      return;
    }
    const path = event.target.closest(".band");
    if (path)
      showTerm(Number(path.dataset.term), path, {
        left: event.clientX,
        top: event.clientY,
      });
    else {
      over = null;
      lastInspected = null;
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
    if (path?.dataset.link || !pointWeek(event)) return;
    if (!path) {
      over = null;
      pinned = null;
      lastInspected = null;
      hideTip();
      highlight();
      locate();
      return;
    }
    const id = Number(path.dataset.term);
    pinned = pinned === id ? null : id;
    if (fromTouch && pinned === null) {
      lastInspected = null;
      endHover();
    } else showTerm(id, path, { left: event.clientX, top: event.clientY }, fromTouch);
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
  // A sticky inspector can change height after a tap and trigger scroll anchoring.
  // Dismiss a touch note on a real swipe, not that synthetic scroll event.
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

  slider.addEventListener("input", () => {
    week = Number(slider.value);
    inspect();
    locate();
  });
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

  calculate();
  buildKeys();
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
    const index = keys.findIndex(key => "#" + key.id === location.hash);
    if (index < 0) return;
    // A link to a sparse series opens its latest observed week in the current range.
    for (let i = end; i >= start; i--) {
      if (weeks[i].c[index] > 0) {
        week = i;
        break;
      }
    }
    pinned = index;
    over = undefined;
    highlight();
    keys[index].scrollIntoView({block: "center", inline: "nearest"});
    // In a side-by-side layout, bring the actual observation into view with its key.
    if (get("key-panel").getBoundingClientRect().left >= plot.getBoundingClientRect().right) {
      locate();
      const row = get("week-line").getBoundingClientRect().top;
      const inset = 12;
      if (row < inset) window.scrollBy(0, row - inset);
      else if (row > innerHeight - inset) window.scrollBy(0, row - innerHeight + inset);
      // An open sources panel lets the sidebar scroll past the top of the viewport.
      const inspectorTop = get("inspect-name").closest(".inspector").getBoundingClientRect().top;
      if (inspectorTop < inset) {
        const lowest = Math.max(keys[index].getBoundingClientRect().bottom,
          get("week-line").getBoundingClientRect().top);
        const available = Math.max(0, innerHeight - inset - lowest);
        window.scrollBy(0, -Math.min(inset - inspectorTop, available));
      }
    }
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
  get("early-source").href = "https://github.com/Leng-mx/reconstruction-atlas/blob/main/data/weeks.json";
  get("plot").setAttribute("aria-busy", "false");
  get("load-error").hidden = false;
});
