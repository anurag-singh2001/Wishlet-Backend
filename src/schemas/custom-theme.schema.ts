import { z } from "zod";

/** Look chosen by the user for a "Make your own" wish (`content.theme`). */
export const CustomThemeSchema = z.object({
  occasionName: z.string().trim().min(1).max(30),
  title: z.string().trim().min(1).max(40),
  palette: z.enum(["sunset", "rose", "midnight", "forest", "sky", "lavender", "gold", "stone"]),
  effect: z.enum(["confetti", "petals", "hearts", "sparkles", "snow", "none"]),
  font: z.enum(["classic", "handwritten", "modern", "fancy"]),
  opening: z.enum(["envelope", "tap", "direct"]),
  sticker: z.enum(["flower", "heart", "balloon", "star", "rings", "trophy"]),
});

export type CustomTheme = z.infer<typeof CustomThemeSchema>;
