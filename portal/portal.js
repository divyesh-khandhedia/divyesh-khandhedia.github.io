import { loadCatalog, searchCatalog } from "./catalog.js";
import { renderStudyFigure } from "./figure.js";
import { renderWorkspaceArt } from "./workspace-art.js";
import { icon } from "./icons.js";

const views = {
  overview: ["Overview", "Workspace overview", "Your power system studies, calculators, and engineering references."],
  library: ["Tool library", "Tool library", "Open a built-in engineering calculator, simulation, or study tool."],
  resources: ["Resource directory", "Resource directory", "Browse simulation software, technical references, and grid data sources."],
  saved: ["Saved items", "Saved items", "Your bookmarked tools and references, saved in this browser."],
  search: ["Search", "Search results", "Find tools and references across the portal."],
};
const quickAccess = ["#grid", "#modes", "#storage", "#fault", "#comtrade"];
const storageKey = "power-system-portal.saved.v1";
const $ = selector => document.querySelector(selector);
const search = $("#global-search");
const list = $("#catalog-list");
const filter = $("#category");
const menu = $(".mobile-menu");
const sidebar = $("#sidebar");
let catalog = [];
let catalogState = "loading";
let previousView = "#overview";
let toastTimer;
let focusAfterNavigation = false;

function readSaved(value) {
  try {
    const entries = JSON.parse(value);
    return new Set(Array.isArray(entries) ? entries.filter(id => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}
let saved = new Set();
let persistSaves = true;
try { saved = readSaved(localStorage.getItem(storageKey)); } catch { /* Saving remains available for this tab. */ }

function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

function route() {
  const [key, query] = location.hash.slice(1).split("?", 2);
  return { page: Object.hasOwn(views, key) ? key : "overview", params: new URLSearchParams(query) };
}

function routeUrl(page, params) {
  const query = params.toString();
  return "#" + page + (query ? "?" + query : "");
}

function announce(message) {
  clearTimeout(toastTimer);
  $("#feedback").textContent = message;
  toastTimer = setTimeout(() => { $("#feedback").textContent = ""; }, 2200);
}

function syncSaveButton(button, item) {
  const active = saved.has(item.id);
  const action = active ? "Remove " + item.title + " from saved items" : "Save " + item.title;
  button.setAttribute("aria-pressed", String(active));
  button.setAttribute("aria-label", action);
  button.title = action;
}

function toggleSaved(button, item) {
  // Read the latest persistent selection so another open tab's saves are retained.
  try {
    const stored = persistSaves ? localStorage.getItem(storageKey) : null;
    if (stored !== null) saved = readSaved(stored);
  } catch { /* Fall back to the current tab. */ }
  const adding = !saved.has(item.id);
  if (adding) saved.add(item.id);
  else saved.delete(item.id);
  try {
    localStorage.setItem(storageKey, JSON.stringify([...saved]));
    persistSaves = true;
  } catch {
    persistSaves = false;
  }
  $("#saved-count").textContent = saved.size;
  if (route().page === "saved") {
    const index = [...list.querySelectorAll(".save-button")].indexOf(button);
    render();
    const remaining = [...list.querySelectorAll(".save-button")];
    (remaining[Math.min(index, remaining.length - 1)] ?? list.querySelector("a"))?.focus();
  } else {
    syncSaveButton(button, item);
  }
  announce(adding ? (persistSaves ? "Item saved." : "Item saved for this tab.") : "Item removed from saved items.");
}

function itemRow(item) {
  const row = node("div", "catalog-row");
  row.setAttribute("role", "listitem");
  const link = node("a", "item-link");
  link.href = item.url;
  const glyph = node("span", "item-icon");
  glyph.dataset.tone = item.icon;
  glyph.append(icon(item.icon));
  const copy = node("span", "item-copy");
  copy.append(node("span", "item-title", item.title), node("span", "item-desc", item.description));
  link.append(glyph, copy, node("span", "tag", item.category));
  const button = node("button", "icon-button save-button");
  button.type = "button";
  button.append(icon("bookmark"));
  syncSaveButton(button, item);
  button.addEventListener("click", () => toggleSaved(button, item));
  row.append(link, button);
  return row;
}

function emptyState(title, description, symbol, action, href) {
  const box = node("div", "empty");
  box.append(icon(symbol, 28), node("h3", "", title), node("p", "", description));
  if (action) {
    const link = node("a", "empty-action", action);
    link.href = href;
    box.append(link);
  }
  return box;
}

function render() {
  const { page, params } = route();
  const [crumb, title, description] = views[page];
  document.title = title + " | Power System Portal";
  $("#crumb").textContent = crumb;
  $("#page-title").textContent = title;
  $("#page-description").textContent = description;
  $("#saved-count").textContent = saved.size;
  const overview = page === "overview";
  $("#overview-content").hidden = !overview;
  $("#list-heading").textContent = overview ? "Quick access" : "Results";
  $(".section-title").hidden = !overview;
  $("#view-library").hidden = !overview;
  const query = page === "search" ? params.get("q") ?? "" : "";
  if (search.value !== query) search.value = query;
  for (const link of document.querySelectorAll("[data-page]")) {
    if (link.dataset.page === page) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  $("#list-controls").hidden = overview || catalogState !== "ready";
  list.setAttribute("aria-busy", String(catalogState === "loading"));
  list.removeAttribute("role");
  if (catalogState === "loading") return;
  if (catalogState === "error") {
    const box = emptyState("Tool library unavailable", "You can retry or open the engineering tools directly.", "library", "Open tools", "../tools/");
    const retry = node("button", "empty-action", "Retry");
    retry.addEventListener("click", fetchItems);
    box.append(retry);
    list.replaceChildren(box);
    return;
  }
  let pool = catalog;
  if (page === "library") pool = catalog.filter(item => item.kind === "tool");
  if (page === "resources") pool = catalog.filter(item => item.kind === "resource");
  if (page === "saved") pool = catalog.filter(item => saved.has(item.id));
  if (overview) {
    pool = quickAccess.map(hash => catalog.find(item => item.kind === "tool" && new URL(item.url).hash === hash)).filter(Boolean);
  }
  const categories = [...new Set(pool.map(item => item.category))].sort();
  const category = categories.includes(params.get("category")) && !overview ? params.get("category") : "all";
  filter.replaceChildren(new Option("All categories", "all"), ...categories.map(name => new Option(name, name)));
  filter.value = category;
  filter.parentElement.hidden = categories.length === 0;
  const matches = searchCatalog(pool, query, category);
  const noun = { library: "tool", resources: "resource", search: "result" }[page] ?? "item";
  $("#results-count").textContent = matches.length + " " + noun + (matches.length === 1 ? "" : "s");
  if (!matches.length) {
    if (page === "saved" && !pool.length) {
      list.replaceChildren(emptyState("No saved items yet", "Select the bookmark beside a tool or resource to keep it here.", "bookmark", "Browse tool library", "#library"));
    } else {
      list.replaceChildren(emptyState("No matching items", "Try another search term or choose a different category.", "search", "Browse all tools", "#library"));
    }
    return;
  }
  list.setAttribute("role", "list");
  list.replaceChildren(...matches.map(itemRow));
}

async function fetchItems() {
  catalogState = "loading";
  list.replaceChildren(node("div", "placeholder", "Loading tools…"));
  render();
  try {
    catalog = await loadCatalog();
    catalogState = "ready";
  } catch {
    catalogState = "error";
  }
  render();
}

function setMenu(open) {
  document.body.classList.toggle("menu-open", open);
  menu.setAttribute("aria-expanded", String(open));
  $(".scrim").hidden = !open;
  $(".page").inert = open;
  if (open) (sidebar.querySelector('[aria-current="page"]') ?? sidebar.querySelector("a")).focus();
}

menu.addEventListener("click", () => setMenu(true));
$(".scrim").addEventListener("click", () => { setMenu(false); menu.focus(); });
matchMedia("(min-width: 781px)").addEventListener("change", event => { if (event.matches) setMenu(false); });

document.addEventListener("click", event => {
  const link = event.target.closest("a");
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (link.classList.contains("skip")) {
    event.preventDefault();
    $("#main-content").focus();
    return;
  }
  if (link.getAttribute("href")?.startsWith("#")) {
    setMenu(false);
    focusAfterNavigation = true;
    if (link.hash === location.hash) {
      $("#main-content").focus();
      window.scrollTo(0, 0);
      focusAfterNavigation = false;
    }
  }
});

function updateSearch() {
  const { page } = route();
  if (!search.value.trim()) {
    if (page === "search") history.replaceState(null, "", previousView);
    render();
    return;
  }
  if (page !== "search") previousView = location.hash || "#overview";
  const destination = routeUrl("search", new URLSearchParams({ q: search.value }));
  if (page === "search") history.replaceState(null, "", destination);
  else history.pushState(null, "", destination);
  render();
  window.scrollTo(0, 0);
}
search.addEventListener("input", updateSearch);
$(".searchbox").addEventListener("submit", event => { event.preventDefault(); updateSearch(); });
filter.addEventListener("change", () => {
  const { page, params } = route();
  if (filter.value === "all") params.delete("category");
  else params.set("category", filter.value);
  history.replaceState(null, "", routeUrl(page, params));
  render();
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && document.body.classList.contains("menu-open")) {
    setMenu(false);
    menu.focus();
  } else if (event.key === "Escape" && event.target === search) {
    search.value = "";
    updateSearch();
    search.blur();
  } else if ((event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.target.closest("input,select,textarea,[contenteditable=true]"))
      || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k")) {
    event.preventDefault();
    setMenu(false);
    search.focus();
    search.select();
  }
});
window.addEventListener("storage", event => {
  if (event.key === storageKey || event.key === null) { saved = readSaved(event.newValue); render(); }
});
window.addEventListener("hashchange", () => {
  setMenu(false);
  render();
  if (focusAfterNavigation) {
    $("#main-content").focus();
    window.scrollTo(0, 0);
    focusAfterNavigation = false;
  }
});

for (const mark of document.querySelectorAll("[data-icon]")) mark.append(icon(mark.dataset.icon));
renderStudyFigure($("#pv-chart"));
for (const art of document.querySelectorAll("[data-art]")) renderWorkspaceArt(art, art.dataset.art);
fetchItems();
