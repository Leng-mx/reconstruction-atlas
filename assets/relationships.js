"use strict";

const graph = document.getElementById("relation-graph");
const card = document.getElementById("relation-card");
const nodes = new Map(Array.from(graph.querySelectorAll(".relation-node"), node => [node.dataset.node, node]));
const edges = graph.querySelectorAll(".relation-edge");
const neighbors = new Map(Array.from(nodes.values(), node => [node, new Set([node])]));

for (const edge of edges) {
  // The evidence card supplies the hover text; the native link keeps its accessible name.
  if (edge.hasAttribute("aria-label")) edge.querySelector("title")?.remove();
  const method = nodes.get(edge.dataset.method);
  const representation = nodes.get(edge.dataset.representation);
  neighbors.set(edge, new Set([method, edge, representation]));
  neighbors.get(method).add(edge).add(representation);
  neighbors.get(representation).add(edge).add(method);
}

if (typeof atlasTaxonomy !== "undefined") {
  for (const item of neighbors.keys()) {
    const color = atlasTaxonomy.colors[item.dataset.node || item.dataset.representation];
    if (color) item.style.setProperty("--term-color", color);
  }
}

let current = null;
let touched = null;
let touchStart = null;
let dismissTimer;
let switchTimer;

function stopTimers() {
  clearTimeout(dismissTimer);
  clearTimeout(switchTimer);
}

function select(item) {
  stopTimers();
  if (item === current) return;
  current?.removeAttribute("aria-describedby");
  current = item;
  const visible = neighbors.get(item);
  graph.classList.toggle("has-selection", Boolean(item));
  for (const element of neighbors.keys()) {
    element.classList.toggle("is-active", Boolean(visible?.has(element)));
    element.classList.toggle("is-muted", Boolean(visible && !visible.has(element)));
  }
  card.hidden = !item?.classList.contains("relation-edge");
  if (card.hidden) return;

  const { method, representation, paper, citation, note, role } = item.dataset;
  card.style.setProperty("--term-color", getComputedStyle(item).getPropertyValue("--term-color"));
  card.dataset.role = role;
  const methodName = nodes.get(method).querySelector(".node-name").textContent.trim();
  const representationName = nodes.get(representation).querySelector(".node-name").textContent.trim();
  document.getElementById("relation-pair").textContent =
    methodName + (role === "input" ? " ← " : " → ") + representationName;
  document.getElementById("relation-note").textContent = note;
  document.getElementById("relation-citation").textContent = citation;
  const source = document.getElementById("relation-source");
  source.textContent = paper + " ↗";
  source.href = item.getAttribute("href");
  item.setAttribute("aria-describedby", "relation-note relation-citation");
}

function dismiss() {
  touched = null;
  select(null);
}

function placeCard(owner, pointer) {
  const path = owner.querySelector(".wire");
  const point = pointer || path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
  const { width, height } = card.getBoundingClientRect();
  const view = window.visualViewport;
  const left = view?.offsetLeft || 0;
  const top = view?.offsetTop || 0;
  const right = left + (view?.width || document.documentElement.clientWidth);
  const bottom = top + (view?.height || document.documentElement.clientHeight);
  const gutter = 8;
  // Keep the nearest corner within easy reach, on either side of the pointer.
  const x = point.x + width / 2 < right ? point.x - 18 : point.x - width + 18;
  const y = point.y + height + 12 <= bottom ? point.y + 10 : point.y - height - 10;
  card.style.left = Math.max(left + gutter, Math.min(x, right - width - gutter)) + "px";
  card.style.top = Math.max(top + gutter, Math.min(y, bottom - height - gutter)) + "px";
}

function show(item, pointer) {
  select(item);
  if (!card.hidden) placeCard(item, pointer);
}

function itemFrom(target) {
  const item = target instanceof Element && target.closest(".relation-node, .relation-edge");
  return neighbors.has(item) ? item : null;
}

function leave(event) {
  const next = event.relatedTarget;
  if (next instanceof Node && (card.contains(next) || current?.contains(next))) {
    stopTimers();
    return;
  }
  clearTimeout(dismissTimer);
  dismissTimer = setTimeout(() => {
    if (card.contains(document.activeElement)) return;
    const focused = itemFrom(document.activeElement);
    const hold = touched || (focused?.matches(":focus-visible") && focused);
    if (hold) show(hold);
    else dismiss();
  }, 180);
}

for (const item of neighbors.keys()) {
  item.addEventListener("pointerenter", event => {
    if (event.pointerType === "touch") return;
    touched = null;
    const point = { x: event.clientX, y: event.clientY };
    const passing = current !== item && !card.hidden;
    stopTimers();
    // Let a pointer cross a neighboring curve on its way to a paper link.
    if (passing) switchTimer = setTimeout(() => show(item, point), 65);
    else show(item, point);
  });
  item.addEventListener("pointerleave", event => {
    if (event.pointerType !== "touch") {
      clearTimeout(switchTimer);
      leave(event);
    }
  });
  item.addEventListener("focus", () => show(item));
  item.addEventListener("blur", leave);
}

document.addEventListener("pointerdown", event => {
  const item = itemFrom(event.target);
  touchStart = event.pointerType === "touch" ? item : null;
  if (!item && !card.contains(event.target)) dismiss();
});

graph.addEventListener("click", event => {
  const item = itemFrom(event.target);
  const touch = event.pointerType === "touch" || (!event.pointerType && touchStart === item && event.detail > 0);
  touchStart = null;
  if (!item || !touch || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
  if (touched === item) return;
  // First touch inspects, a second touch follows the native trend or paper link.
  event.preventDefault();
  touched = item;
  show(item, { x: event.clientX, y: event.clientY });
});

card.addEventListener("pointerenter", stopTimers);
card.addEventListener("pointerleave", event => {
  if (event.pointerType !== "touch") leave(event);
});
card.addEventListener("focusin", stopTimers);
card.addEventListener("focusout", leave);

function closeFromCard() {
  if (card.contains(document.activeElement)) current?.focus({ preventScroll: true });
  dismiss();
}
document.getElementById("dismiss-relation").addEventListener("click", closeFromCard);
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && current) closeFromCard();
});
function refreshCard() {
  if (card.hidden) return;
  if (touched === current || current === document.activeElement || card.contains(document.activeElement)) {
    placeCard(current);
  } else {
    dismiss();
  }
}
window.addEventListener("scroll", refreshCard, { passive: true });
window.addEventListener("resize", refreshCard);

// Browser focus or the pointer can reach a native link before the deferred script.
const initial = itemFrom(document.activeElement) || (matchMedia("(hover: hover)").matches &&
  graph.querySelector(".relation-node:hover, .relation-edge:hover"));
if (initial) show(initial);
