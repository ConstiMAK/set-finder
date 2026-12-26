import type { CV, Mat } from "@techstark/opencv-js";
import type { Card } from "./set";

export const EXPECTED_CARDS = 12;

/** Photos should be scaled down to this long side before detection. */
export const MAX_PHOTO_SIDE = 1600;

export interface Point {
  x: number;
  y: number;
}

export interface DetectedCard {
  card: Card;
  /** Corner points in photo pixels, in drawing order. */
  corners: Point[];
}

/** Any RGBA image, such as the browser's ImageData. */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

type Rgb = [number, number, number];

// Size of a straightened card. Real cards have a side ratio of about 1.55.
const CARD_WIDTH = 372;
const CARD_HEIGHT = 240;
const CARD_RATIO = CARD_WIDTH / CARD_HEIGHT;

interface Candidate {
  corners: Point[];
  area: number;
  /** Difference from the outline of a perfect card. */
  error: number;
}

type FoundCard = Candidate & { card: Card };

export function detectCards(cv: CV, image: RgbaImage): DetectedCard[] {
  const photo = new cv.Mat(image.height, image.width, cv.CV_8UC4);
  try {
    photo.data.set(image.data);
    let found: FoundCard[] = [];
    // One search is enough for most photos. Glare, hard shadows or a grayish table need more.
    for (const candidates of searchCandidates(cv, photo)) {
      found = addCandidates(cv, photo, found, candidates);
      if (withSimilarSize(found).length >= EXPECTED_CARDS) break;
    }
    return sortInReadingOrder(
      withSimilarSize(found)
        .slice(0, EXPECTED_CARDS)
        .map(({ card, corners }) => ({ card, corners })),
    );
  } finally {
    photo.delete();
  }
}

/** Adds readable cards. Of several outlines for the same card, the clearly better one stays. */
function addCandidates(cv: CV, photo: Mat, found: FoundCard[], candidates: Candidate[]): FoundCard[] {
  const result = [...found];
  for (const candidate of candidates.sort((a, b) => a.error - b.error)) {
    const overlapping = result.filter((other) => overlap(candidate, other));
    if (overlapping.some((other) => candidate.error > other.error - 0.1)) continue;
    const card = readCard(cv, photo, candidate.corners);
    if (!card) continue;
    for (const other of overlapping) result.splice(result.indexOf(other), 1);
    result.push({ ...candidate, card });
  }
  return result;
}

/** Cards differ in size only by perspective, so strong outliers are not cards. Best cards first. */
function withSimilarSize(found: FoundCard[]): FoundCard[] {
  const median = percentile(found.map((c) => c.area), 0.5);
  const difference = (c: FoundCard) => Math.abs(Math.log(c.area / median));
  return found
    .filter((c) => difference(c) < Math.log(3))
    .sort((a, b) => a.error + difference(a) - b.error - difference(b));
}

function overlap(a: Candidate, b: Candidate): boolean {
  return contains(a.corners, center(b)) || contains(b.corners, center(a));
}

function contains(corners: Point[], point: Point): boolean {
  const sides = corners.map((from, i) => {
    const to = corners[(i + 1) % corners.length]!;
    return (to.x - from.x) * (point.y - from.y) - (to.y - from.y) * (point.x - from.x);
  });
  return sides.every((s) => s >= 0) || sides.every((s) => s <= 0);
}

/** Separates cards from the table in different ways, the most reliable one first. */
function* searchCandidates(cv: CV, photo: Mat): Generator<Candidate[]> {
  const blue = new cv.Mat(photo.rows, photo.cols, cv.CV_8UC1);
  const whiteness = new cv.Mat(photo.rows, photo.cols, cv.CV_8UC1);
  const mask = new cv.Mat();
  const otsu = cv.THRESH_BINARY + cv.THRESH_OTSU;

  try {
    const rgba = photo.data;
    const blueValues = blue.data;
    const whitenessValues = whiteness.data;
    for (let i = 0; i < blueValues.length; i++) {
      const b = rgba[i * 4 + 2]!;
      blueValues[i] = b;
      // The offset keeps noise in nearly black areas from looking white.
      whitenessValues[i] = (255 * b) / (Math.max(rgba[i * 4]!, rgba[i * 4 + 1]!, b) + 20);
    }
    cv.GaussianBlur(blue, blue, new cv.Size(5, 5), 0);
    cv.GaussianBlur(whiteness, whiteness, new cv.Size(5, 5), 0);

    // Wood reflects little blue light and white cards a lot, even in shadow.
    cv.threshold(blue, mask, 0, 255, otsu);
    yield findOutlines(cv, mask);

    // The ratio of blue to the other colors hardly depends on how much light a card gets.
    cv.threshold(whiteness, mask, 0, 255, otsu);
    yield findOutlines(cv, mask);

    // Comparing with the surroundings evens out brightness differences across the photo.
    const surroundings = Math.round(Math.max(photo.rows, photo.cols) / 8) * 2 + 1;
    cv.adaptiveThreshold(blue, mask, 255, cv.ADAPTIVE_THRESH_MEAN_C, cv.THRESH_BINARY, surroundings, -10);
    yield findOutlines(cv, mask);

    // Somewhere between table and card brightness there is a limit that fits each single card.
    for (const limit of [120, 160, 80, 200, 100, 140, 180, 60, 220, 40, 235]) {
      cv.threshold(blue, mask, limit, 255, cv.THRESH_BINARY);
      yield findOutlines(cv, mask);
    }
  } finally {
    [blue, whiteness, mask].forEach((m) => m.delete());
  }
}

