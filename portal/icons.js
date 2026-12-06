const paths = {
  brand: "M2 14h4l3-9 4 15 3-12 2 6h4",
  overview: "M3.5 3.5h7v7h-7z M14 3.5h6.5v7H14z M3.5 14h7v6.5h-7z M14 14h6.5v6.5H14z",
  library: "M3 4h4v16H3z M9 4h4v16H9z M15 5l3.7-.9 3.5 14.8-3.7.9z M3 8h4 M9 16h4",
  bookmark: "M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5v16l-6-4.25-6 4.25z",
  book: "M12 6.5C9.3 4.5 5.6 4 2.5 5v14c3.1-1 6.8-.5 9.5 1.5 2.7-2 6.4-2.5 9.5-1.5V5c-3.1-1-6.8-.5-9.5 1.5z M12 6.5v14",
  github: "M8 20.8v-2c-2.8.7-3.6-1.1-4.1-2.1M16 21v-3.2c0-.9-.3-1.5-.8-1.9 3.2-.4 5.4-1.6 5.4-5.5 0-1.2-.4-2.3-1.2-3.1.3-1 .3-2.2-.2-3.3-1.1 0-2.6.7-3.5 1.3a12 12 0 0 0-7.4 0C7.4 4.7 6 4 4.8 4c-.5 1.1-.5 2.3-.2 3.3-.8.8-1.2 1.9-1.2 3.1 0 3.9 2.2 5.1 5.4 5.5-.5.4-.8 1-.8 1.9",
  search: "M16.5 9.75a6.75 6.75 0 1 1-13.5 0 6.75 6.75 0 0 1 13.5 0z M14.75 14.75l5.75 5.75",
  menu: "M3 5.5h18 M3 12h18 M3 18.5h18",
  "chevron-right": "m9 5.5 6.5 6.5L9 18.5",
  "arrow-right": "M4 12h16 M14 6l6 6-6 6",
  "arrow-up-right": "M5.5 18.5l13-13 M7 5.5h11.5V17",
  x: "m6 6 12 12 M18 6 6 18",
  folder: "M3 7V5a1.5 1.5 0 0 1 1.5-1.5H9l2.5 3H19a2 2 0 0 1 2 2v10A1.5 1.5 0 0 1 19.5 20h-15A1.5 1.5 0 0 1 3 18.5V7z",
  grid: "M9 3h6v5H9z M2 16h6v5H2z M16 16h6v5h-6z M12 8v4 M5 16v-4h14v4",
  activity: "M2 12h4.5L10 4l4.1 15.5 3.2-8.7 1.8 1.2H22",
  bolt: "M14 2.5 4.5 14h6.8l-1 7.5L20 10h-7.2z",
  layers: "m2.5 8 9.5-5 9.5 5-9.5 5z M2.5 12l9.5 5 9.5-5 M2.5 16l9.5 5 9.5-5",
  terminal: "M3 4.5h18v15H3z m3.5 4 3 3-3 3 M12.5 15h4",
  waves: "M2 6.5c3.5-4 6.5 4 10 0s6.5 4 10 0 M2 12c3.5-4 6.5 4 10 0s6.5 4 10 0 M2 17.5c3.5-4 6.5 4 10 0s6.5 4 10 0",
  chart: "M3.5 3.5v17h17 M7 14.5l4.5-6 3.5 3 5-7",
  sliders: "M4 6h4m4 0h8 M4 12h9m4 0h3 M4 18h2m4 0h10 M12 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M17 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M10 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
  database: "M20 6c0 1.9-3.6 3.5-8 3.5S4 7.9 4 6s3.6-3.5 8-3.5 8 1.6 8 3.5z M4 6v12c0 1.9 3.6 3.5 8 3.5s8-1.6 8-3.5V6 M4 12c0 1.9 3.6 3.5 8 3.5s8-1.6 8-3.5",
  shield: "M12 2.5c2.3 1.8 5.3 3 8.5 3.5v5.5c0 4.2-3.2 7.8-8.5 10-5.3-2.2-8.5-5.8-8.5-10V6c3.2-.5 6.2-1.7 8.5-3.5z M8.5 12l2.5 2.5 4.5-5",
  plug: "M8 3v5 M16 3v5 M5 8h14 M6 8v3.5a6 6 0 0 0 12 0V8 M12 17.5V21",
  battery: "M3 6.5h15a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 16V8A1.5 1.5 0 0 1 3 6.5z M22 10v4 M5 10v4 M8 10v4",
  control: "M6 3v4m0 6v8 M12 3v9m0 6v3 M18 3v2m0 6v10 M3.5 7h5v6h-5z M9.5 12h5v6h-5z M15.5 5h5v6h-5z",
  check: "m4 12 5 5L20 6",
  panel: "M3 4h18v16H3z M9 4v16",
  filter: "M3 5h18l-7 8v5.5l-4 2V13z",
};

export function icon(name, size = 20) {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.65");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");

  const path = document.createElementNS(namespace, "path");
  path.setAttribute("d", paths[name] ?? paths.book);
  svg.append(path);
  return svg;
}
