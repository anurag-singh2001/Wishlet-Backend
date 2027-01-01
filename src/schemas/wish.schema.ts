import { z } from "zod";
import { CUSTOM_OCCASION_ID, CUSTOM_TEMPLATE_ID } from "../config/catalog.js";
import { CustomThemeSchema } from "./custom-theme.schema.js";
import { KeepForSchema } from "./keep-for.schema.js";

export const CreateWishSchema = z
  .object({
    templateId: z.string().min(1, "templateId is required"),
    occasion: z.string().min(1, "occasion is required"),
    content: z.record(z.string(), z.any()),
    keepFor: KeepForSchema.optional(),
  })
  .transform((wish, ctx) => {
    const isCustom = wish.templateId === CUSTOM_TEMPLATE_ID;
    if (isCustom !== (wish.occasion === CUSTOM_OCCASION_ID)) {
      ctx.addIssue({
        code: "custom",
        path: [isCustom ? "occasion" : "templateId"],
        message: `${CUSTOM_TEMPLATE_ID} and the ${CUSTOM_OCCASION_ID} occasion go together.`,
      });
      return z.NEVER;
    }
    // Only custom wishes carry a theme.
    const { theme, ...content } = wish.content;
    // Top-level only: never stored, so recipients never see it.
    delete content["keepFor"];
    if (!isCustom) return { ...wish, content };
    const parsed = CustomThemeSchema.safeParse(theme);
    if (!parsed.success) {
      for (const { path, message } of parsed.error.issues) {
        ctx.addIssue({ code: "custom", path: ["content", "theme", ...path], message });
      }
      return z.NEVER;
    }
    return { ...wish, content: { ...content, theme: parsed.data } };
  });

export type CreateWishInput = z.infer<typeof CreateWishSchema>;

export const GetWishParamsSchema = z.object({
  slug: z.string().min(1, "slug is required"),
});

export const DeleteWishHeadersSchema = z.object({
  "x-delete-token": z.string().min(1, "X-Delete-Token header is required"),
});

export const UploadSignatureBodySchema = z.object({
  kind: z.enum(["image", "audio"]).default("image"),
});

export const REACTION_IDS = ["heart", "moved", "party", "laugh"] as const;
export type ReactionId = (typeof REACTION_IDS)[number];

export const ReactBodySchema = z.object({
  reaction: z.enum(REACTION_IDS).nullable(),
  voterId: z.string().uuid(),
});

export const SettingsBodySchema = z
  .object({
    reactionsEnabled: z.boolean().optional(),
    keepFor: KeepForSchema.optional(),
  })
  .refine((v) => v.reactionsEnabled !== undefined || v.keepFor !== undefined, {
    error: "Send reactionsEnabled, keepFor or both.",
  });

export type SettingsInput = z.infer<typeof SettingsBodySchema>;
