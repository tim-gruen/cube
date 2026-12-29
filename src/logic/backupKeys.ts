/**
 * What of the browser's storage belongs into a backup file, and into the copy
 * on GitHub (services/githubSync). Access data is never among it: a key that
 * is not named here is left out.
 *
 * Pure.
 */

export const SESSIONS = "nact_sessions";

/** The localStorage keys a backup holds. */
export const KEY_PREFIXES = [
  SESSIONS,
  "alg_group_",
  "alg_subgroup_",
  "attack_sessions_",
  "nact_alg_groups",
  // whether the algorithms seen in the solves are chosen (services/myAlgs)
  "nact_my_algs",
  "nact_cube_look",
  "nact_cubes",
  "nact_bld_times",
  "nact_turn_arrows",
  "nact_gyro",
  "nact_rotations",
  "nact_move_reading",
  "nact_logos",
  // the coach's goal and practised plans (services/coachPlan); older builds skip it
  "nact_coach",
  "nact_voice",
  "nact_lookahead",
  // the check-ups (services/checkup)
  "nact_checkup",
  // the trainers' settings and levels, the solves for the cross, the focus set and its marks, what was said about the solves, the other blindfold times
  "nact_trainers",
  "nact_cross_solves",
  "nact_focus_set",
  "nact_focus_marks",
  "nact_solve_feedback",
  "nact_bld_letter_times",
  "nact_bld_setup_times",
  // the blindfold letter schemes and buffers, a lesson's chosen algorithms, the order of a time attack, which sets follow the centres, the versus names
  "nact_bld_letters",
  "nact_bld_setups",
  "nact_bld_mode",
  "nact_academy_selected",
  "nact_attack_order_",
  "nact_centers_tracking_",
  "nact_versus_",
];
/** Its name starts others too. */
const BLD = "nact_bld";
/** Kept as a bare word, not as JSON. */
export const WORD_KEYS = ["nact_trainers_step", "nact_turn_arrows_shape", "nact_bld_mode", "nact_versus_mode"];
export const isBackupKey = (key: string) => key === BLD || KEY_PREFIXES.some((p) => key.startsWith(p));

/** The keys with their values; an entry that can't be read is left out. */
export function readSettings(stored: Readonly<Record<string, string>>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, text] of Object.entries(stored)) {
    if (WORD_KEYS.includes(key)) {
      out[key] = text;
      continue;
    }
    try {
      out[key] = JSON.parse(text);
    } catch {
      // unreadable
    }
  }
  return out;
}
