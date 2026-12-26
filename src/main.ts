import "./style.css";
import { EXPECTED_CARDS, MAX_PHOTO_SIDE, type DetectedCard } from "./detect";
import type { DetectRequest, DetectResponse } from "./detect.worker";
import { findSets, type SetIndices } from "./set";

const element = <T extends Element>(id: string) => document.querySelector<T>(`#${id}`)!;

const input = element<HTMLInputElement>("photo-input");
const status = element<HTMLParagraphElement>("status");
const result = element<HTMLDivElement>("result");
const photo = element<HTMLCanvasElement>("photo");
const overlay = element<SVGSVGElement>("overlay");
const navigation = element<HTMLDivElement>("set-navigation");
const setPosition = element<HTMLSpanElement>("set-position");

const worker = new Worker(new URL("./detect.worker.ts", import.meta.url), { type: "module" });

let currentRequest = 0;
let cards: DetectedCard[] = [];
let sets: SetIndices[] = [];
let currentSet = 0;

input.addEventListener("change", async () => {
  const file = input.files?.[0];
  if (!file) return;
  input.value = ""; // Allow choosing the same file again.

  const id = ++currentRequest;
  navigation.hidden = true;
  result.hidden = true;
  overlay.replaceChildren();
  status.textContent = "Karten werden gesucht …";

  let image: ImageData;
  try {
    image = await drawPhoto(file, id);
  } catch {
    if (id === currentRequest) status.textContent = "Das Foto konnte nicht geöffnet werden.";
    return;
  }
  if (id !== currentRequest) return;
  result.hidden = false;
  const request: DetectRequest = { id, image };
  worker.postMessage(request, [image.data.buffer]);
});

worker.addEventListener("message", (event: MessageEvent<DetectResponse>) => {
  const response = event.data;
  if (response.id !== currentRequest) return; // A newer photo was chosen.
  if ("error" in response) {
    console.error(response.error);
    showDetectionError();
    return;
  }
  cards = response.cards;
  sets = findSets(cards.map((c) => c.card));
  currentSet = 0;
  showResult();
});

worker.addEventListener("error", showDetectionError);

element("previous-set").addEventListener("click", () => step(-1));
element("next-set").addEventListener("click", () => step(1));

/** Draws the photo scaled down and returns its pixels. */
async function drawPhoto(file: File, id: number): Promise<ImageData> {
  const url = URL.createObjectURL(file);
  try {
    const source = new Image();
    source.src = url;
    await source.decode();
    const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(source.naturalWidth, source.naturalHeight));
    const width = Math.round(source.naturalWidth * scale);
    const height = Math.round(source.naturalHeight * scale);
    const canvas = id === currentRequest ? photo : document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function showDetectionError() {
  status.textContent = "Die Erkennung ist fehlgeschlagen. Bitte lade die Seite neu.";
}

function step(direction: 1 | -1) {
  currentSet = (currentSet + direction + sets.length) % sets.length;
  showResult();
}

function showResult() {
  const found =
    cards.length === EXPECTED_CARDS
      ? `${EXPECTED_CARDS} Karten erkannt.`
      : `Nur ${cards.length} von ${EXPECTED_CARDS} Karten erkannt. Mach am besten ein neues Foto.`;
  const count = sets.length === 0 ? "Kein Set gefunden." : sets.length === 1 ? "1 Set gefunden." : `${sets.length} Sets gefunden.`;
  status.textContent = `${found} ${count}`;

  navigation.hidden = sets.length === 0;
  setPosition.textContent = `Set ${currentSet + 1} von ${sets.length}`;

  const highlighted: readonly number[] = sets[currentSet] ?? [];
  overlay.setAttribute("viewBox", `0 0 ${photo.width} ${photo.height}`);
  overlay.replaceChildren(
    ...cards.map(({ corners }, i) => {
      const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
      polygon.setAttribute("points", corners.map((p) => `${p.x},${p.y}`).join(" "));
      polygon.classList.toggle("in-set", highlighted.includes(i));
      return polygon;
    }),
  );
}
