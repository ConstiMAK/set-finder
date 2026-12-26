import { existsSync, readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { detectCards, type RgbaImage } from "./detect";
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

async function loadPhoto(name: string): Promise<RgbaImage> {
  const { data, info } = await sharp(`test-photos/prepared/${name}.png`)
    .rotate() // apply the EXIF orientation, as browsers do
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data };
}

async function readCards(image: RgbaImage): Promise<string[]> {
  return detectCards(await loadOpenCv(), image).map((d) => encode(d.card));
}

type Rgb = [number, number, number];

/** Changes every pixel. x and y go from 0 to 1. */
function recolor({ width, height, data }: RgbaImage, change: (color: Rgb, x: number, y: number) => Rgb): RgbaImage {
  const result = new Uint8ClampedArray(data);
  for (let i = 0; i < width * height; i++) {
    const color: Rgb = [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!];
    result.set(change(color, (i % width) / width, Math.floor(i / width) / height), i * 4);
  }
  return { width, height, data: result };
}

/** Cuts the photo so tightly that the outer cards lose a few pixels. */
async function cropIntoCards(image: RgbaImage): Promise<RgbaImage> {
  const corners = detectCards(await loadOpenCv(), image).flatMap((d) => d.corners);
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const left = Math.round(Math.min(...xs)) + 5;
  const top = Math.round(Math.min(...ys)) + 5;
  const width = Math.round(Math.max(...xs)) - 5 - left;
  const height = Math.round(Math.max(...ys)) - 5 - top;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const start = ((top + y) * image.width + left) * 4;
    data.set(image.data.subarray(start, start + width * 4), y * width * 4);
  }
  return { width, height, data };
}

describe.skipIf(labels.length === 0)("detectCards", () => {
  it.each(labels)("reads all cards in $name", { timeout: 20_000 }, async ({ name, cards }) => {
    expect(await readCards(await loadPhoto(name))).toEqual(cards);
  });

  // Imitates what other phones and lamps do to a photo.
  describe.each(labels.slice(0, 4))("with a changed $name", { timeout: 20_000 }, ({ name, cards }) => {
    it("reads all cards on a grayish table", async () => {
      const photo = recolor(await loadPhoto(name), ([r, g, b]) => [r, g, b + (Math.max(r, g, b) - b) * 0.7]);
      expect(await readCards(photo)).toEqual(cards);
    });

    it("reads all cards with glare", async () => {
      const photo = recolor(await loadPhoto(name), (color, x, y) => {
        const strength = Math.max(0, 1 - Math.hypot(x - 0.5, y - 0.4) / 0.3) * 0.85;
        return color.map((value) => value + (255 - value) * strength) as Rgb;
      });
      expect(await readCards(photo)).toEqual(cards);
    });

    it("reads all cards at the edge of the photo", async () => {
      expect(await readCards(await cropIntoCards(await loadPhoto(name)))).toEqual(cards);
    });
  });
});
