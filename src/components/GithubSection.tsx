/** Settings → Keep my data on GitHub: connect, how it stands, disconnect (services/githubSave does it). */

import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { useLink } from "../hooks/useLink";
import { repoOf, tokenPage } from "../logic/githubSync/files";
import { type Link, needsUser, onLink, troubleText } from "../services/githubLink";
import { connect, disconnect, isSaving, lastRound, saveNow, setBring } from "../services/githubSave";

const BTN = "inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-white/[0.06] px-4 text-[15px] font-medium text-gray-200 hover:bg-white/[0.12] disabled:opacity-50";
const DO = "min-h-12 rounded-xl bg-gray-100 px-6 text-[18px] font-semibold text-gray-950 hover:bg-white disabled:opacity-50";
const FIELD = "min-h-11 w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-[16px] text-white placeholder:text-gray-500";
const LINK = "underline decoration-gray-500 underline-offset-4 hover:text-white";

function ago(at: number, now: number): string {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const d = new Date(at);
  const time = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date(now).toDateString() ? `today at ${time}` : `${d.toLocaleDateString(undefined, { day: "numeric", month: "long" })} at ${time}`;
}

function Bring({ on, set }: { on: boolean; set: (on: boolean) => void }) {
  return (
    <label className="mt-4 flex w-fit cursor-pointer items-center gap-3 text-[16px] text-gray-200">
      <input type="checkbox" className="size-5 accent-sky-500" checked={on} onChange={(e) => set(e.target.checked)} />
      Also bring in what I did on my other computer
    </label>
  );
}

export function GithubSection() {
  const link = useLink();
  return link?.token ? <Connected link={link} /> : <Connect repoBefore={link?.repo ?? ""} bringBefore={link?.bring ?? true} />;
}

function Connect({ repoBefore, bringBefore, again = false }: { repoBefore: string; bringBefore: boolean; again?: boolean }) {
  const [repo, setRepo] = useState(repoBefore);
  const [token, setToken] = useState("");
  const [bring, setBringIn] = useState(bringBefore);
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const id = useId();
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setWrong(null);
    const trouble = await connect(repo, token, bring);
    setBusy(false);
    if (trouble) setWrong(trouble === "name" ? "The repository is written as owner/name, or paste its address." : troubleText(trouble).replace(" It is tried again by itself.", " Then try again."));
  };
  return (
    <form onSubmit={(e) => void go(e)} autoComplete="off">
      {!again && (
        <p className="mt-2 max-w-[60ch] text-[16px] leading-snug text-gray-200">
          Your solves, tries, plans and settings are saved to a private repository of yours, by themselves, after you practise. Another computer connected to it gets them from there.
        </p>
      )}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}r`} className="mb-1 block text-[15px] text-gray-300">
            Private repository
          </label>
          <input id={`${id}r`} className={FIELD} value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name" spellCheck={false} autoCapitalize="off" required />
        </div>
        <div>
          <label htmlFor={`${id}t`} className="mb-1 block text-[15px] text-gray-300">
            Token,{" "}
            <a className={LINK} href={tokenPage(repoOf(repo))} target="_blank" rel="noreferrer">
              make one on GitHub
            </a>
          </label>
          <input id={`${id}t`} type="password" className={FIELD} value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" autoComplete="off" spellCheck={false} required />
        </div>
      </div>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-snug text-gray-400">
        On GitHub's page choose “Only select repositories” and this one; the rest is filled in. The token stays in this browser.
      </p>
      <Bring on={bring} set={setBringIn} />
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button disabled={busy} className={DO}>
          {busy ? "Trying…" : "Connect"}
        </button>
        {wrong && (
          <p role="alert" className="max-w-[52ch] text-[16px] leading-snug text-red-300">
            {wrong}
          </p>
        )}
      </div>
    </form>
  );
}

function Connected({ link }: { link: Link }) {
  const saving = useSyncExternalStore(onLink, isSaving);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);
  const last = lastRound();
  const stuck = needsUser(link.trouble) && !saving;
  // a new token helps with the token only
  const byToken = link.trouble === "token" || link.trouble === "repo" || link.trouble === "write";
  const [renew, setRenew] = useState(false);
  const n = (k: number, one: string, many: string) => (k ? [`${k} ${k === 1 ? one : many}`] : []);
  const came = last?.others.map((o) => `${[...n(o.solves, "solve", "solves"), ...n(o.tries, "try", "tries"), ...n(o.deleted, "deletion", "deletions")].join(", ")} from ${o.name}`) ?? [];
  return (
    <>
      <p className="mt-2 max-w-[60ch] text-[16px] leading-snug text-gray-200" role="status">
        {saving ? "Saving…" : link.savedAt ? `Last saved ${ago(link.savedAt, Math.max(now, link.savedAt))}.` : "Not saved yet."} This computer is “{link.device.name}” in{" "}
        <a className={LINK} href={`https://github.com/${link.repo}`} target="_blank" rel="noreferrer">
          {link.repo}
        </a>
        .{!saving && came.length > 0 && ` Brought in: ${came.join("; ")}.`}
      </p>
      {link.trouble && !saving && (
        <p role="alert" className="mt-2 max-w-[60ch] text-[16px] leading-snug text-red-300">
          {troubleText(link.trouble)}
        </p>
      )}
      {last?.notIn && !saving && !link.trouble && <p className="mt-2 max-w-[60ch] text-[16px] leading-snug text-amber-200">There is no room in this browser for what the other computer did. Everything done here is saved.</p>}
      {last?.newer && <p className="mt-2 max-w-[60ch] text-[16px] leading-snug text-amber-200">“{last.newer}” uses a newer version of this site. Reload this page to get its solves.</p>}
      {!stuck && <Bring on={link.bring} set={setBring} />}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button disabled={saving} onClick={() => void saveNow()} className={BTN}>
          {stuck ? "Try again" : "Save now"}
        </button>
        {stuck && byToken && !renew && (
          <button onClick={() => setRenew(true)} className={BTN}>
            Enter a new token
          </button>
        )}
        <button onClick={disconnect} className={BTN} title="Forgets the token. What is saved stays on GitHub.">
          Disconnect
        </button>
      </div>
      {stuck && byToken && renew && (
        <div className="mt-6">
          <Connect repoBefore={link.repo} bringBefore={link.bring} again />
        </div>
      )}
    </>
  );
}
