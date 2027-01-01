import { test, describe } from "node:test";
import assert from "node:assert";
import { CustomThemeSchema } from "../schemas/custom-theme.schema.js";
import { old, full } from "./custom-theme.fixtures.js";

const parse = (t: object) => CustomThemeSchema.safeParse(t);
const badPaths = (t: object): string[] => parse(t).error?.issues.map((i) => i.path.join(".")) ?? [];

describe("custom theme optional fields", () => {
  test("an old theme comes back unchanged, with no defaults", () => {
    assert.deepStrictEqual(CustomThemeSchema.parse(old), old);
  });

  test("accepts every allowed value", () => {
    const allowed: Record<string, unknown[]> = {
      palette: ["own"],
      hue: [0, 200, 359],
      strength: [1, 2, 3, 4, 5],
      dark: [true, false],
      font: ["bold", "friendly"],
      titleSize: [1, 2, 3, 4, 5],
      align: ["center", "left"],
      closing: ["with-love", "best-wishes", "good-luck", "yours-truly", "none", "own"],
      closingText: ["a", "a".repeat(24)],
      pattern: ["plain", "dots", "stripes", "floral", "stars", "rangoli"],
      photoShape: ["square", "circle", "polaroid", "arch"],
      sticker: ["cake", "gift", "cap", "bottle", "house", "diya", "plane", "paw"],
      stickerSize: [1, 2, 3, 4, 5],
      stickerPlace: ["one", "three", "corners"],
      amount: [1, 2, 3, 4, 5],
    };
    for (const [key, values] of Object.entries(allowed)) {
      for (const value of values) {
        assert.ok(parse({ ...full, [key]: value }).success, `${key} ${String(value)}`);
      }
    }
  });

  test("rejects each bad value at its own path", () => {
    const numbers = [0, 6, 1.5, "3", null];
    const names = ["nope", "", 1, null];
    const bad: Record<string, unknown[]> = {
      palette: ["neon"],
      hue: [-1, 360, 1.5, "200", null],
      strength: numbers,
      dark: ["true", 1, null],
      font: ["comic"],
      titleSize: numbers,
      align: ["right", ...names],
      closing: names,
      closingText: ["", "   ", "a".repeat(25), 5, null],
      pattern: names,
      photoShape: names,
      sticker: ["dog"],
      stickerSize: numbers,
      stickerPlace: names,
      amount: numbers,
    };
    for (const [key, values] of Object.entries(bad)) {
      for (const value of values) {
        assert.deepStrictEqual(badPaths({ ...full, [key]: value }), [key], `${key} ${value}`);
      }
    }
  });

  test("own palette needs a hue, own closing needs closingText", () => {
    assert.deepStrictEqual(badPaths({ ...old, palette: "own" }), ["hue"]);
    assert.deepStrictEqual(badPaths({ ...old, closing: "own" }), ["closingText"]);
    assert.deepStrictEqual(badPaths({ ...old, palette: "own", closing: "own" }), [
      "hue",
      "closingText",
    ]);
  });

  test("closingText is removed unless closing is own, however bad it is", () => {
    for (const closing of [undefined, "none", "with-love"]) {
      const expected = closing ? { ...old, closing } : old;
      for (const closingText of ["Bye", "", "   ", "a".repeat(99), 5, null]) {
        assert.deepStrictEqual(CustomThemeSchema.parse({ ...expected, closingText }), expected);
      }
    }
  });

  test("trims, strips unknown fields and parses twice to the same object", () => {
    const once = CustomThemeSchema.parse({ ...full, closingText: "  Bye  ", extra: 1 });
    assert.deepStrictEqual(once, { ...full, closingText: "Bye" });
    assert.deepStrictEqual(CustomThemeSchema.parse(once), once);
  });
});
