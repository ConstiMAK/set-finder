import type { Card } from "./set";

export const SYMBOL_COLORS: Record<Card["color"], string> = {
  red: "#e5231b",
  green: "#008f45",
  purple: "#4b1e8f",
};

const VIEW_BOX = "0 0 20 36";

const OUTLINES: Record<Card["shape"], string> = {
  diamond: "M10 1.5 L18.5 18 L10 34.5 L1.5 18 Z",
  oval: "M10 1.5 A8.5 8.5 0 0 1 18.5 10 V26 A8.5 8.5 0 0 1 1.5 26 V10 A8.5 8.5 0 0 1 10 1.5 Z",
  squiggle:
    "M3 3 C9 -0.5 18 3 18 12 C18 18 14.5 21 15.5 26 C16 29 19 31 17 33 C12 36.5 2.5 34 2.5 25 C2.5 19 6 16 5 11 C4.5 7 1 5 3 3 Z",
};

// Far fewer stripes than on the real cards, so that they stay visible at a small size.
const STRIPES: Record<Card["shape"], string> = {
  diamond: "M7.5 7 H12.5 M5 12 H15 M2.5 17 H17.5 M4 22 H16 M6.5 27 H13.5",
  oval: "M2.5 7 H17.5 M1.5 12 H18.5 M1.5 17 H18.5 M1.5 22 H18.5 M1.5 27 H18.5",
  squiggle: "M4 7 H17 M5 12 H18 M4.5 17 H17 M3 22 H15.5 M2.5 27 H15.5",
};

/** Draws one symbol. It has the text color unless a color is given. */
export function createSymbol(shape: Card["shape"], shading: Card["shading"], color = "currentColor"): SVGSVGElement {
  const svg = createSvgElement("svg");
  svg.setAttribute("viewBox", VIEW_BOX);
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("symbol");
  svg.style.color = color;

  const outline = createSvgElement("path");
  outline.setAttribute("d", OUTLINES[shape]);
  if (shading === "solid") outline.classList.add("solid");
  svg.append(outline);

  if (shading === "striped") {
    const stripes = createSvgElement("path");
    stripes.setAttribute("d", STRIPES[shape]);
    stripes.classList.add("stripes");
    svg.append(stripes);
  }
  return svg;
}

/** The number followed by a single symbol that shows shape, color and shading. */
export function createCardSummary({ number, shape, color, shading }: Card): [string, SVGSVGElement] {
  return [String(number), createSymbol(shape, shading, SYMBOL_COLORS[color])];
}

function createSvgElement<K extends keyof SVGElementTagNameMap>(name: K): SVGElementTagNameMap[K] {
  return document.createElementNS("http://www.w3.org/2000/svg", name);
}
