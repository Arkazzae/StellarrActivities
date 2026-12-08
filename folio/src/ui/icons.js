/*
 * Line icons drawn for Folio on a 24-unit grid, 1.75 stroke, round ends.
 * Each is a list of SVG path strings (or ["circle", cx, cy, r]).
 */
const UI = {
  plus: ["M12 5v14", "M5 12h14"],
  more: [["circle", 5.5, 12, 1.3, true], ["circle", 12, 12, 1.3, true], ["circle", 18.5, 12, 1.3, true]],
  grip: [["circle", 9, 6.5, 1.25, true], ["circle", 15, 6.5, 1.25, true], ["circle", 9, 12, 1.25, true], ["circle", 15, 12, 1.25, true], ["circle", 9, 17.5, 1.25, true], ["circle", 15, 17.5, 1.25, true]],
  chevron: ["M9.5 6.5 15 12l-5.5 5.5"],
  search: [["circle", 10.5, 10.5, 5.5], "M15 15l4.5 4.5"],
  trash: ["M5 7h14", "M10 4.5h4", "M7 7l.8 11.2a1.6 1.6 0 0 0 1.6 1.5h5.2a1.6 1.6 0 0 0 1.6-1.5L17 7", "M10.3 10.5v6", "M13.7 10.5v6"],
  restore: ["M5 12a7 7 0 1 0 2.1-5", "M5 4.5V9h4.5"],
  page: ["M7 3.8h6.6L18 8.2v11a1.2 1.2 0 0 1-1.2 1.2H7a1.2 1.2 0 0 1-1.2-1.2V5A1.2 1.2 0 0 1 7 3.8Z", "M13.4 4v4.4H18", "M9 12.5h6", "M9 16h4"],
  lock: [["rect", 5.5, 10.5, 13, 9.5, 2], "M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"],
  voice: ["M4 10v4", "M8 7v10", "M12 4.5v15", "M16 8v8", "M20 10.5v3"],
  menu: ["M4.5 7h15", "M4.5 12h15", "M4.5 17h15"],
  close: ["M6.5 6.5l11 11", "M17.5 6.5l-11 11"],
  check: ["M5.5 12.5 10 17l8.5-9.5"],
  link: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"],
  copy: [["rect", 8.5, 8.5, 11, 11, 2], "M15.5 8.5V6.2a1.7 1.7 0 0 0-1.7-1.7H6.2a1.7 1.7 0 0 0-1.7 1.7v7.6a1.7 1.7 0 0 0 1.7 1.7h2.3"],
  download: ["M12 4.5v10", "M7.5 10.5 12 15l4.5-4.5", "M5 19.5h14"],
  upload: ["M12 15V5", "M7.5 9.5 12 5l4.5 4.5", "M5 19.5h14"],
  image: [["rect", 4, 5, 16, 14, 2], ["circle", 9, 10, 1.6], "M4.5 17l4.8-4.6 3.4 3.1 2.6-2.3 4.2 3.8"],
  file: ["M14 4H7.5A1.5 1.5 0 0 0 6 5.5v13A1.5 1.5 0 0 0 7.5 20h9a1.5 1.5 0 0 0 1.5-1.5V8Z", "M14 4v4h4"],
  code: ["M9 8 5 12l4 4", "M15 8l4 4-4 4", "M13.2 6.5l-2.4 11"],
  quote: ["M6 7v10", "M10 9h8", "M10 13h8", "M10 17h5"],
  bullets: [["circle", 6, 7.5, 1.2, true], ["circle", 6, 12, 1.2, true], ["circle", 6, 16.5, 1.2, true], "M10 7.5h9", "M10 12h9", "M10 16.5h9"],
  numbers: ["M5 6h1.5v4", "M4.8 10H7.2", "M4.8 14.2a1.3 1.3 0 0 1 2.4.6c0 .9-2.4 1.8-2.4 3.2h2.6", "M10.5 7.5h9", "M10.5 12h9", "M10.5 16.5h9"],
  todo: [["rect", 4.5, 5.5, 6, 6, 1.5], "M5.8 8.6l1.4 1.4 2.4-2.6", ["rect", 4.5, 13, 6, 6, 1.5], "M13.5 8.5h6", "M13.5 16h6"],
  toggle: ["M5 6l4 3-4 3", "M12 9h7.5", "M12 15.5h7.5", "M9 15.5h.5"],
  callout: [["rect", 4, 5, 16, 14, 3], "M8.5 10h7", "M8.5 14h4.5"],
  divider: ["M4 12h16", "M8 7.5h8", "M8 16.5h8"],
  text: ["M6 6.5h12", "M12 6.5v12", "M9.5 18.5h5"],
  heading: ["M6 5.5v13", "M14 5.5v13", "M6 12h8", "M17 10.5l2-1.5v9.5"],
  wide: ["M4.5 12h15", "M8 8.5 4.5 12 8 15.5", "M16 8.5l3.5 3.5-3.5 3.5"],
  narrow: ["M4.5 12h5", "M14.5 12h5", "M7 8.5 10.5 12 7 15.5", "M17 8.5 13.5 12l3.5 3.5"],
  up: ["M12 19V5", "M6.5 10.5 12 5l5.5 5.5"],
  down: ["M12 5v14", "M6.5 13.5 12 19l5.5-5.5"],
  duplicate: [["rect", 8, 8, 11.5, 11.5, 2], "M4.5 15.5V6.2a1.7 1.7 0 0 1 1.7-1.7h9.3", "M13.8 11v5", "M11.3 13.5h5"],
  move: ["M12 4v16", "M4 12h16", "M9.5 6.5 12 4l2.5 2.5", "M9.5 17.5 12 20l2.5-2.5", "M6.5 9.5 4 12l2.5 2.5", "M17.5 9.5 20 12l-2.5 2.5"],
  warning: ["M12 4.5 20.5 19h-17Z", "M12 10v4", ["circle", 12, 16.6, 0.9, true]],
  sidebar: [["rect", 3.5, 5, 17, 14, 2], "M9.5 5v14"],
  share: [["circle", 7, 12, 2.4], ["circle", 17, 6.5, 2.4], ["circle", 17, 17.5, 2.4], "M9.2 10.9 14.8 7.6", "M9.2 13.1l5.6 3.3"],
  markdown: [["rect", 3, 6, 18, 12, 2], "M6.5 15V9l2.5 3 2.5-3v6", "M15.5 9v5.5", "M13.5 12.8l2 2 2-2"],
  clock: [["circle", 12, 12, 8], "M12 7.5V12l3 2"],
  undo: ["M9 7 5 11l4 4", "M5.5 11h8.5a5 5 0 0 1 0 10h-2"],
  info: [["circle", 12, 12, 8], "M12 11v5", ["circle", 12, 8, 0.9, true]],
};

