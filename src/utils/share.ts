export interface Share {
  count: number;
  total: number;
  /** 0 to 1, or null when there is nothing to divide by. */
  share: number | null;
}

export const ratio = (count: number, total: number): number | null =>
  total === 0 ? null : count / total;

export const shareOf = (count: number, total: number): Share => ({
  count,
  total,
  share: ratio(count, total),
});
