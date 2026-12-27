/**
 * Where this browser saves its practice data on GitHub, and how that went.
 * Kept under a key of its own that no backup, export or saved copy holds
 * (logic/backupKeys): the token is in it. Small, as the header asks it too;
 * the saving itself is services/githubSave.
 */

import type { Trouble } from "./githubSync/api";

export const LINK_KEY = "nact_github";
/** On the window: solves or tries of another computer are here now, open lists read again. */
export const RECORDS_IN_EVENT = "nact-records-in";

export interface Link {
  /** "owner/name" */
  repo: string;
  /** Empty: disconnected. Never shown again, never in a message. */
  token: string;
  /** This computer's folder there. It stays the same, also after connecting again. */
  device: { id: string; name: string };
  /** Also bring in what was done on the other computers. */
  bring: boolean;
  /** When everything here was last there. */
  savedAt: number | null;
  /** Why the last try failed; null: it worked. */
  trouble: Trouble | "database" | null;
  /** Failing since. */
  since: number | null;
}

export function readLink(): Link | null {
  try {
    const l = JSON.parse(localStorage.getItem(LINK_KEY) ?? "null") as Link | null;
    return l && typeof l.repo === "string" && typeof l.token === "string" && typeof l.device?.id === "string" ? l : null;
  } catch {
    return null;
  }
}
export const isLinked = (): boolean => !!readLink()?.token;

const listeners = new Set<() => void>();
export function onLink(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function tellLink(): void {
  for (const l of [...listeners]) l();
}
export function writeLink(l: Link): void {
  localStorage.setItem(LINK_KEY, JSON.stringify(l));
  tellLink();
}
// another tab
if (typeof window !== "undefined" && typeof window.addEventListener === "function") window.addEventListener("storage", (e) => e.key === LINK_KEY && tellLink());

/** Only the user can put these right: trying again by itself is no use. */
export const needsUser = (t: Link["trouble"]): boolean => t === "token" || t === "repo" || t === "public" || t === "write" || t === "old";
const TOO_LONG_MS = 3 * 86_400_000;
/** Nothing is saved any more, and it will not get better by itself: the header says so. */
export function linkBroken(now = Date.now()): boolean {
  const l = readLink();
  return !!l?.token && !!l.trouble && (needsUser(l.trouble) || (l.since !== null && now - l.since > TOO_LONG_MS));
}

/** In plain words, with what to do. */
export function troubleText(t: NonNullable<Link["trouble"]>): string {
  switch (t) {
    case "token":
      return "GitHub does not accept this token. It is mistyped, expired or was deleted. Make a new one and enter it.";
    case "repo":
      return "There is no such repository, or the token was not given it. Check the name, and that you picked this repository when you made the token.";
    case "public":
      return "This repository is public: everyone could read your data. Make it private on GitHub, then try again.";
    case "write":
      return "The token may read this repository, but not write to it. It needs “Contents: Read and write”.";
    case "old":
      return "This page is older than the one that saved last from this computer. Reload the page.";
    case "offline":
      return "GitHub can't be reached. Are you online? It is tried again by itself.";
    case "busy":
      return "GitHub is not taking this right now. It is tried again by itself.";
    case "conflict":
      return "Another computer was saving in the same moment. It is tried again by itself.";
    case "database":
      return "The data in this browser could not be read. It is tried again by itself.";
    case "other":
      return "GitHub gave an answer nobody expected. It is tried again by itself.";
  }
}