/** Finds outlines shaped like a card in a black and white image. */
function findOutlines(cv: CV, mask: Mat): Candidate[] {
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));
  const candidates: Candidate[] = [];

  try {
    cv.morphologyEx(mask, mask, cv.MORPH_OPEN, kernel);
    cv.findContours(mask, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);

    const minArea = (mask.rows * mask.cols) / 400;
    for (let i = 0; i < contours.size(); i++) {
      const contour = contours.get(i);
      const area = cv.contourArea(contour);
      if (area >= minArea) {
        const rect = cv.minAreaRect(contour);
        const { width, height } = rect.size;
        const ratio = Math.max(width, height) / Math.min(width, height);
        const fill = area / (width * height);
        if (fill > 0.8 && ratio > 1.15 && ratio < 2.1) {
          candidates.push({
            corners: fitCorners(contour.data32S, cv.boxPoints(rect) as unknown as Point[]),
            area,
            error: Math.abs(Math.log(ratio / CARD_RATIO)) + (1 - fill),
          });
        }
      }
      contour.delete();
    }
  } finally {
    [contours, hierarchy, kernel].forEach((m) => m.delete());
  }
  return candidates;
}

/**
 * Fits a line to each side of the outline and intersects neighbouring lines.
 * This ignores the rounded corners and follows the perspective of the card.
 */
function fitCorners(outline: Int32Array, box: Point[]): Point[] {
  const sides = box.map((start, i) => {
    const end = box[(i + 1) % 4]!;
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    const ux = (end.x - start.x) / length;
    const uy = (end.y - start.y) / length;
    const points: Point[] = [];
    for (let p = 0; p < outline.length; p += 2) {
      const dx = outline[p]! - start.x;
      const dy = outline[p + 1]! - start.y;
      const along = (dx * ux + dy * uy) / length;
      const away = Math.abs(dx * uy - dy * ux) / length;
      if (along > 0.2 && along < 0.8 && away < 0.15) points.push({ x: outline[p]!, y: outline[p + 1]! });
    }
    return fitLine(points);
  });

  const corners = box.map((_, i) => {
    const previous = sides[(i + 3) % 4];
    const current = sides[i];
    return previous && current ? intersect(previous, current) : undefined;
  });
  return corners.every((c) => c !== undefined) ? (corners as Point[]) : box;
}

interface Line {
  point: Point;
  dx: number;
  dy: number;
}

function fitLine(points: Point[]): Line | undefined {
  if (points.length < 5) return undefined;
  const x = points.reduce((sum, p) => sum + p.x, 0) / points.length;
  const y = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  let xx = 0;
  let xy = 0;
  let yy = 0;
  for (const p of points) {
    xx += (p.x - x) ** 2;
    xy += (p.x - x) * (p.y - y);
    yy += (p.y - y) ** 2;
  }
  const angle = Math.atan2(2 * xy, xx - yy) / 2;
  return { point: { x, y }, dx: Math.cos(angle), dy: Math.sin(angle) };
}

function intersect(a: Line, b: Line): Point | undefined {
  const cross = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(cross) < 0.1) return undefined;
  const t = ((b.point.x - a.point.x) * b.dy - (b.point.y - a.point.y) * b.dx) / cross;
  return { x: a.point.x + t * a.dx, y: a.point.y + t * a.dy };
}

