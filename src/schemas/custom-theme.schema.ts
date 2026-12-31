import { z } from "zod";

/** A 1 to 5 step on one of the builder's sliders. */
const level = z.number().int().min(1).max(5);

const ClosingTextSchema = z.string().trim().min(1).max(24);

/**
 * Look chosen by the user for a "Make your own" wish (`content.theme`).
 * Fields added later are optional and get no default, so older wishes parse unchanged.
 */
export const CustomThemeSchema = z
  .object({
    occasionName: z.string().trim().min(1).max(30),
    title: z.string().trim().min(1).max(40),
    palette: z.enum([
      "sunset",
      "rose",
      "midnight",
      "forest",
      "sky",
      "lavender",
      "gold",
      "stone",
      "own",
    ]),
    hue: z.number().int().min(0).max(359).optional(),
    strength: level.optional(),
    dark: z.boolean().optional(),
    effect: z.enum(["confetti", "petals", "hearts", "sparkles", "snow", "none"]),
    amount: level.optional(),
    font: z.enum(["classic", "handwritten", "modern", "fancy", "bold", "friendly"]),
    titleSize: level.optional(),
    align: z.enum(["center", "left"]).optional(),
    closing: z
      .enum(["with-love", "best-wishes", "good-luck", "yours-truly", "none", "own"])
      .optional(),
    // Checked below: it only matters, and is only kept, when closing is "own".
    closingText: z.unknown().optional(),
    pattern: z.enum(["plain", "dots", "stripes", "floral", "stars", "rangoli"]).optional(),
    photoShape: z.enum(["square", "circle", "polaroid", "arch"]).optional(),
    opening: z.enum(["envelope", "tap", "direct"]),
    sticker: z.enum([
      "flower",
      "heart",
      "balloon",
      "star",
      "rings",
      "trophy",
      "cake",
      "gift",
      "cap",
      "bottle",
      "house",
      "diya",
      "plane",
      "paw",
    ]),
    stickerSize: level.optional(),
    stickerPlace: z.enum(["one", "three", "corners"]).optional(),
  })
  .transform(({ closingText, ...theme }, ctx) => {
    if (theme.palette === "own" && theme.hue === undefined) {
      ctx.addIssue({ code: "custom", path: ["hue"], message: "Pick a colour." });
    }
    if (theme.closing !== "own") return theme;
    const text = ClosingTextSchema.safeParse(closingText);
    if (!text.success) {
      for (const { message } of text.error.issues) {
        ctx.addIssue({ code: "custom", path: ["closingText"], message });
      }
      return z.NEVER;
    }
    return { ...theme, closingText: text.data };
  });

export type CustomTheme = z.infer<typeof CustomThemeSchema>;