/** Glyphs a page may wear. */
export const PAGE_GLYPHS = {
  doc: UI.page,
  star: ["M12 4.5l2.3 4.8 5.2.7-3.8 3.6.9 5.2L12 16.3l-4.6 2.5.9-5.2-3.8-3.6 5.2-.7Z"],
  flag: ["M6 20.5V4.5", "M6 5h10.5l-2 4 2 4H6"],
  bookmark: ["M7 4.5h10v15.5l-5-3.6-5 3.6Z"],
  leaf: ["M5 19c0-8 5-13.5 14.5-14-.3 9.5-5.6 14.5-13.5 14.5", "M5 19c3-3.5 6-6 9.5-8"],
  flame: ["M12 20.5a6 6 0 0 1-6-6c0-4.5 4.5-6 4.5-11 3 2 7.5 5.5 7.5 11a6 6 0 0 1-6 6Z", "M12 20.5a2.5 2.5 0 0 1-2.5-2.5c0-2 2.5-3 2.5-5 1.5 1.3 2.5 2.6 2.5 5a2.5 2.5 0 0 1-2.5 2.5Z"],
  bulb: ["M9 17.5h6", "M10 20.5h4", "M9.2 15c-1.6-1.2-2.7-3-2.7-5a5.5 5.5 0 0 1 11 0c0 2-1.1 3.8-2.7 5Z"],
  heart: ["M12 19.5s-7.5-4.4-7.5-9.6A4.1 4.1 0 0 1 12 7.8a4.1 4.1 0 0 1 7.5 2.1c0 5.2-7.5 9.6-7.5 9.6Z"],
  book: ["M12 6.5c-2-1.5-4.8-2-7.5-1.5v13c2.7-.5 5.5 0 7.5 1.5 2-1.5 4.8-2 7.5-1.5V5c-2.7-.5-5.5 0-7.5 1.5Z", "M12 6.5v13"],
  calendar: [["rect", 4, 5.5, 16, 14.5, 2], "M4 10h16", "M8.5 3.5v4", "M15.5 3.5v4"],
  target: [["circle", 12, 12, 8], ["circle", 12, 12, 4.5], ["circle", 12, 12, 1.2, true]],
  gear: [["circle", 12, 12, 3], "M12 3.5v2.5", "M12 18v2.5", "M3.5 12H6", "M18 12h2.5", "M6 6l1.8 1.8", "M16.2 16.2 18 18", "M6 18l1.8-1.8", "M16.2 7.8 18 6"],
  map: ["M4 6.5l5-2 6 2 5-2v13l-5 2-6-2-5 2Z", "M9 4.5v13", "M15 6.5v13"],
  music: ["M9 17.5V6l10-2v11.5", ["circle", 6.8, 17.5, 2.3], ["circle", 16.8, 15.5, 2.3]],
  chat: ["M5 6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v8a1.5 1.5 0 0 1-1.5 1.5H11l-4 3.5V16h-.5A1.5 1.5 0 0 1 5 14.5Z"],
  flask: ["M10 4h4", "M10.5 4v5.5L5.3 18a1.6 1.6 0 0 0 1.4 2.5h10.6a1.6 1.6 0 0 0 1.4-2.5l-5.2-8.5V4", "M7.8 14.5h8.4"],
  camera: ["M4.5 8.5A1.5 1.5 0 0 1 6 7h2l1.5-2h5L16 7h2a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 18 19H6a1.5 1.5 0 0 1-1.5-1.5Z", ["circle", 12, 12.8, 3.2]],
  home: ["M4.5 11 12 4.5l7.5 6.5", "M6.5 9.5v10h11v-10", "M10 19.5v-5h4v5"],
  puzzle: ["M5 9h3a2 2 0 1 1 4 0h3v3a2 2 0 1 1 0 4v3h-3a2 2 0 1 0-4 0H5v-3a2 2 0 1 0 0-4Z"],
  coffee: ["M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5Z", "M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16", "M8.5 3.5v2.5", "M12 3.5v2.5"],
  bolt: ["M13 3.5 5.5 13.5H12l-1 7 7.5-10H12Z"],
  globe: [["circle", 12, 12, 8], "M4 12h16", "M12 4c2.4 2.5 3.5 5.2 3.5 8s-1.1 5.5-3.5 8c-2.4-2.5-3.5-5.2-3.5-8S9.6 6.5 12 4Z"],
  check: ["M5.5 12.5 10 17l8.5-9.5"],
  pin: ["M9 4h6l-1 5 3 3H7l3-3Z", "M12 12v8.5"],
};

