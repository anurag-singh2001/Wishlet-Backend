import { z } from "zod";

const SHAPE = "keepFor must be { days: 1 | 7 | 30 } or { until: <ISO date-time> }, not both.";
const DAYS = "keepFor.days must be the number 1, 7 or 30.";
const UNTIL = "keepFor.until must be an ISO date-time with a time zone.";

/** How long a wish stays. The range of `until` depends on the clock: see utils/keep-for.ts. */
export const KeepForSchema = z
  .strictObject(
    {
      days: z.literal([1, 7, 30], { error: DAYS }).optional(),
      until: z.iso.datetime({ offset: true, error: UNTIL }).optional(),
    },
    { error: SHAPE },
  )
  .refine((v) => (v.days === undefined) !== (v.until === undefined), { error: SHAPE })
  .transform((v) =>
    v.days !== undefined ? { days: v.days } : { until: new Date(v.until as string) },
  );

export type KeepFor = z.infer<typeof KeepForSchema>;
