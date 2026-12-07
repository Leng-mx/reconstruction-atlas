"use strict";

(() => {
  const nav = document.querySelector(".view-nav");
  const tabs = Array.from(nav.querySelectorAll("a[data-view]"));
  const base = new URL("./", location.href);
  const paths = new Map(tabs.map(tab => [new URL(tab.href).pathname, tab.dataset.view]));
  paths.set(new URL("index.html", base).pathname, "methods");
  const figure = document.getElementById("atlas-figure");
  const details = document.getElementById("atlas-details");
  let view = document.body.dataset.view;
  let lifecycle = new AbortController();
  let displayedSearch = location.search;

  // Keep pristine markup for the entry URL as well as the two inert sibling views.
  const templates = new Map(Array.from(document.querySelectorAll("template[data-view]"),
    template => [template.dataset.view, template.content]));
  const entry = document.createDocumentFragment();
  for (const element of [...figure.children, ...details.children]) entry.append(element.cloneNode(true));
  templates.set(view, entry);

  const families = new Map();
  const presentation = {};
  const sharedParams = ["from", "to", "weeks"];
  function syncTabs() {
    displayedSearch = location.search;
    const params = new URLSearchParams(displayedSearch);
    if (view !== "relationships") families.set(view, params.get("family"));
    for (const tab of tabs) {
      const destination = tab.dataset.view;
      const query = new URLSearchParams();
      for (const key of sharedParams) if (params.has(key)) query.set(key, params.get(key));
      if (families.get(destination)) query.set("family", families.get(destination));
      const path = destination === "methods" ? "./" : destination + ".html";
      tab.setAttribute("href", path + (query.size ? "?" + query : ""));
      if (destination === view) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    }
  }

  function initialize() {
    if (view === "relationships") initializeRelationships(lifecycle.signal);
    else initializeTrend(lifecycle.signal);
  }

  function show(destination) {
    if (view !== "relationships") {
      const scale = document.getElementById("fixed-years");
      if (scale.validity.valid) presentation.years = scale.value;
      presentation.width = document.getElementById("plot-canvas").style.width;
      presentation.filters = document.getElementById("filter-toggle").getAttribute("aria-expanded");
    }
    lifecycle.abort();
    lifecycle = new AbortController();
    const content = templates.get(destination).cloneNode(true);
    figure.replaceChildren(content.firstElementChild);
    details.replaceChildren(content);
    document.body.dataset.view = view = destination;
    const graph = view === "relationships";
    const skip = document.querySelector(".skip");
    skip.href = graph ? "#relation-graph" : "#chart-sheet";
    skip.textContent = graph ? "Skip to relationships" : "Skip to chart";
    const tab = tabs.find(link => link.dataset.view === view);
    document.title = tab.textContent + " · Reconstruction Atlas";
    document.querySelector('meta[name="description"]').content = tab.dataset.description;
    if (!graph && presentation.years) {
      document.getElementById("fixed-years").defaultValue = presentation.years;
      document.getElementById("plot-canvas").style.width = presentation.width;
      document.getElementById("filter-toggle").setAttribute("aria-expanded", presentation.filters);
    }
    syncTabs();
    tab.focus({preventScroll: true});
    initialize();
    if (!location.hash) window.scrollTo(0, 0);
    else document.getElementById(location.hash.slice(1))?.scrollIntoView({block: "nearest"});
  }

  function navigate(url, {replace = false} = {}) {
    const destination = paths.get(url.pathname);
    if (!destination || url.origin !== base.origin || url.href === location.href) return;
    if (replace) history.replaceState(history.state, "", url);
    else history.pushState(null, "", url);
    show(destination);
  }
  window.atlasNavigate = navigate;

  document.addEventListener("click", event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.altKey || event.shiftKey) return;
    const link = event.target.closest?.("a[href]");
    if (!link || link.hasAttribute("download") || (link.hasAttribute("target") && link.getAttribute("target") !== "_self")) return;
    const url = new URL(link.getAttribute("href"), location.href);
    const destination = paths.get(url.pathname);
    if (url.origin !== base.origin || !destination) return;
    if (nav.contains(link) && destination === view) {
      event.preventDefault();
      return;
    }
    // Let ordinary same-view fragments keep their native scrolling and history.
    if (destination === view && url.search === location.search && url.hash) return;
    if (destination !== view && url.hash && !url.search) {
      const current = new URLSearchParams(location.search);
      for (const key of sharedParams) if (current.has(key)) url.searchParams.set(key, current.get(key));
    }
    event.preventDefault();
    navigate(url);
  });
  window.addEventListener("popstate", () => {
    const destination = paths.get(location.pathname);
    if (destination && (destination !== view || location.search !== displayedSearch)) show(destination);
  });
  document.addEventListener("atlas:settings", syncTabs);
  syncTabs();
  initialize();
})();
