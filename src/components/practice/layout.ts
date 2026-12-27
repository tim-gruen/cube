/**
 * Where things stand on an exercise page, the same on every one: in a session
 * one exercise follows the other, and the eyes find the count, the scramble
 * and the result where they were a moment ago.
 */

/** The page. */
export const PAGE = "mx-auto w-full max-w-[1280px] px-4 pt-4 sm:px-8";
/** Under the session's line: how to hold the cube, then the scramble. Its height stays while there is none, so the result below does not move. */
export const SETUP = "flex flex-col gap-3 sm:min-h-[9.25rem]";
/** Around a scramble: at the left edge of everything else, without the card's own margin. */
export const SCRAMBLE =
  "max-w-full sm:w-fit [&_.scramble-layout]:flex-row! [&_.scramble-layout]:items-center! [&_.act-sequence::part(moves)]:justify-start! [&_.act-sequence::part(undo)]:justify-start! [&_.scramble-card]:px-0! [&_.act-sequence::part(undo-label)]:normal-case!";
/** The number a result begins with. */
export const HERO = "time-hero text-[72px] sm:text-[104px]";
