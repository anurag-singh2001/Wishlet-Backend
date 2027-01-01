import { z } from "zod";
import { CUSTOM_OCCASION_ID, CUSTOM_TEMPLATE_ID, OCCASIONS, TEMPLATES } from "../config/catalog.js";
import {
  DEVICES,
  KEEP_CHOICES,
  LANDINGS,
  LOOK_NAMES,
  MAX_EVENTS_PER_CALL,
  PROBLEM_KINDS,
  SHARE_METHODS,
} from "../config/insights.js";

const Uuid = z.uuid().transform((id) => id.toLowerCase());

/** A string that fits `pattern` after `fold`, otherwise "". A bad value never rejects the call. */
const cleaned = (pattern: RegExp, fold: (value: string) => string) =>
  z
    .unknown()
    .optional()
    .transform((value) => {
      const folded = typeof value === "string" ? fold(value) : "";
      return pattern.test(folded) ? folded : "";
    });

const label = cleaned(/^[a-z0-9._-]{1,60}$/, (v) => v.toLowerCase());

const VisitSchema = z.object({
  id: Uuid,
  visitorId: Uuid,
  source: label,
  medium: label,
  campaign: label,
  via: label,
  landing: z.enum(LANDINGS).catch("other"),
  country: cleaned(/^[A-Z]{2}$/, (v) => v.toUpperCase()),
  region: cleaned(/^[A-Z0-9]{1,3}$/, (v) => v.toUpperCase()),
  device: z.enum(DEVICES).catch("other"),
  isApp: z.boolean().catch(false),
  /** Only used to work out wishKey; never stored. */
  slug: z.string().min(1).max(200).nullable().catch(null),
});

const design = {
  occasion: z.enum(OCCASIONS.map((o) => o.id)).optional(),
  templateId: z.enum(TEMPLATES.map((t) => t.id)).optional(),
};

/** A custom wish is stored as `custom`, whatever was sent as its occasion. */
function forceCustom(props: unknown): unknown {
  const record = (props ?? {}) as Record<string, unknown>;
  return record["templateId"] === CUSTOM_TEMPLATE_ID
    ? { ...record, occasion: CUSTOM_OCCASION_ID }
    : record;
}

// z.object drops unknown props.
function siteEvent<N extends string, S extends z.ZodRawShape>(name: N, shape: S) {
  return z.object({
    id: Uuid,
    name: z.literal(name),
    at: z.iso.datetime({ offset: true }),
    props: z.preprocess(forceCustom, z.object(shape)),
  });
}

const SiteEventSchema = z.discriminatedUnion("name", [
  siteEvent("maker_wanted", {}),
  siteEvent("maker_opened", {}),
  siteEvent("design_chosen", design),
  siteEvent("words_started", design),
  siteEvent("details_back", design),
  siteEvent("words_done", {
    ...design,
    suggested: z.boolean().optional(),
    keep: z.enum(KEEP_CHOICES).optional(),
    changed: z.array(z.enum(LOOK_NAMES)).max(LOOK_NAMES.length).optional(),
  }),
  siteEvent("wish_shared", { method: z.enum(SHARE_METHODS) }),
  siteEvent("problem", { kind: z.enum(PROBLEM_KINDS) }),
]);

export const EventBatchSchema = z.object({
  visit: VisitSchema,
  events: z.array(SiteEventSchema).max(MAX_EVENTS_PER_CALL),
});

export type EventBatch = z.infer<typeof EventBatchSchema>;

const VisitIdBody = z.object({ visitId: Uuid });

/** The optional `visitId` of create, view and react. Anything invalid is ignored. */
export function readVisitId(body: unknown): string | undefined {
  return VisitIdBody.safeParse(body).data?.visitId;
}
