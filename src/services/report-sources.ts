import { DEVICES } from "../config/insights.js";
import {
  reportVisitsRepository,
  type CampaignRow,
  type SourceRow,
} from "../repositories/report-visits.repository.js";
import { periodOf, type DateRange } from "../utils/india-date.js";
import { ratio } from "../utils/share.js";
import { reportHeader, type ReportHeader } from "./report-context.js";

type WithShare<T> = T & { madeShare: number | null };

export interface SourcesReport extends ReportHeader {
  sources: WithShare<SourceRow>[];
  campaigns: WithShare<CampaignRow>[];
  places: {
    states: { region: string; visitors: number }[];
    unknownState: number;
    outsideIndia: number;
    unknown: number;
  };
  devices: Record<(typeof DEVICES)[number], number>;
}

const withShare = <T extends SourceRow>(row: T): WithShare<T> => ({
  ...row,
  madeShare: ratio(row.made, row.visitors),
});

export async function sourcesReport(range: DateRange): Promise<SourcesReport> {
  const { header } = await reportHeader(range);
  const period = periodOf(range);
  const [sources, campaigns, places, devices] = await Promise.all([
    reportVisitsRepository.sources(period),
    reportVisitsRepository.campaigns(period),
    reportVisitsRepository.places(period),
    reportVisitsRepository.devices(period),
  ]);
  const place = (bucket: string): number => places.find((p) => p.bucket === bucket)?.visitors ?? 0;

  return {
    ...header,
    sources: sources.map(withShare),
    campaigns: campaigns.map(withShare),
    places: {
      states: places
        .filter((p) => p.bucket.startsWith("IN:") && p.bucket !== "IN:")
        .map((p) => ({ region: p.bucket.slice(3), visitors: p.visitors })),
      unknownState: place("IN:"),
      outsideIndia: place("outside"),
      unknown: place("unknown"),
    },
    devices: Object.fromEntries(
      DEVICES.map((id) => [id, devices.find((d) => d.device === id)?.visitors ?? 0]),
    ) as SourcesReport["devices"],
  };
}
