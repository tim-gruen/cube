/** The few control shapes of the trainer page: 40 px targets, 15 px text, a surface only for what can be pressed. */
const base = "inline-flex items-center justify-center gap-2 rounded-lg text-[15px] font-medium cursor-pointer disabled:opacity-40 disabled:pointer-events-none";
export const PRIMARY = `${base} h-12 px-6 font-semibold bg-gray-100 text-gray-950 hover:bg-white`;
export const SECONDARY = `${base} h-10 px-4 bg-white/[0.06] text-gray-200 hover:bg-white/[0.12]`;
export const QUIET = `${base} h-10 px-3 text-gray-400 hover:text-white hover:bg-white/[0.06]`;
export const choice = (on: boolean) => `${base} min-h-10 px-4 ${on ? "bg-gray-100 text-gray-950" : "text-gray-300 hover:text-white hover:bg-white/[0.08]"}`;
export const SELECT = "h-10 max-w-full rounded-lg pl-3 pr-2 text-[15px] font-medium bg-white/[0.06] text-gray-100 hover:bg-white/[0.12] cursor-pointer";