export const GLYPH_TONES = ["ink", "clay", "moss", "sea", "plum", "gold"];

const NS = "http://www.w3.org/2000/svg";

const draw = (parts, { size = 18, label = null, className = "icon" } = {}) => {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("class", className);
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else svg.setAttribute("aria-hidden", "true");
  for (const part of parts) {
    let node;
    if (typeof part === "string") {
      node = document.createElementNS(NS, "path");
      node.setAttribute("d", part);
    } else if (part[0] === "circle") {
      node = document.createElementNS(NS, "circle");
      node.setAttribute("cx", String(part[1]));
      node.setAttribute("cy", String(part[2]));
      node.setAttribute("r", String(part[3]));
      if (part[4]) node.setAttribute("class", "fill");
    } else if (part[0] === "rect") {
      node = document.createElementNS(NS, "rect");
      node.setAttribute("x", String(part[1]));
      node.setAttribute("y", String(part[2]));
      node.setAttribute("width", String(part[3]));
      node.setAttribute("height", String(part[4]));
      node.setAttribute("rx", String(part[5] ?? 0));
    }
    if (node) svg.append(node);
  }
  return svg;
};

export const icon = (name, options) => draw(UI[name] ?? UI.page, options);

/** A page's icon as stored ("glyph" or "glyph:tone"), drawn; the plain page glyph when unset. */
export const pageIcon = (value, options = {}) => {
  const [glyph, tone] = String(value || "").split(":");
  const svg = draw(PAGE_GLYPHS[glyph] ?? PAGE_GLYPHS.doc, { ...options, className: "icon page-glyph" });
  svg.dataset.tone = GLYPH_TONES.includes(tone) ? tone : value ? "ink" : "muted";
  return svg;
};
