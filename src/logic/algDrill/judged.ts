/**
 * A time next to the mark it is held against, in every drill: in tenths, as
 * one says it. Where that would read as the mark itself or as the other verdict
 * ("1.5 s, passed, less than 1.5 s counted"), in hundredths, and on the side of
 * the mark it is on.
 */
export function judgedTime(ms: number, mark: number): string {
  const tenths = Math.round(Number((ms / 1000).toFixed(1)) * 1000);
  if (ms === mark || (tenths !== mark && tenths > mark === ms > mark)) return ms === mark ? markTime(mark) : `${(tenths / 1000).toFixed(1)} s`;
  return `${((ms > mark ? Math.ceil(ms / 10 - 1e-9) : Math.floor(ms / 10 + 1e-9)) / 100).toFixed(2)} s`;
}

/** The mark itself: in tenths, and in hundredths where it has them. */
export function markTime(ms: number): string {
  const whole = Math.abs(ms / 100 - Math.round(ms / 100)) < 1e-6;
  return `${(ms / 1000).toFixed(whole ? 1 : 2)} s`;
}

/** How much over the mark, by the two numbers as they are shown. */
export const overTime = (ms: number, mark: number): string => {
  const shown = judgedTime(ms, mark);
  return `${(parseFloat(shown) - parseFloat(markTime(mark))).toFixed(Math.max(shown.split(".")[1].length, markTime(mark).split(".")[1].length) - 2)} s`;
};