/** Straightens a card to landscape, so that its symbols stand side by side. */
function straighten(cv: CV, photo: Mat, corners: Point[]): Mat {
  const [a, b, c] = corners as [Point, Point, Point, Point];
  const firstSideIsLong = Math.hypot(b.x - a.x, b.y - a.y) > Math.hypot(c.x - b.x, c.y - b.y);
  const ordered = firstSideIsLong ? corners : [...corners.slice(1), a];
  const from = cv.matFromArray(4, 1, cv.CV_32FC2, ordered.flatMap((p) => [p.x, p.y]));
  const to = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, CARD_WIDTH, 0, CARD_WIDTH, CARD_HEIGHT, 0, CARD_HEIGHT]);
  const transform = cv.getPerspectiveTransform(from, to);
  const card = new cv.Mat();
  cv.warpPerspective(photo, card, transform, new cv.Size(CARD_WIDTH, CARD_HEIGHT), cv.INTER_LINEAR);
  [from, to, transform].forEach((m) => m.delete());
  return card;
}

export interface SymbolMeasurement {
  /** Outline area relative to its convex hull; low for squiggles. */
  solidity: number;
  /** Outline area relative to its bounding rectangle; low for diamonds. */
  extent: number;
  /** How much ink the inside has: about 0 for open and 1 for solid symbols. */
  fill: number;
  /** Light absorbed along the whole outline per color channel, relative to the white card. */
  absorbed: Rgb;
}

/**
 * How much darker than its surroundings an outline must be. The first limit fits most cards,
 * lower ones find symbols washed out by glare, higher ones ignore shadows and noise.
 */
const OUTLINE_CONTRASTS = [12, 7, 18, 4];

/** Measures every symbol on a card. Exported to inspect the raw values. */
export function measureCard(cv: CV, photo: Mat, corners: Point[], contrast = OUTLINE_CONTRASTS[0]!): SymbolMeasurement[] {
  const card = straighten(cv, photo, corners);
  const darkest = new cv.Mat(card.rows, card.cols, cv.CV_8UC1);
  const edges = new cv.Mat();
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  const kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(5, 5));
  const found: { index: number; area: number; left: number; right: number }[] = [];

  try {
    // Every ink is dark in at least one color channel, even thin red lines.
    const pixels = card.data;
    const values = darkest.data;
    for (let i = 0; i < values.length; i++) {
      values[i] = Math.min(pixels[i * 4]!, pixels[i * 4 + 1]!, pixels[i * 4 + 2]!);
    }
    // Comparing with the neighbourhood finds outlines but not soft shadows.
    cv.adaptiveThreshold(darkest, edges, 255, cv.ADAPTIVE_THRESH_MEAN_C, cv.THRESH_BINARY_INV, 41, contrast);
    cv.morphologyEx(edges, edges, cv.MORPH_CLOSE, kernel);
    cv.findContours(edges, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE);
    for (let i = 0; i < contours.size(); i++) {
      const contour = contours.get(i);
      const box = cv.boundingRect(contour);
      const area = cv.contourArea(contour);
      const isSymbolSize =
        box.height > CARD_HEIGHT * 0.45 &&
        box.height < CARD_HEIGHT * 0.9 &&
        box.width > CARD_WIDTH * 0.12 &&
        box.width < CARD_WIDTH * 0.35;
      // Edges of shadows are neither centered on the card nor filled shapes.
      const isCentered = Math.abs(box.y + box.height / 2 - CARD_HEIGHT / 2) < CARD_HEIGHT * 0.1;
      const isFilledShape = area > box.width * box.height * 0.4;
      if (isSymbolSize && isCentered && isFilledShape) {
        found.push({ index: i, area, left: box.x, right: box.x + box.width });
      }
      contour.delete();
    }

    // Symbols stand side by side, so anything overlapping a larger outline is a fragment of it.
    const symbols = found.filter(
      (a) => !found.some((b) => b.area > a.area && a.left < b.right && b.left < a.right),
    );
    // Symbols are printed around the center of the card, so an off-center group is incomplete.
    const groupCenter =
      (Math.min(...symbols.map((s) => s.left)) + Math.max(...symbols.map((s) => s.right))) / 2;
    if (Math.abs(groupCenter - CARD_WIDTH / 2) > CARD_WIDTH * 0.07) return [];
    return symbols.map(({ index }) => measureSymbol(cv, card, contours, index));
  } finally {
    [card, darkest, edges, contours, hierarchy, kernel].forEach((m) => m.delete());
  }
}

