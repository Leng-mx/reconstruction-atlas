"use strict";

const matrix = document.getElementById("relation-matrix");
const card = document.getElementById("relation-card");
const sources = matrix.querySelectorAll(".relation-link");
let current;
let dismissTimer;
let touchOwner;

for (const source of sources) {
  source.style.setProperty("--term-color", atlasTaxonomy.colors[source.dataset.representation]);
}
function closeCard() {
  clearTimeout(dismissTimer);
  if (current) {
    current.classList.remove("is-active");
    current.closest("tr").classList.remove("is-row");
    matrix.querySelector(".is-column")?.classList.remove("is-column");
    current.removeAttribute("aria-describedby");
    current = null;
  }
  touchOwner = null;
  card.hidden = true;
}
function placeCard(link) {
  const anchor = link.getBoundingClientRect();
  const box = card.getBoundingClientRect();
  const gutter = 8;
  const left = Math.max(gutter, Math.min(anchor.left + (anchor.width - box.width) / 2,
    document.documentElement.clientWidth - box.width - gutter));
  const below = anchor.bottom + 5;
  const top = below + box.height <= innerHeight - gutter ? below : anchor.top - box.height - 5;
  card.style.left = left + "px";
  card.style.top = Math.max(gutter, Math.min(top, innerHeight - box.height - gutter)) + "px";
}
function showCard(link) {
  clearTimeout(dismissTimer);
  if (current === link) return;
  closeCard();
  current = link;
  link.classList.add("is-active");
  const row = link.closest("tr");
  const heading = matrix.querySelector('[data-axis="' + link.dataset.representation + '"]');
  row.classList.add("is-row");
  heading.classList.add("is-column");
  document.getElementById("relation-pair").textContent =
    row.querySelector("th a").textContent + " · " + heading.textContent;
  document.getElementById("relation-note").textContent = link.dataset.note;
  document.getElementById("relation-citation").textContent = link.dataset.citation;
  const paper = document.getElementById("relation-source");
  paper.textContent = link.dataset.paper + " ↗";
  paper.href = link.href;
  link.setAttribute("aria-describedby", "relation-note relation-citation");
  card.hidden = false;
  placeCard(link);
}
function leave(event) {
  const next = event.relatedTarget;
  if (next && (card.contains(next) || current?.contains(next))) return;
  clearTimeout(dismissTimer);
  dismissTimer = setTimeout(closeCard, 160);
}
for (const link of sources) {
  link.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse" || event.pointerType === "pen") showCard(link);
  });
  link.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") leave(event);
  });
  link.addEventListener("focus", () => showCard(link));
  link.addEventListener("blur", leave);
  link.addEventListener("click", (event) => {
    if (event.pointerType !== "touch" || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (touchOwner === link) return;
    event.preventDefault();
    showCard(link);
    touchOwner = link;
  });
}
card.addEventListener("pointerenter", () => clearTimeout(dismissTimer));
card.addEventListener("pointerleave", (event) => {
  if (event.pointerType !== "touch") leave(event);
});
card.addEventListener("focusin", () => clearTimeout(dismissTimer));
card.addEventListener("focusout", leave);
document.getElementById("dismiss-relation").addEventListener("click", () => {
  current?.focus({ preventScroll: true });
  closeCard();
});
document.addEventListener("pointerdown", (event) => {
  if (!card.contains(event.target) && !event.target.closest(".relation-link")) closeCard();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && current) {
    if (card.contains(document.activeElement)) current.focus({ preventScroll: true });
    closeCard();
  }
});
window.addEventListener("scroll", closeCard, { passive: true });
window.addEventListener("resize", closeCard);

// A reader may already be over a mark when the deferred script becomes available.
const initialMark = matrix.querySelector(".relation-link:focus") ||
  (matchMedia("(hover: hover)").matches && matrix.querySelector(".relation-link:hover"));
if (initialMark) showCard(initialMark);
