import { createCardSummary, createSymbol, SYMBOL_COLORS } from "./card-symbol";
import type { Point } from "./detect";
import { COLORS, NUMBERS, SHADINGS, SHAPES, type Card } from "./set";

const FEATURES = [
  { name: "number", label: "Anzahl", values: NUMBERS, labels: ["1", "2", "3"] },
  { name: "shape", label: "Form", values: SHAPES, labels: ["Raute", "Oval", "Welle"] },
  { name: "color", label: "Farbe", values: COLORS, labels: ["Rot", "Grün", "Lila"] },
  { name: "shading", label: "Füllung", values: SHADINGS, labels: ["Voll", "Gestreift", "Leer"] },
] as const;

const dialog = document.querySelector<HTMLDialogElement>("#card-editor")!;
const form = dialog.querySelector("form")!;
const preview = dialog.querySelector("canvas")!;
const detected = dialog.querySelector<HTMLDivElement>("#detected-card")!;
const features = dialog.querySelector<HTMLDivElement>("#card-features")!;

features.append(
  ...FEATURES.map(({ name, label, values, labels }) => {
    const group = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = label;
    group.append(
      legend,
      ...values.map((value, i) => {
        const option = document.createElement("label");
        const radio = document.createElement("input");
        radio.type = "radio";
        radio.name = name;
        radio.value = String(value);
        const icon = createIcon(value);
        option.append(radio, ...(icon ? [icon] : []), labels[i]!);
        return option;
      }),
    );
    return group;
  }),
);

/** The picture next to an option. Numbers speak for themselves. */
function createIcon(value: Card[keyof Card]): Element | undefined {
  switch (value) {
    case "diamond":
    case "oval":
    case "squiggle":
      return createSymbol(value, "open");
    case "solid":
    case "striped":
    case "open":
      return createSymbol("oval", value);
    case "red":
    case "green":
    case "purple": {
      const dot = document.createElement("span");
      dot.className = "color-dot";
      dot.style.background = SYMBOL_COLORS[value];
      return dot;
    }
  }
}

export function describeCard(card: Card): string {
  return FEATURES.map(({ name, values, labels }) => {
    const index = (values as readonly unknown[]).indexOf(card[name]);
    return labels[index]!;
  }).join(", ");
}

/** Resolves to the corrected card, "remove", or undefined if the user cancels. */
export function editCard(card: Card, photo: HTMLCanvasElement, corners: Point[]): Promise<Card | "remove" | undefined> {
  drawPreview(photo, corners);
  detected.replaceChildren(...createCardSummary(card));
  detected.setAttribute("aria-label", describeCard(card));
  for (const { name } of FEATURES) {
    (form.elements.namedItem(name) as RadioNodeList).value = String(card[name]);
  }

  dialog.returnValue = ""; // Closing with Escape would keep the previous value.
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener(
      "close",
      () => {
        if (dialog.returnValue === "remove") resolve("remove");
        else if (dialog.returnValue === "save") resolve(readForm());
        else resolve(undefined);
      },
      { once: true },
    );
  });
}

function readForm(): Card {
  const data = new FormData(form);
  const chosen = <T>(name: string, values: readonly T[]) => values.find((v) => String(v) === data.get(name))!;
  return {
    number: chosen("number", NUMBERS),
    shape: chosen("shape", SHAPES),
    color: chosen("color", COLORS),
    shading: chosen("shading", SHADINGS),
  };
}

function drawPreview(photo: HTMLCanvasElement, corners: Point[]) {
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  preview.width = Math.max(...xs) - x;
  preview.height = Math.max(...ys) - y;
  preview.getContext("2d")!.drawImage(photo, -x, -y);
}
