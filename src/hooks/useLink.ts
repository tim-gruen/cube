/** Where the data is saved on GitHub (services/githubLink), as it is now. */

import { useSyncExternalStore } from "react";
import { type Link, onLink, readLink } from "../services/githubLink";

let shown: Link | null = null;
let text = "";
function snapshot(): Link | null {
  const now = readLink();
  const t = JSON.stringify(now);
  if (t !== text) [shown, text] = [now, t];
  return shown;
}
export const useLink = (): Link | null => useSyncExternalStore(onLink, snapshot);
