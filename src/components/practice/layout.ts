/**
 * Where things stand on an exercise page, the same on every one: in a session
 * one exercise follows the other, and the eyes find the count, the scramble
 * and the result where they were a moment ago.
 */

/** The page. */
export const PAGE = "mx-auto w-full max-w-[1280px] px-4 pt-4 sm:px-8";
/**
 * What matters now has to be in the window, on a MacBook too (1440 x 700 is
 * left of one with the dock and the bookmarks). So a page's first part is as
 * high as the window (`--room`, style.css) and is shared out from the text:
 * what is read keeps its size, one part with `REST` gets what is left, and the
 * cube in it is as big as fits (`CUBE_ROOM`, `cubeSide`). `SCREEN` for a page
 * with nothing under it, `SCREEN_AND_MORE` where more follows: its first line
 * shows at the window's bottom edge. On a very high window it ends earlier, so
 * that nothing drifts apart. `bun scripts/fits.ts` measures it.
 */
export const SCREEN = "flex flex-col min-h-[min(var(--room),52rem)]";
export const SCREEN_AND_MORE = "flex flex-col min-h-[min(calc(var(--room)-4.5rem),44rem)]";
/** Gets the height the others leave. */
export const REST = "relative min-h-44 flex-1";
/** Fills a `REST` without ever making it higher; what is in it measures itself by it. */
export const CUBE_ROOM = "absolute inset-0 [container-type:size]";
/** The side of a cube in a `CUBE_ROOM`, `across` of them beside each other. */
export const cubeSide = (across = 1, most = "24rem"): string => `min(100cqh, ${most}, calc((100cqw - ${(across - 1) * 1.5}rem) / ${across}))`;
/** Under the session's line: how to hold the cube, then the scramble. Its height stays while there is none, so the result below does not move. */
export const SETUP = "flex flex-col gap-3 sm:min-h-[9.25rem]";
/** Around a scramble: at the left edge of everything else, without the card's own margin. */
export const SCRAMBLE =
  "max-w-full sm:w-fit [&_.scramble-layout]:flex-row! [&_.scramble-layout]:items-center! [&_.act-sequence::part(moves)]:justify-start! [&_.act-sequence::part(undo)]:justify-start! [&_.scramble-card]:px-0! [&_.act-sequence::part(undo-label)]:normal-case!";
/** The number a result begins with. */
export const HERO = "time-hero text-[72px] sm:text-[104px]";
