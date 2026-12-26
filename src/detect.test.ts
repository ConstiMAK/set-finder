import { existsSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { detectCards } from "./detect";
import { loadOpenCv } from "./opencv";
import type { Card } from "./set";

// The photos are not in the repo, see CLAUDE.md.
const LABELS = "test-photos/labels.txt";
const labels = existsSync(LABELS)
  ? readFileSync(LABELS, "utf8")
      .split("\n")
      .filter((line) => line.startsWith("IMG_"))
      .map((line) => {
        const [name, cards] = line.split(":") as [string, string];
        return { name, cards: cards.replaceAll("|", " ").trim().split(/\s+/) };
      })
  : [];

const SHADING_CODES = { solid: "s", striped: "t", open: "o" };
const SHAPE_CODES = { diamond: "D", oval: "O", squiggle: "S" };
const encode = (c: Card) => `${c.number}${c.color[0]}${SHADING_CODES[c.shading]}${SHAPE_CODES[c.shape]}`;

describe.skipIf(labels.length === 0)("detectCards", () => {
  it.each(labels)("reads all cards in $name", { timeout: 20_000 }, async ({ name, cards }) => {
    const cv = await loadOpenCv();
    const { data, info } = await sharp(`test-photos/prepared/${name}.png`)
      .rotate() // apply the EXIF orientation, as browsers do
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const detected = detectCards(cv, { width: info.width, height: info.height, data });
    expect(detected.map((d) => encode(d.card))).toEqual(cards);
  });
});
