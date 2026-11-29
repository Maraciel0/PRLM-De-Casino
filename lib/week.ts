/** UTC week used by every ranking window: Sunday 00:00 to the next Sunday 00:00. */
export type WeekWindow = { start: Date; end: Date; startKey: string; endKey: string };

export function weekWindow(now = new Date()): WeekWindow {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const end = new Date(start.getTime() + 7 * 86_400_000);
  return {
    start,
    end,
    startKey: start.toISOString().slice(0, 10),
    endKey: end.toISOString().slice(0, 10),
  };
}
