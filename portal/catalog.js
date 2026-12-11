const toolGroups = [
  ["Grid studies", "grid", ["grid", "load-flow", "per-unit", "voltage", "qv"]],
  ["Dynamics", "activity", ["modes", "frequency", "pll"]],
  ["Energy systems", "battery", ["storage", "dispatch", "commitment"]],
  ["Protection", "shield", ["symmetrical", "fault", "idmt", "ground"]],
  ["Equipment", "plug", ["transformer", "cable", "tx-loss", "three-phase", "volt-drop", "pull"]],
  ["Measurements", "waves", ["plot-viewer", "comtrade", "scada"]],
  ["Automation", "terminal", ["powerfactory", "pscad"]],
];

const resourceIcons = {
  simulation: "grid",
  dynamics: "activity",
  protection: "shield",
  equipment: "plug",
  fundamentals: "bolt",
  automation: "terminal",
  planning: "chart",
  "grid-data": "database",
  local: "book",
};

function textOf(element) {
  return element?.textContent.replace(/\s+/g, " ").trim() ?? "";
}

function linkText(element) {
  return textOf(element).replace(/\s*↗$/, "").trim();
}

function readUrl(link, base) {
  const href = link.getAttribute("href");
  if (!href) return null;
  try {
    const url = new URL(href, base);
    return ["http:", "https:"].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

function searchText(value) {
  return value.toLowerCase().normalize("NFKD")
    .replace(/[\p{Mark}®™]/gu, "")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim();
}

export function searchCatalog(items, query = "", category = "all") {
  const terms = searchText(query).split(/\s+/).filter(Boolean);
  return items.filter(item => {
    if (category !== "all" && item.category !== category) return false;
    if (!terms.length) return true;
    const index = searchText([item.title, item.description, item.category, item.source, item.keywords].join(" "));
    return terms.every(term => index.includes(term));
  });
}

export async function loadCatalog() {
  const catalogUrl = new URL("../tools/", import.meta.url);
  const response = await fetch(catalogUrl);
  if (!response.ok) throw new Error("The tool catalog could not be loaded.");
  const base = response.url || catalogUrl.href;
  const page = new DOMParser().parseFromString(await response.text(), "text/html");
  const entries = new Map();

  for (const link of page.querySelectorAll(".quick-grid a[href]")) {
    const url = readUrl(link, base);
    const title = textOf(link.querySelector("strong"));
    if (!url || !title) continue;
    const key = url.hash.slice(1) || url.pathname.split("/").filter(Boolean).pop();
    const [category, icon] = toolGroups.find(([, , keys]) => keys.includes(key)) ?? ["Grid studies", "grid"];
    let source = "Built-in calculator";
    if (url.pathname.includes("/workbench/")) source = "Study workbench";
    if (key === "load-flow") source = "Simulation lab";
    if (key === "plot-viewer") source = "Waveform viewer";
    entries.set(url.href, {
      id: url.href, url: url.href, title, description: textOf(link.querySelector("span")),
      category, icon, kind: "tool", source, keywords: "",
    });
  }

  for (const group of page.querySelectorAll(".directory-group")) {
    const category = textOf(group.querySelector("h3"));
    const icon = resourceIcons[group.dataset.category] ?? "book";
    for (const card of group.querySelectorAll(".directory-card")) {
      const link = card.querySelector("h4 a[href]");
      if (!link) continue;
      const url = readUrl(link, base);
      if (!url) continue;
      const title = linkText(link);
      const description = textOf(card.querySelector("p"));
      const keywords = card.dataset.keywords ?? "";
      const attribution = card.querySelector("small");
      const existing = entries.get(url.href);
      if (existing) {
        existing.keywords += ` ${keywords} ${title} ${description} ${category}`;
      } else {
        const source = textOf(attribution).split("·")[0].trim() || url.hostname;
        entries.set(url.href, { id: url.href, url: url.href, title, description,
          category, icon, kind: "resource", source, keywords });
      }

      for (const reference of card.querySelectorAll("small a[href]")) {
        const target = readUrl(reference, base);
        if (!target || entries.has(target.href)) continue;
        const label = linkText(reference);
        entries.set(target.href, {
          id: target.href, url: target.href, title: `${title} — ${label}`, description,
          category, icon, kind: "resource", source: target.hostname.replace(/^www\./, ""), keywords,
        });
      }
    }
  }

  if (!entries.size) throw new Error("The tool catalog is empty.");
  return [...entries.values()];
}
