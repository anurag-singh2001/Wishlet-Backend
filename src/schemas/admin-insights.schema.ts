import { z } from "zod";
import { dayCount } from "../utils/india-date.js";

export const MAX_RANGE_DAYS = 400;

// z.iso.date refuses impossible dates such as 2026-02-30.
const IndiaDate = z.iso
  .date("Expected a real date as YYYY-MM-DD")
  .refine((d) => d >= "2000-01-01" && d <= "2999-12-31", "Date is out of range");

export const RangeQuerySchema = z
  .object({ from: IndiaDate, to: IndiaDate })
  .refine((r) => r.from <= r.to, { path: ["from"], message: "`from` must not be after `to`" })
  .refine((r) => r.from > r.to || dayCount(r.from, r.to) <= MAX_RANGE_DAYS, {
    path: ["to"],
    message: `At most ${MAX_RANGE_DAYS} days`,
  });