function measureSymbol(
  cv: CV,
  card: Mat,
  contours: InstanceType<CV["MatVector"]>,
  index: number,
): SymbolMeasurement {
  const contour = contours.get(index);
  const hull = new cv.Mat();
  const whole = cv.Mat.zeros(card.rows, card.cols, cv.CV_8UC1);
  const inside = new cv.Mat();
  const around = new cv.Mat();
  const kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, new cv.Size(19, 19));
  try {
    cv.convexHull(contour, hull);
    const area = cv.contourArea(contour);
    const rect = cv.minAreaRect(contour);

    cv.drawContours(whole, contours, index, new cv.Scalar(255), cv.FILLED);
    cv.erode(whole, inside, kernel);
    cv.dilate(whole, around, kernel);

    // Every access to Mat.data creates a new view, so keep them for the loop.
    const pixels = card.data;
    const wholeMask = whole.data;
    const insideMask = inside.data;
    const aroundMask = around.data;
    const white: number[][] = [[], [], []];
    const outline: { color: Rgb; sum: number }[] = [];
    const insideSum: Rgb = [0, 0, 0];
    let insideCount = 0;
    for (let p = 0; p < wholeMask.length; p++) {
      if (!aroundMask[p]) continue;
      const color: Rgb = [pixels[p * 4]!, pixels[p * 4 + 1]!, pixels[p * 4 + 2]!];
      if (!wholeMask[p]) {
        color.forEach((value, c) => white[c]!.push(value));
      } else if (insideMask[p]) {
        color.forEach((value, c) => (insideSum[c]! += value));
        insideCount++;
      } else {
        outline.push({ color, sum: color[0] + color[1] + color[2] });
      }
    }

    const paper = white.map((values) => percentile(values, 0.7)) as Rgb;
    const absorbedBy = (pixels: { color: Rgb }[]) =>
      paper.map((value, c) => 1 - pixels.reduce((sum, p) => sum + p.color[c]!, 0) / pixels.length / value) as Rgb;
    // The darkest outline pixels show how strong the ink is without any white mixed in.
    outline.sort((a, b) => a.sum - b.sum);
    const ink = absorbedBy(outline.slice(0, Math.ceil(outline.length * 0.2)));
    const insideAbsorbed = paper.map((value, c) => 1 - insideSum[c]! / Math.max(insideCount, 1) / value);

    return {
      solidity: area / cv.contourArea(hull),
      extent: area / (rect.size.width * rect.size.height),
      fill: Math.max(...insideAbsorbed) / Math.max(...ink),
      absorbed: absorbedBy(outline),
    };
  } finally {
    [contour, hull, whole, inside, around, kernel].forEach((m) => m.delete());
  }
}

function readCard(cv: CV, photo: Mat, corners: Point[]): Card | undefined {
  let symbols: SymbolMeasurement[] = [];
  for (const contrast of OUTLINE_CONTRASTS) {
    symbols = measureCard(cv, photo, corners, contrast);
    if (symbols.length >= 1 && symbols.length <= 3) break;
  }
  const number = symbols.length;
  if (number !== 1 && number !== 2 && number !== 3) return undefined;

  // All symbols on a card are the same, so use the middle value of each measurement.
  const middle = (pick: (s: SymbolMeasurement) => number) => percentile(symbols.map(pick), 0.5);
  const absorbed = ([0, 1, 2] as const).map((c) => middle((s) => s.absorbed[c])) as Rgb;
  const extent = middle((s) => s.extent);
  const solidity = middle((s) => s.solidity);
  const fill = middle((s) => s.fill);

  // Limits sit in the middle of the gaps measured on the test photos.
  return {
    number,
    shape: extent < 0.68 ? "diamond" : solidity < 0.92 ? "squiggle" : "oval",
    // Ink absorbs its own color the least.
    color: (["red", "green", "purple"] as const)[absorbed.indexOf(Math.min(...absorbed))]!,
    shading: fill < 0.12 ? "open" : fill < 0.65 ? "striped" : "solid",
  };
}

function percentile(values: number[], fraction: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))] ?? 0;
}

function center(card: { corners: Point[] }): Point {
  return {
    x: card.corners.reduce((sum, p) => sum + p.x, 0) / 4,
    y: card.corners.reduce((sum, p) => sum + p.y, 0) / 4,
  };
}

/** Rows from top to bottom, cards within a row from left to right. */
function sortInReadingOrder(cards: DetectedCard[]): DetectedCard[] {
  const remaining = [...cards].sort((a, b) => center(a).y - center(b).y);
  const sorted: DetectedCard[] = [];
  while (remaining.length > 0) {
    const first = remaining[0]!;
    const ys = first.corners.map((p) => p.y);
    const limit = center(first).y + (Math.max(...ys) - Math.min(...ys)) / 2;
    const rowLength = remaining.filter((c) => center(c).y < limit).length;
    sorted.push(...remaining.splice(0, rowLength).sort((a, b) => center(a).x - center(b).x));
  }
  return sorted;
}
