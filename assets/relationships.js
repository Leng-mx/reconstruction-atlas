"use strict";

function initializeRelationships(signal) {
  const graph = document.getElementById("relation-graph");
  const card = document.getElementById("relation-card");
  const heading = document.getElementById("relation-pair");
  const note = document.getElementById("relation-note");
  const links = document.getElementById("relation-links");
  const items = Array.from(graph.querySelectorAll(".relation-node, .relation-edge"));
  const nodes = new Map(items.filter(item => item.dataset.node).map(item => [item.dataset.node, item]));
  const neighbors = new Map(Array.from(nodes.values(), node => [node, new Set([node])]));

  for (const edge of graph.querySelectorAll(".relation-edge")) {
    // Keep the SVG title in the static page and use the evidence card when enhanced.
    if (edge.hasAttribute("aria-label")) edge.querySelector("title")?.remove();
    const method = nodes.get(edge.dataset.method);
    const representation = nodes.get(edge.dataset.representation);
    neighbors.set(edge, new Set([method, edge, representation]));
    neighbors.get(method).add(edge).add(representation);
    neighbors.get(representation).add(edge).add(method);
  }
  for (const item of items) {
    const color = typeof atlasTaxonomy !== "undefined" &&
      atlasTaxonomy.colors[item.dataset.representation || item.dataset.term];
    if (color) item.style.setProperty("--term-color", color);
    if (item.dataset.side !== "representation") {
      item.setAttribute("aria-haspopup", "dialog");
      item.setAttribute("aria-controls", card.id);
    }
  }

  let current = null;
  let pinned = null;
  let touchStart = null;
  let dismissTimer;
  let switchTimer;

  function stopTimers() {
    clearTimeout(dismissTimer);
    clearTimeout(switchTimer);
  }

  signal.addEventListener("abort", stopTimers, {once: true});

  function select(item) {
    stopTimers();
    if (item === current) return;
    current?.removeAttribute("aria-describedby");
    current = item;
    const visible = neighbors.get(item);
    for (const element of items) {
      element.classList.toggle("is-active", Boolean(visible?.has(element)));
      element.classList.toggle("is-muted", Boolean(visible && !visible.has(element)));
    }

    card.hidden = !item || item.dataset.side === "representation";
    links.replaceChildren();
    if (card.hidden) return;
    card.style.setProperty("--term-color", getComputedStyle(item).getPropertyValue("--term-color").trim() || "#698577");
    const section = document.getElementById(item.getAttribute("href").slice(1));
    if (item.dataset.side === "method") {
      heading.textContent = item.querySelector(".node-name").textContent;
      note.textContent = item.dataset.description;
      const trends = section.querySelector(".method-trends");
      if (trends) links.append(trends.cloneNode(true));
    } else {
      const {method, representation, role} = item.dataset;
      const familyName = nodes.get(method).querySelector(".node-name").textContent.trim();
      const repName = nodes.get(representation).querySelector(".node-name").textContent.trim();
      heading.textContent = familyName + (role === "input" ? " ← " : " → ") + repName;
      note.textContent = section.querySelector(".source-note").textContent;
      const papers = document.createElement("ul");
      papers.className = "source-papers";
      for (const entry of section.querySelectorAll(".source-papers > li")) {
        const preview = document.createElement("li");
        preview.append(entry.querySelector("a").cloneNode(true));
        const citation = entry.querySelector("small");
        if (citation) preview.append(citation.cloneNode(true));
        papers.append(preview);
      }
      links.append(papers);
    }
    card.scrollTop = 0;
    item.setAttribute("aria-describedby", "relation-note");
  }

  function dismiss() {
    pinned = null;
    select(null);
  }

  function placeCard(owner, pointer) {
    const view = window.visualViewport;
    const left = view?.offsetLeft || 0, top = view?.offsetTop || 0;
    const right = left + (view?.width || document.documentElement.clientWidth);
    const bottom = top + (view?.height || document.documentElement.clientHeight);
    const gutter = 8;
    const row = owner.dataset.side === "method" ? owner.getBoundingClientRect() : null;
    const leftLane = row ? Math.min(row.right, right) - left - 2 * gutter : 0;
    const belowGraph = row !== null && leftLane < 240;
    card.classList.toggle("below-graph", belowGraph);
    card.style.maxWidth = "";
    card.style.maxHeight = "";
    if (belowGraph) return;
    if (row) {
      // Use the outside margin when it can hold the text. Otherwise tuck the
      // card above or below the selected label, within the left column.
      const margin = row.left - left - 2 * gutter;
      const outside = margin >= 160;
      card.style.maxWidth = Math.min(300, outside ? margin : leftLane) + "px";
      const above = row.top - top - 2 * gutter;
      const below = bottom - row.bottom - 2 * gutter;
      if (!outside) card.style.maxHeight = `min(26rem, ${Math.max(above, below)}px)`;
      const {width, height} = card.getBoundingClientRect();
      const x = outside ? row.left - gutter - width : left + gutter;
      let y = (row.top + row.bottom - height) / 2;
      if (!outside) y = below >= height || below >= above ? row.bottom + gutter : row.top - gutter - height;
      card.style.left = x + "px";
      card.style.top = Math.max(top + gutter, Math.min(y, bottom - height - gutter)) + "px";
      return;
    }
    const path = owner.querySelector(".wire");
    const point = pointer || path.getPointAtLength(path.getTotalLength() / 2).matrixTransform(path.getScreenCTM());
    const {width, height} = card.getBoundingClientRect();
    const x = point.x + width / 2 < right ? point.x - 18 : point.x - width + 18;
    const y = point.y + height + 12 <= bottom ? point.y + 8 : point.y - height - 8;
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
    if (signal.aborted) return;
    if (event.relatedTarget instanceof Node && (card.contains(event.relatedTarget) || current?.contains(event.relatedTarget))) {
      stopTimers();
      return;
    }
    if (pinned) return;
    clearTimeout(dismissTimer);
    dismissTimer = setTimeout(() => {
      if (pinned || card.contains(document.activeElement)) return;
      const focused = itemFrom(document.activeElement);
      if (focused?.matches(":focus-visible")) show(focused);
      else dismiss();
    }, 240);
  }

  for (const item of items) {
    item.addEventListener("pointerenter", event => {
      if (event.pointerType === "touch" || pinned || card.contains(document.activeElement)) return;
      const point = {x: event.clientX, y: event.clientY};
      stopTimers();
      // Allow the pointer to cross other curves on its way to the open card.
      if (item !== current && !card.hidden) switchTimer = setTimeout(() => show(item, point), 120);
      else show(item, point);
    });
    item.addEventListener("pointerleave", event => {
      if (event.pointerType !== "touch") {
        clearTimeout(switchTimer);
        leave(event);
      }
    });
    item.addEventListener("focus", () => {
      if (item !== pinned) pinned = null;
      // A touch-generated focus precedes click. Opening the inline card here can
      // scroll the tapped row out from under the finger before the click arrives.
      if (touchStart === item && item.dataset.side === "method") return;
      show(item);
    });
    item.addEventListener("blur", leave);
  }

  document.addEventListener("pointerdown", event => {
    const item = itemFrom(event.target);
    touchStart = event.pointerType === "touch" ? item : null;
    if (!item && !card.contains(event.target)) dismiss();
  }, {signal});

  document.addEventListener("focusin", event => {
    if (!graph.contains(event.target) && !card.contains(event.target)) dismiss();
  }, {signal});
  graph.addEventListener("pointercancel", () => { touchStart = null; });

  graph.addEventListener("click", event => {
    const item = itemFrom(event.target);
    const touch = event.pointerType === "touch" || (!event.pointerType && touchStart === item && event.detail > 0);
    touchStart = null;
    if (!item || event.ctrlKey || event.shiftKey || event.metaKey || event.altKey) return;
    if (item.dataset.side === "representation" && (!touch || pinned === item)) return;
    event.preventDefault();
    pinned = item;
    const keyboard = event.detail === 0;
    show(item, keyboard ? null : {x: event.clientX, y: event.clientY});
    if (!card.hidden && card.classList.contains("below-graph")) card.scrollIntoView({block: "nearest"});
    if (keyboard && !card.hidden) (links.querySelector("a") || document.getElementById("dismiss-relation")).focus();
  });

  card.addEventListener("pointerenter", stopTimers);
  card.addEventListener("pointerleave", event => {
    if (event.pointerType !== "touch") leave(event);
  });
  card.addEventListener("focusin", stopTimers);
  card.addEventListener("focusout", leave);

  function closeFromCard() {
    if (card.contains(document.activeElement)) current?.focus({preventScroll: !card.classList.contains("below-graph")});
    dismiss();
  }
  document.getElementById("dismiss-relation").addEventListener("click", closeFromCard);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && current) closeFromCard();
  }, {signal});
  card.addEventListener("keydown", event => {
    if (event.key !== "Tab") return;
    const focusables = card.querySelectorAll("button, a[href]");
    if (event.shiftKey && document.activeElement === focusables[0]) {
      event.preventDefault();
      current.focus({preventScroll: true});
      pinned = null;
    } else if (!event.shiftKey && document.activeElement === focusables[focusables.length - 1]) {
      event.preventDefault();
      const next = items[items.indexOf(current) + 1] || document.querySelector("#relation-sources summary");
      dismiss();
      next.focus();
    }
  });
  function refreshCard() {
    if (card.hidden) return;
    if (pinned || current === document.activeElement || card.contains(document.activeElement)) placeCard(current);
    else dismiss();
  }
  window.addEventListener("scroll", refreshCard, {passive: true, signal});
  window.addEventListener("resize", refreshCard, {signal});

  function followFragment() {
    const id = location.hash.slice(1);
    const target = document.getElementById(id);
    if (target?.matches(".relation-node")) {
      // Keep the traced node selected on touch. A representation tap returns to its trend.
      pinned = matchMedia("(pointer: coarse) and (hover: none)").matches ? target : null;
      target.focus({preventScroll: true});
      show(target);
    } else if (target?.closest("#relation-sources")) {
      const index = document.getElementById("relation-sources");
      if (!index.open) {
        index.open = true;
        target.scrollIntoView({block: "start"});
      }
    }
  }
  window.addEventListener("hashchange", followFragment, {signal});
  const initial = itemFrom(document.activeElement) || (matchMedia("(hover: hover)").matches &&
    graph.querySelector(".relation-node:hover, .relation-edge:hover"));
  if (initial) show(initial);
  followFragment();
}
