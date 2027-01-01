import { test, describe } from "node:test";
import assert from "node:assert";
import { CreateWishSchema } from "../schemas/wish.schema.js";
import { slugPrefix } from "../utils/slug.js";

const theme = {
  occasionName: "Farewell",
  title: "We will miss you",
  palette: "sunset",
  effect: "petals",
  font: "handwritten",
  opening: "envelope",
  sticker: "flower",
};
const custom = (t: unknown): unknown => ({
  templateId: "custom-canvas",
  occasion: "custom",
  content: { recipientName: "Asha", theme: t },
});
const ok = (input: unknown): boolean => CreateWishSchema.safeParse(input).success;

describe("custom wish schema", () => {
  test("accepts every allowed value", () => {
    const allowed = {
      palette: ["sunset", "rose", "midnight", "forest", "sky", "lavender", "gold", "stone"],
      effect: ["confetti", "petals", "hearts", "sparkles", "snow", "none"],
      font: ["classic", "handwritten", "modern", "fancy"],
      opening: ["envelope", "tap", "direct"],
      sticker: ["flower", "heart", "balloon", "star", "rings", "trophy"],
    };
    for (const [key, values] of Object.entries(allowed)) {
      for (const value of values) assert.ok(ok(custom({ ...theme, [key]: value })), value);
    }
  });

  test("trims text, keeps the limits and strips unknown keys", () => {
    const r = CreateWishSchema.parse(
      custom({ ...theme, occasionName: `  ${"a".repeat(30)}  `, title: "b".repeat(40), x: 1 }),
    );
    assert.deepStrictEqual(r.content, {
      recipientName: "Asha",
      theme: { ...theme, occasionName: "a".repeat(30), title: "b".repeat(40) },
    });
  });

  test("rejects each bad, missing or too-long value", () => {
    for (const key of Object.keys(theme)) {
      const missing = Object.fromEntries(Object.entries(theme).filter(([k]) => k !== key));
      assert.ok(!ok(custom(missing)), `missing ${key}`);
      assert.ok(!ok(custom({ ...theme, [key]: 5 })), `number ${key}`);
      assert.ok(!ok(custom({ ...theme, [key]: "   " })), `blank ${key}`);
    }
    assert.ok(!ok(custom({ ...theme, occasionName: "a".repeat(31) })));
    assert.ok(!ok(custom({ ...theme, title: "a".repeat(41) })));
    assert.ok(!ok(custom({ ...theme, palette: "neon" })));
    for (const bad of [undefined, null, "sunset", []]) assert.ok(!ok(custom(bad)));
  });

  test("custom template and occasion are only valid together", () => {
    const content = { theme };
    assert.ok(!ok({ templateId: "custom-canvas", occasion: "birthday", content }));
    assert.ok(!ok({ templateId: "birthday-minimal", occasion: "custom", content }));
  });
});

describe("existing wishes", () => {
  const pairs = [
    ["birthday-minimal", "birthday"],
    ["birthday-neon", "birthday"],
    ["anniversary-elegant", "anniversary"],
    ["anniversary-cinematic", "anniversary"],
    ["thank-you-simple", "thank-you"],
    ["thank-you-botanical", "thank-you"],
    ["congratulations-celebration", "congratulations"],
    ["congratulations-gold", "congratulations"],
    ["sorry-sincere", "sorry"],
    ["sorry-rain-to-sun", "sorry"],
    ["diwali-diyas", "diwali"],
    ["christmas-snowglobe", "christmas"],
    ["newyear-midnight", "newyear"],
  ];
  const content = { recipientName: "Asha", message: "  hi  ", photos: ["x"], nested: { a: 1 } };

  test("parse with content untouched", () => {
    for (const [templateId, occasion] of pairs) {
      const r = CreateWishSchema.parse({ templateId, occasion, content });
      assert.deepStrictEqual(r, { templateId, occasion, content });
    }
  });

  test("theme is removed from other wishes", () => {
    const r = CreateWishSchema.parse({
      templateId: "birthday-minimal",
      occasion: "birthday",
      content: { ...content, theme },
    });
    assert.deepStrictEqual(r.content, content);
  });
});

describe("slug prefix", () => {
  const custom_ = (occasionName: unknown): string =>
    slugPrefix("custom", { theme: { occasionName } });

  test("uses the occasion name for custom wishes", () => {
    assert.strictEqual(custom_("Farewell"), "farewell");
    assert.strictEqual(custom_("Baby shower!"), "babyshower");
    assert.strictEqual(custom_("Café Fête"), "cafefete");
    assert.strictEqual(custom_("a".repeat(30)), "a".repeat(20));
    assert.strictEqual(custom_("Holi 2027"), "holi2027");
  });

  test("falls back to custom without Latin letters", () => {
    for (const name of ["विदाई समारोह", "होली 2027", "2027", "🎉", "", undefined, 7]) {
      assert.strictEqual(custom_(name), "custom", String(name));
    }
    assert.strictEqual(slugPrefix("custom", {}), "custom");
  });

  test("leaves other occasions unchanged", () => {
    const content = { theme: { occasionName: "Farewell" } };
    assert.strictEqual(slugPrefix("thank-you", content), "thankyou");
    assert.strictEqual(slugPrefix("birthday?!@", content), "birthday");
    assert.strictEqual(slugPrefix("???", content), "wish");
  });
});
