import { describe, expect, it } from "vitest";
import { COLORS, NUMBERS, SHADINGS, SHAPES, findSets, isSet, type Card } from "./set";

const card = (
  number: Card["number"],
  shape: Card["shape"],
  color: Card["color"],
  shading: Card["shading"],
): Card => ({ number, shape, color, shading });

const deck: Card[] = NUMBERS.flatMap((n) =>
  SHAPES.flatMap((s) => COLORS.flatMap((c) => SHADINGS.map((f) => card(n, s, c, f)))),
);

describe("isSet", () => {
  it("accepts cards that differ in one feature only", () => {
    expect(
      isSet(card(1, "oval", "red", "solid"), card(2, "oval", "red", "solid"), card(3, "oval", "red", "solid")),
    ).toBe(true);
  });

  it("accepts cards that differ in every feature", () => {
    expect(
      isSet(
        card(1, "oval", "red", "solid"),
        card(2, "diamond", "green", "striped"),
        card(3, "squiggle", "purple", "open"),
      ),
    ).toBe(true);
  });

  it.each([
    ["number", card(2, "oval", "red", "solid")],
    ["shape", card(3, "diamond", "red", "solid")],
    ["color", card(3, "oval", "green", "solid")],
    ["shading", card(3, "oval", "red", "open")],
  ])("rejects cards where exactly two share the same %s", (_feature, third) => {
    expect(isSet(card(1, "oval", "red", "solid"), card(2, "oval", "red", "solid"), third)).toBe(false);
  });

  it("rejects three identical cards", () => {
    const same = card(1, "oval", "red", "solid");
    expect(isSet(same, same, same)).toBe(false);
  });
});

describe("findSets", () => {
  it("finds all 1080 Sets in the full deck", () => {
    expect(deck).toHaveLength(81);
    expect(findSets(deck)).toHaveLength(1080);
  });

  it("returns the positions of the cards, including cards shared by several Sets", () => {
    const cards = [
      card(1, "oval", "red", "solid"),
      card(2, "oval", "red", "solid"),
      card(3, "oval", "red", "solid"),
      card(1, "oval", "green", "solid"),
      card(1, "oval", "purple", "solid"),
    ];
    expect(findSets(cards)).toEqual([
      [0, 1, 2],
      [0, 3, 4],
    ]);
  });

  it("finds nothing in 12 cards without a Set", () => {
    // Only two values per feature are used, so no three different cards can form a Set.
    const cards = deck
      .filter((c) => c.number !== 3 && c.shape !== "squiggle" && c.color !== "purple" && c.shading !== "open")
      .slice(0, 12);
    expect(cards).toHaveLength(12);
    expect(findSets(cards)).toEqual([]);
  });

  it("handles fewer than three cards", () => {
    expect(findSets([])).toEqual([]);
    expect(findSets(deck.slice(0, 2))).toEqual([]);
  });
});
