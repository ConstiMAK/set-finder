import "./style.css";
import { describeCard, editCard } from "./card-editor";
import { createCardSummary } from "./card-symbol";
import { EXPECTED_CARDS, MAX_PHOTO_SIDE, type DetectedCard, type Point } from "./detect";
import type { DetectRequest, DetectResponse } from "./detect.worker";
import { findSets, type SetIndices } from "./set";

const element = <T extends Element>(id: string) => document.querySelector<T>(`#${id}`)!;

const input = element<HTMLInputElement>("photo-input");
const status = element<HTMLParagraphElement>("status");
const result = element<HTMLDivElement>("result");
const photo = element<HTMLCanvasElement>("photo");
const overlay = element<SVGSVGElement>("overlay");
const badges = element<HTMLDivElement>("badges");
const editHint = element<HTMLParagraphElement>("edit-hint");
const showSets = element<HTMLButtonElement>("show-sets");
const navigation = element<HTMLDivElement>("set-navigation");
const setPosition = element<HTMLSpanElement>("set-position");

const worker = new Worker(new URL("./detect.worker.ts", import.meta.url), { type: "module" });

let currentRequest = 0;
let cards: DetectedCard[] = [];
let sets: SetIndices[] = [];
let currentSet = 0;
let setsRevealed = false; // Hidden at first so that the user can keep searching.

input.addEventListener("change", async () => {
  const file = input.files?.[0];
  if (!file) return;
  input.value = ""; // Allow choosing the same file again.

  const id = ++currentRequest;
  setsRevealed = false;
  showSets.hidden = true;
  navigation.hidden = true;
  result.hidden = true;
  editHint.hidden = true;
  overlay.replaceChildren();
  badges.replaceChildren();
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
  setCards(response.cards);
});

worker.addEventListener("error", showDetectionError);

showSets.addEventListener("click", () => {
  setsRevealed = true;
  showResult();
  element<HTMLButtonElement>("next-set").focus(); // The clicked button is gone now.
});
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

function setCards(newCards: DetectedCard[]) {
  cards = newCards;
  sets = findSets(cards.map((c) => c.card));
  currentSet = 0;
  showResult();
}

async function correctCard(target: DetectedCard) {
  const answer = await editCard(target.card, photo, target.corners);
  if (answer === "remove") {
    setCards(cards.filter((c) => c !== target));
  } else if (answer) {
    setCards(cards.map((c) => (c === target ? { ...c, card: answer } : c)));
  }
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

  showSets.hidden = setsRevealed || sets.length === 0;
  showSets.textContent = sets.length === 1 ? "Set anzeigen" : "Sets anzeigen";
  navigation.hidden = !setsRevealed || sets.length === 0;
  editHint.hidden = cards.length === 0;
  setPosition.textContent = `Set ${currentSet + 1} von ${sets.length}`;

  const highlighted: readonly number[] = setsRevealed ? (sets[currentSet] ?? []) : [];
  overlay.setAttribute("viewBox", `0 0 ${photo.width} ${photo.height}`);
  overlay.replaceChildren(
    ...cards.map((detected, i) => {
      const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
      polygon.setAttribute("points", detected.corners.map((p) => `${p.x},${p.y}`).join(" "));
      polygon.classList.toggle("in-set", highlighted.includes(i));
      polygon.setAttribute("role", "button");
      polygon.setAttribute("tabindex", "0");
      polygon.setAttribute("aria-label", `Karte ${i + 1} korrigieren: ${describeCard(detected.card)}`);
      polygon.addEventListener("click", () => correctCard(detected));
      polygon.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        correctCard(detected);
      });
      return polygon;
    }),
  );
  badges.replaceChildren(...cards.map(createBadge));
}

/** Shows what was detected, so that mistakes stand out next to the real card. */
function createBadge(detected: DetectedCard): HTMLElement {
  const badge = document.createElement("div");
  badge.className = "badge";
  const { x, y } = bottomCenter(detected.corners);
  badge.style.setProperty("--x", `${(x / photo.width) * 100}%`);
  badge.style.setProperty("--y", `${(y / photo.height) * 100}%`);
  badge.append(...createCardSummary(detected.card));
  // A badge can reach into the card below, so it must open its own card.
  badge.addEventListener("click", () => correctCard(detected));
  return badge;
}

/** The point on the lower edge of the card right below its center. */
function bottomCenter(corners: Point[]): Point {
  const x = corners.reduce((sum, p) => sum + p.x, 0) / corners.length;
  const crossings = corners.flatMap((a, i) => {
    const b = corners[(i + 1) % corners.length]!;
    if (a.x < x === b.x < x) return [];
    return [a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y)];
  });
  return { x, y: Math.max(...crossings) };
}
