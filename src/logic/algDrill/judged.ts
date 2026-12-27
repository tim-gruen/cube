/**
 * A time next to the mark it is held against: in tenths, as one says it. Where
 * that would read as the other verdict ("0.9 s, up to 0.9 s counts", and not
 * passed), in hundredths, and on the side of the mark it is on.
 */
export function judgedTime(ms: number, mark: number): string {
  const tenths = Math.round(ms / 100) * 100;
  if (tenths > mark === ms > mark) return `${(tenths / 1000).toFixed(1)} s`;
  return `${((ms > mark ? Math.ceil(ms / 10) : Math.floor(ms / 10)) / 100).toFixed(2)} s`;
}
