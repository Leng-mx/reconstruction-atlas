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

function bandPath(slices, term, rowH) {
  const patches = [];
  const at = (i) => slices[i] && slices[i][term];
  const hasSpan = (span) => span && span.right > span.left;
  let right = [],
    left = [];
  const add = (span, y) => {
    const ordinate = (rowH * y).toFixed(2);
    right.push(span.right.toFixed(2) + "," + ordinate);
    left.push(span.left.toFixed(2) + "," + ordinate);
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
      patches.push(
        "M" + right.join("L") + "L" + left.reverse().join("L") + "Z",
      );
      right = [];
      left = [];
    }
  }
  return patches.join("");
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
  ["chart-form", "interaction-hint", "plot", "chart-footer", "key-panel"].forEach((id) => {
    const node = get(id);
    if (node) node.hidden = !interactive;
  });
  if (!interactive) {
    ["early-records", "scroll-hint"].forEach((id) => {
      const node = get(id);
      if (node) node.hidden = true;
    });
    const snapshot = get("chart-fallback");
    if (snapshot) snapshot.hidden = false;
  }
}

async function loadArchive() {
  const timeout = 8000;
  let timer;
  const abort = typeof AbortController === "function" ? new AbortController() : null;
  const archive = typeof fetch === "function"
    ? fetch("data/weeks.json", abort ? { signal: abort.signal } : undefined).then((response) => {
        if (!response.ok) throw new Error("Could not load weekly records");
        return response.json();
      })
    : new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open("GET", "data/weeks.json");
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
  const startInput = get("start-date"),
    endInput = get("end-date");
  const windowInput = get("smoothing");
  const errorMessage = get("settings-error");
  const palette = terms.map((t) => ink[t.id] || "#838d82");
  const lastWeek = weeks.length - 1;
  const overview = weeks.findIndex((w) => w.date >= "2016-01-01");
  const defaultStart = Math.max(0, overview);
  const defaultWindow = "13";
  const firstDate = weeks[0].date;
  const lastDate = dayISO(dayTime(weeks[lastWeek].date) + 6 * utcDay);
  const indices = new Map(weeks.map((w, i) => [w.date, i]));
  let windowSize = defaultWindow;
  let start = defaultStart,
    end = lastWeek;
  let week = end;
  let pinned = null;
  let over = null;
  let touchTip = false;
  let downPointer = null;
  let rows = [];
  let geometry;
  const paths = [];
  const labels = [];
  const keys = [];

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
    const active = over === null ? pinned : over;
    paths.forEach((path, j) => {
      const opacity = active === null || j === active ? "1" : ".45";
      path.style.opacity = opacity;
      if (labels[j]) labels[j].style.opacity = opacity;
    });
    keys.forEach((key, j) => {
      key.dataset.selected = String(active === j);
      if (key.tagName === "BUTTON")
        key.setAttribute("aria-pressed", String(pinned === j));
    });
    inspect();
  }

  function termStats(i, j) {
    const record = weeks[i],
      row = rows[i];
    const raw = countLabel(record.c[j], "paper") + " this week";
    const share = percent(record.c[j], sum(record.c));
    if (windowSize === "1")
      return raw + " · " + share + " of weekly term mentions";
    const smoothed = percent(row.counts[j], row.total);
    const available =
      i + 1 < Number(windowSize) ? ` (${i + 1} in archive)` : "";
    return `${raw} · ${share} weekly · ${smoothed} over ${windowSize} weeks${available}`;
  }

  function inspect() {
    const active = over === null ? pinned : over;
    const record = weeks[week];
    get("inspect-date").textContent = formatDate(record.date);
    slider.value = week;
    slider.setAttribute("aria-valuetext", formatDate(record.date));
    if (active === null) {
      get("inspect-name").textContent = "Weekly record";
      get("inspect-value").textContent =
        countLabel(record.n, "paper") +
        " in the corpus · " +
        countLabel(sum(record.c), "term mention") +
        ".";
      get("definition").textContent = "";
    } else {
      const term = terms[active];
      get("inspect-name").textContent = term.name;
      get("inspect-value").textContent = termStats(week, active) + ".";
      get("definition").textContent = term.description || "";
    }
  }

  function buildKeys() {
    terms.forEach((term, j) => {
      const goesToPapers = term.id === "3dgs";
      const item = document.createElement(goesToPapers ? "a" : "button");
      item.className = "term";
      item.style.setProperty("--color", palette[j]);
      if (goesToPapers) {
        item.href = "3dgs.html";
        item.setAttribute(
          "aria-label",
          term.name + ", open conference paper timeline",
        );
      } else {
        item.type = "button";
        item.addEventListener("click", () => {
          pinned = pinned === j ? null : j;
          highlight();
        });
      }
      const chip = document.createElement("span");
      chip.className = "swatch";
      item.append(chip, document.createTextNode(displayName(term)));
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
      }
      const on = () => {
        over = j;
        highlight();
      };
      const off = () => {
        over = null;
        highlight();
      };
      item.addEventListener("pointerenter", on);
      item.addEventListener("pointerleave", off);
      item.addEventListener("focus", on);
      item.addEventListener("blur", off);
      get("terms").append(item);
      keys.push(item);
    });
  }
  function syncSettings() {
    startInput.value = weeks[start].date;
    endInput.value = weeks[end].date;
    windowInput.value = windowSize;
  }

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
    over = null;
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

  function drawBandLabels(marks, slices, rowH) {
    labels.length = 0;
    const occupied = [];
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
      for (const size of [12, 11, 10]) {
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
    get("foundations").hidden = start !== 0 && start !== defaultStart;
    get("early-records").hidden = start !== defaultStart || defaultStart === 0;
    const axis = parseFloat(getComputedStyle(plot).getPropertyValue("--axis"));
    const width = Math.max(axis + 1, canvas.clientWidth);
    const overflow = width > plot.clientWidth;
    plot.tabIndex = overflow ? 0 : -1;
    get("scroll-hint").hidden = !overflow;
    if (overflow) plot.setAttribute("aria-describedby", "scroll-hint");
    else plot.removeAttribute("aria-describedby");
    const length = end - start + 1;
    const height = Math.max(
      Math.min(520, 112 + 24 * length),
      Math.min(1150, length * 1.85),
    );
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
    paths.length = 0;
    for (let j = 0; j < terms.length; j++) {
      const path = element("path", {
        d: bandPath(slices, j, rowH),
        fill: palette[j],
        class: "band",
        "data-term": j,
      });
      if (terms[j].id === "3dgs") {
        path.dataset.link = "true";
        const link = element("a", {
          href: "3dgs.html",
          "aria-label": "Open 3DGS paper timeline",
        });
        link.append(path);
        bands.append(link);
      } else bands.append(path);
      paths.push(path);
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
    let lastTick = -50;
    for (let i = 0; i < length; i++) {
      const date = weeks[start + i].date;
      const previous = i ? weeks[start + i - 1].date : "";
      const short = length < 105;
      const boundary = short
        ? date.slice(0, 7) !== previous.slice(0, 7)
        : date.slice(0, 4) !== previous.slice(0, 4);
      const y = i * rowH;
      if (boundary && y - lastTick >= 29 && height - y > 16) {
        const label = short
          ? new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", {
              month: "short",
              year: "2-digit",
              timeZone: "UTC",
            })
          : date.slice(0, 4);
        marks.append(
          element("text", { x: 0, y: y + 12, class: "year-label" }, label),
        );
        marks.append(
          element("line", {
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
    const span =
      start === end
        ? weeks[start].date
        : `${weeks[start].date} – ${weeks[end].date}`;
    if (get("span-label").textContent !== span)
      get("span-label").textContent = span;
    highlight();
  }

  function hideTip() {
    touchTip = false;
    get("tip").hidden = true;
    const line = get("week-line");
    if (line) line.setAttribute("visibility", "hidden");
  }
  function pointWeek(event) {
    const box = chart.getBoundingClientRect();
    const x = ((event.clientX - box.left) * geometry.width) / box.width;
    if (x < geometry.axis) return false;
    const y = Math.max(
      0,
      ((event.clientY - box.top) * geometry.height) / box.height,
    );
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

  function showTip(event, term, fromTouch = false) {
    touchTip = fromTouch;
    locate();
    const tip = get("tip");
    const heading = document.createElement("b");
    if (term !== null) {
      const color = document.createElement("i");
      color.style.setProperty("--color", palette[term]);
      heading.append(color, document.createTextNode(displayName(terms[term])));
    } else
      heading.textContent = weeks[week].n
        ? "No tracked mentions"
        : "No papers in corpus this week";
    const detail = document.createElement("span");
    detail.textContent =
      formatDate(weeks[week].date) +
      (term === null ? "" : " · " + termStats(week, term));
    tip.textContent = "";
    tip.append(heading, detail);
    tip.hidden = false;
    const tipBox = tip.getBoundingClientRect();
    const viewport = window.visualViewport;
    const left = viewport ? viewport.offsetLeft : 0,
      top = viewport ? viewport.offsetTop : 0;
    const width = viewport ? viewport.width : innerWidth,
      height = viewport ? viewport.height : innerHeight;
    tip.style.left =
      Math.max(
        left + 4,
        Math.min(left + width - tipBox.width - 6, event.clientX + 14),
      ) + "px";
    tip.style.top =
      Math.max(
        top + 4,
        Math.min(top + height - tipBox.height - 6, event.clientY + 16),
      ) + "px";
  }

  chart.addEventListener("pointermove", (event) => {
    if (event.pointerType === "touch") return;
    if (!pointWeek(event)) {
      over = null;
      hideTip();
      highlight();
      return;
    }
    const path = event.target.closest("[data-term]");
    over = path ? Number(path.dataset.term) : null;
    highlight();
    showTip(event, over);
  });
  chart.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch") return;
    over = null;
    hideTip();
    highlight();
  });
  chart.addEventListener("pointerdown", (event) => {
    downPointer = event.pointerType;
  });
  chart.addEventListener("pointercancel", () => {
    if (touchTip) hideTip();
  });
  chart.addEventListener("click", (event) => {
    const fromTouch =
      event.pointerType === "touch" ||
      (downPointer === "touch" && event.detail > 0);
    downPointer = null;
    const path = event.target.closest("[data-term]");
    if (!path || path.dataset.link) return;
    if (!pointWeek(event)) return;
    const id = Number(path.dataset.term);
    if (fromTouch) over = null;
    pinned = pinned === id ? null : id;
    highlight();
    if (fromTouch) showTip(event, id, true);
  });
  document.addEventListener("pointerdown", (event) => {
    if (
      touchTip &&
      (!chart.contains(event.target) || !event.target.closest("[data-term]"))
    )
      hideTip();
  });
  window.addEventListener(
    "scroll",
    () => {
      if (touchTip) hideTip();
    },
    { capture: true, passive: true },
  );
  plot.addEventListener(
    "scroll",
    () => {
      hideTip();
      if (over !== null) {
        over = null;
        highlight();
      }
    },
    { passive: true },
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
  const n = sum(weeks.map((w) => w.n)).toLocaleString("en-US");
  get("paper-count").textContent = n + " arXiv papers";
  get("term-total").textContent = countLabel(terms.length, "term");
  get("sample").textContent =
    `First arXiv submissions from ${formatDate(firstDate)} to ${formatDate(lastDate)}, matched by title and abstract.`;
  const methodNotes = get("method-notes");
  if (location.hash === "#method") methodNotes.open = true;
  document
    .querySelector('.mast nav a[href="#method"]')
    .addEventListener("click", () => {
      methodNotes.open = true;
    });
  window.addEventListener("hashchange", () => {
    if (location.hash === "#method") methodNotes.open = true;
  });
  setChartMode(true);
  draw();
  plot.setAttribute("aria-busy", "false");
  let measured = [plot.clientWidth, canvas.clientWidth];
  const redraw = () => {
    const next = [plot.clientWidth, canvas.clientWidth];
    if (next.every((width, i) => width === measured[i])) return;
    measured = next;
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
  get("plot").setAttribute("aria-busy", "false");
  get("load-error").hidden = false;
});
