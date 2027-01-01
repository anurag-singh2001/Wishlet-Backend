import crypto from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../utils/prisma.js";
import { wishKeyFor } from "../../utils/insights-keys.js";

/** An instant from an India date in December 2026 and an India time. */
export const at = (day: string, time: string): Date => new Date(`2026-12-${day}T${time}:00+05:30`);

/** Wish k3 is also a real Wish row, so its key is made the way the server makes it. */
export const K3_SLUG = "newyear-k3";

type Step = [name: string, time: Date, extra?: Partial<Prisma.EventCreateManyInput>];

async function visit(
  visitorId: string,
  startedAt: Date,
  fields: Partial<Prisma.VisitCreateInput>,
  steps: Step[],
): Promise<string> {
  const id = crypto.randomUUID();
  await prisma.visit.create({
    data: {
      id,
      visitorId,
      startedAt,
      source: "direct",
      medium: "",
      campaign: "",
      landing: "home",
      via: "",
      country: "IN",
      region: "MH",
      device: "desktop",
      isApp: false,
      ...fields,
    },
  });
  await prisma.event.createMany({
    data: steps.map(([name, time, extra]) => ({
      visitId: id,
      name,
      at: time,
      props: {},
      ...extra,
    })),
  });
  return id;
}

const design = (templateId: string, occasion: string) => ({ templateId, occasion });
const BIRTHDAY = design("birthday-minimal", "birthday");
const NEWYEAR = design("newyear-midnight", "newyear");

const made = (key: string, of: typeof BIRTHDAY, props: Record<string, unknown> = {}) => ({
  ...of,
  wishKey: key,
  props: { hasPhoto: false, hasVoice: false, audience: "one", ...props } as Prisma.InputJsonValue,
});

/** The small set of visits the expected numbers in report.db.test.ts are worked out from. */
export async function seedWorkedExample(): Promise<void> {
  const one = crypto.randomUUID();
  const two = crypto.randomUUID();
  const three = crypto.randomUUID();
  const four = crypto.randomUUID();
  const five = crypto.randomUUID();
  const six = crypto.randomUUID();
  const reel = { source: "instagram", campaign: "reel", device: "android" };

  // P: began before midnight on the 9th, made wish k4 after it.
  await visit(six, at("09", "23:50"), { source: "google" }, [
    ["maker_wanted", at("09", "23:50")],
    ["maker_opened", at("09", "23:51")],
    ["design_chosen", at("10", "00:01"), BIRTHDAY],
    ["words_done", at("10", "00:04"), BIRTHDAY],
    ["wish_created", at("10", "00:05"), made("k4", BIRTHDAY)],
  ]);
  // A: the whole way through, wish k1.
  await visit(one, at("10", "10:00"), reel, [
    ["maker_wanted", at("10", "10:00")],
    ["maker_opened", at("10", "10:01")],
    ["design_chosen", at("10", "10:02"), BIRTHDAY],
    ["words_started", at("10", "10:03")],
    ["words_done", at("10", "10:04"), { ...BIRTHDAY, props: { suggested: true } }],
    ["wish_created", at("10", "10:05"), made("k1", BIRTHDAY, { hasPhoto: true })],
    ["wish_shared", at("10", "10:06")],
  ]);
  // B: opens and reacts to k1, then makes and shares k2 and looks at it.
  const b = { source: "wish", country: "US", region: "CA", device: "iphone" };
  await visit(two, at("10", "12:00"), b, [
    ["wish_opened", at("10", "12:00"), { wishKey: "k1" }],
    ["wish_reacted", at("10", "12:01"), { wishKey: "k1" }],
    ["maker_wanted", at("10", "12:02")],
    ["maker_opened", at("10", "12:03")],
    ["design_chosen", at("10", "12:04"), NEWYEAR],
    ["words_done", at("10", "12:09"), NEWYEAR],
    ["wish_created", at("10", "12:10"), made("k2", NEWYEAR, { hasVoice: true, audience: "group" })],
    ["wish_shared", at("10", "12:10")],
    ["wish_opened", at("10", "12:11"), { wishKey: "k2" }],
  ]);
  // B again, later: the maker of k2 looking at it in a new visit does not count.
  await visit(two, at("10", "18:00"), b, [
    ["wish_opened", at("10", "18:00"), { wishKey: "k2" }],
    ["wish_reacted", at("10", "18:01"), { wishKey: "k2" }],
  ]);
  // C: wish k3 at 1 AM in India, which is still the 10th in UTC.
  await visit(three, at("11", "01:00"), { region: "DL" }, [
    ["maker_wanted", at("11", "01:00")],
    ["maker_opened", at("11", "01:00")],
    ["design_chosen", at("11", "01:01"), NEWYEAR],
    ["words_done", at("11", "01:02"), NEWYEAR],
    ["wish_created", at("11", "01:02"), made(wishKeyFor(K3_SLUG), NEWYEAR)],
  ]);
  // D: a design without the maker on screen.
  await visit(four, at("10", "15:00"), { region: "", device: "android" }, [
    ["maker_wanted", at("10", "15:00")],
    ["design_chosen", at("10", "15:01"), BIRTHDAY],
    ["problem", at("10", "15:02"), { props: { kind: "opened_expired" } }],
    ["problem", at("10", "15:03"), { props: { kind: "opened_expired" } }],
  ]);
  // E: the visitor of A again, typed and pressed Back.
  await visit(one, at("11", "09:00"), reel, [
    ["maker_wanted", at("11", "09:00")],
    ["maker_opened", at("11", "09:00")],
    ["design_chosen", at("11", "09:01"), BIRTHDAY],
    ["words_started", at("11", "09:02")],
    ["details_back", at("11", "09:03")],
  ]);
  // F: a photo upload failed, and wish k5 was made without the words being reported done.
  await visit(five, at("11", "10:00"), {}, [
    ["maker_wanted", at("11", "10:00")],
    ["maker_opened", at("11", "10:00")],
    ["design_chosen", at("11", "10:01"), BIRTHDAY],
    ["problem", at("11", "10:02"), { props: { kind: "photo_upload" } }],
    ["wish_created", at("11", "10:03"), made("k5", BIRTHDAY)],
  ]);
  // Someone on a page too old to send a visit opens k3.
  await prisma.event.create({
    data: { name: "wish_opened", at: at("11", "11:00"), wishKey: wishKeyFor(K3_SLUG), props: {} },
  });
}
