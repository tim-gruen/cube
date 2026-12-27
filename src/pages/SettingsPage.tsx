/**
 * SettingsPage — defaults, data reset, export/import.
 *
 * No backend: everything is in this browser. The backup file (and clearing
 * the history) is services/dbBackup; this page only shows it.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Trash2, Upload, Bluetooth, ChevronDown } from "lucide-react";
import { SKINS } from "@wodzik/cubecore/render";
import { skinForCube } from "@wodzik/cubecore/bluetooth";
import { type KnownCube, cubeName, forgetCube, listCubes, onCubesChange, updateCube } from "../services/cubeRegistry";
import { getSolves } from "../services/solveStore";
import { downloadBackup, lastBackup } from "../services/backupReminder";
import { backupContents, clearSolveHistory, clearTrainerHistory, importBackup, mergeBackupFile } from "../services/dbBackup";
import { recordDb } from "../services/db";
import { isLinked } from "../services/githubLink";
import { useLink } from "../hooks/useLink";
import { isQuotaError } from "../services/dbRecords";
import { APP_LOGO, type StoredLogo, addLogo, listLogos, onLogosChange, removeLogo } from "../services/logoStore";
import { getTrainerAttempts } from "../services/trainerStore";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { type ArrowMode, useTurnArrows } from "../hooks/useTurnArrows";
import { useGyro } from "../hooks/useGyro";
import { SLICE_MOVES, WIDE_MOVES, setMoveReading, useMoveReading } from "../hooks/useMoveReading";
import { useRotationCounting } from "../hooks/useRotationCounting";
import { listGroups, resetBuiltInGroup } from "../services/algGroupRegistry";
import { lookForCube, resolveSkin, useCubeLook, type CubeLook, type SkinName } from "../hooks/useCubeLook";
import { CubeVisualisation } from "../components/CubeVisualisation";
import { GithubSection } from "../components/GithubSection";

/** Names for the skins (cubecore presets). */
const SKIN_LABELS: Record<SkinName, string> = {
  default: "Default — stickerless",
  gan: "GAN — stickerless",
  qiyiSC: "QiYi Smart Cube",
  moyu: "MoYu (WCU) — stickerless",
  defaultStickers: "Default — stickers",
  ganStickers: "GAN — stickers",
  moyuStickers: "MoYu — stickers",
  qiyiStickersRounded: "QiYi — black, rounded",
  qiyiStickersSquare: "QiYi — black, square",
};
const STICKERS: [CubeLook["stickers"], string][] = [["", "As the skin is"], ["raised", "Stickered: raised"], ["thin", "Stickered: thin"], ["flat", "Stickered: flat print"]];
const FINISHES: [CubeLook["finish"], string][] = [["", "The skin's own"], ["matte", "Matte"], ["uv", "UV-coated (glossy)"]];

const selectClass = "bg-white/[0.04] border border-white/10 rounded-lg px-3 min-h-10 text-[15px] text-white";

function CubeLookSection() {
  const { look, setLook, autoSkin, cubeLook } = useCubeLook();
  return (
    <Section title="Cube look">
      <div className="flex flex-col sm:flex-row gap-5 py-4 border-b border-white/[0.06] sm:items-center">
        <div className="size-40 shrink-0 self-center sm:self-auto">
          <CubeVisualisation cameraLatitude={28} cameraLongitude={32} />
        </div>
        <p className="text-[15px] leading-snug text-gray-400">
          How the cube is drawn everywhere in the app. <strong className="text-gray-300">Auto</strong> picks the skin that suits the
          connected smart cube (GAN, QiYi, MoYu…) by its name — now: {SKIN_LABELS[autoSkin]}. With a cube connected it always gets the skin that suits it, unless you gave it its own (My cubes).
          {cubeLook && (
            <span className="block mt-1.5 text-sky-300/80">The connected cube has its own look (My cubes, below) — that's what's drawn now.</span>
          )}
        </p>
      </div>
      <SettingsRow
        title="Skin"
        description="The cube's shapes and colours when no smart cube is connected — a connected cube gets the skin that suits it (or its own, in My cubes)."
        action={
          <select className={selectClass} value={look.skin} onChange={(e) => setLook({ skin: e.target.value as CubeLook["skin"] })}>
            <option value="auto">Auto — the connected cube</option>
            {(Object.keys(SKIN_LABELS) as SkinName[]).map((k) => (
              <option key={k} value={k}>
                {SKIN_LABELS[k]}
              </option>
            ))}
          </select>
        }
      />
      <SettingsRow
        title="Stickers"
        description="Show the same cube with stickers on black plastic."
        action={
          <select className={selectClass} value={look.stickers} onChange={(e) => setLook({ stickers: e.target.value as CubeLook["stickers"] })}>
            {STICKERS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        }
      />
      <SettingsRow
        title="Finish"
        description="Matte or glossy plastic."
        action={
          <select className={selectClass} value={look.finish} onChange={(e) => setLook({ finish: e.target.value as CubeLook["finish"] })}>
            {FINISHES.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        }
      />
      <LogoRow value={look.logo} onChange={(logo) => setLook({ logo })} />
    </Section>
  );
}

/** Which slices / wide moves a solve's moves are read as (with Count rotations): the rest stay face turns and a rotation. */
function MoveReadingRow() {
  const reading = useMoveReading();
  const toggle = (kind: "wide" | "slices", m: string) => {
    const list = reading[kind];
    setMoveReading({ ...reading, [kind]: list.includes(m) ? list.filter((x) => x !== m) : [...list, m] });
  };
  const chip = (on: boolean) =>
    `min-h-10 w-10 rounded-md text-[15px] font-mono font-semibold transition-colors ${on ? "bg-white/10 text-white" : "text-gray-500 hover:text-gray-300 hover:bg-white/[0.04]"}`;
  return (
    <SettingsRow
      title="Slices and wide moves"
      description="With Count rotations: which turns a solve shows as one slice or two-layer turn (a smart cube reports them as turns of a side while its centres turn, an r as an L). The rest show as the turn of the side and a rotation. A u or d counts only when the whole cube goes round at the same moment; a y just after a U stays a y. Applies to every solve, recorded before too."
      action={
        <div className="flex flex-wrap items-center gap-1">
          {WIDE_MOVES.map((m) => (
            <button key={m} onClick={() => toggle("wide", m)} className={chip(reading.wide.includes(m))} title={`${m}: ${reading.wide.includes(m) ? "read as a wide move" : "a face turn and a rotation"}`}>
              {m}
            </button>
          ))}
          <span className="w-2" />
          {SLICE_MOVES.map((m) => (
            <button key={m} onClick={() => toggle("slices", m)} className={chip(reading.slices.includes(m))} title={`${m}: ${reading.slices.includes(m) ? "read as a slice" : "two face turns and a rotation"}`}>
              {m}
            </button>
          ))}
        </div>
      }
    />
  );
}

/** Turn arrows: off, round, or along the edges (also switched by the cube; a cube can have its own). */
function TurnArrowsSection() {
  const { appMode, setAppMode } = useTurnArrows();
  const { appGyro, setAppGyro } = useGyro();
  const { appOn: appRotations, setAppOn: setAppRotations } = useRotationCounting();
  return (
    <Section title="Smart cube">
      <SettingsRow
        title="Gyroscope"
        description="Turn the 3D cube as you hold your smart cube (cubes with a gyroscope: most GAN, MoYu AI…). Also switched under the cube, where Reset gyro sets the cube as you hold it now as the cube as shown; a cube can have its own (My cubes)."
        action={
          <select className={selectClass} value={appGyro ? "on" : "off"} onChange={(e) => setAppGyro(e.target.value === "on")}>
            <option value="off">Off</option>
            <option value="on">On</option>
          </select>
        }
      />
      <SettingsRow
        title="Count rotations"
        description="Solves record your cube rotations (x, y, z) from the gyroscope: how you picked the cube up, each rotation in the moves and the replay, the moves lettered as you saw them. Needs a cube with a gyroscope; hold it white top, green front and press Reset gyro (under the cube) once. A cube can have its own (My cubes)."
        action={
          <select className={selectClass} value={appRotations ? "on" : "off"} onChange={(e) => setAppRotations(e.target.value === "on")}>
            <option value="off">Off</option>
            <option value="on">On</option>
          </select>
        }
      />
      <MoveReadingRow />
      <SettingsRow
        title="Turn arrows"
        description="While a smart cube is connected: the next move of the scramble or algorithm drawn on the 3D cube — and the way back after a slip (red), or the right face turned the wrong way (orange). Also switched by the cube; a cube can have its own (My cubes)."
        last
        action={
          <select className={selectClass} value={appMode} onChange={(e) => setAppMode(e.target.value as ArrowMode)}>
            {ARROW_MODES.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        }
      />
    </Section>
  );
}

const ARROW_MODES: [ArrowMode, string][] = [["off", "Off"], ["circle", "Round"], ["box", "Along the edges"]];

/** The logos to choose from: the app's, and images added in this browser. */
function useLogos(): StoredLogo[] {
  const [logos, setLogos] = useState(listLogos);
  useEffect(() => onLogosChange(() => setLogos(listLogos())), []);
  return logos;
}

function LogoOptions({ logos }: { logos: StoredLogo[] }) {
  return (
    <>
      <option value="">No logo</option>
      <option value={APP_LOGO}>App logo</option>
      {logos.map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </>
  );
}

/** Logo on the white centre: choose, add an image of your own, remove added ones. */
function LogoRow({ value, onChange }: { value: string; onChange: (logo: string) => void }) {
  const logos = useLogos();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <SettingsRow
      title="Logo"
      description={
        <>
          On the white centre. Add an image of your own (e.g. your cube's brand logo) — it stays in this browser only.
          {logos.length > 0 && (
            <span className="flex flex-wrap gap-1.5 mt-2">
              {logos.map((l) => (
                <span key={l.id} className="flex items-center gap-1.5 pl-1 pr-1.5 py-0.5 rounded-lg bg-white/[0.04] text-[13px] text-gray-300">
                  <img src={l.image} alt="" className="size-5 object-contain" />
                  {l.name}
                  <button onClick={() => removeLogo(l.id)} className="text-gray-500 hover:text-red-400" title="Remove this logo">
                    <Trash2 size={11} />
                  </button>
                </span>
              ))}
            </span>
          )}
          {error && <span className="block text-red-400 mt-1">{error}</span>}
        </>
      }
      last
      action={
        <div className="flex items-center gap-2">
          <select className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
            <LogoOptions logos={logos} />
          </select>
          <button onClick={() => input.current?.click()} className={BTN} title="Add an image as a logo">
            <Upload size={13} /> Add
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setError(null);
              try {
                const logo = await addLogo(f);
                onChange(logo.id);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not read the image");
              }
            }}
          />
        </div>
      }
    />
  );
}

/** A select value for "follow the app's setting" (no per-cube value). */
const APP = "__app";

/**
 * The smart cubes this browser has connected (remembered on every
 * connection): a name of your own and a look per cube — each part either
 * its own or the app's (Cube look, above).
 */
function MyCubesSection() {
  const logos = useLogos();
  const [cubes, setCubes] = useState<KnownCube[]>(listCubes);
  useEffect(() => onCubesChange(() => setCubes(listCubes())), []);
  const connectedId = useSmartCubeConnection()?.cubeId ?? null;
  const [confirmForget, setConfirmForget] = useState<string | null>(null);
  // One cube open at a time: the connected one (or the only one) to begin with.
  const [openId, setOpenId] = useState<string | null>(() => connectedId ?? (cubes.length === 1 ? cubes[0].id : null));
  // Records per cube (solves + trainer attempts) — so you know what a cube's history holds.
  const counts = useMemo(() => {
    const n = new Map<string, number>();
    for (const r of [...getSolves(), ...getTrainerAttempts()]) if (r.cube) n.set(r.cube, (n.get(r.cube) ?? 0) + 1);
    return n;
  }, []);
  const sorted = [...cubes].sort((a, b) => b.lastSeen - a.lastSeen);

  const setLookPart = (c: KnownCube, part: keyof CubeLook, value: string) => {
    const look = { ...c.look, [part]: value === APP ? undefined : value };
    updateCube(c.id, { look });
  };

  return (
    <Section title="My cubes">
      {sorted.length === 0 ? (
        <p className="py-4 text-[15px] text-gray-400">No cube connected yet — every smart cube you connect is remembered here, with its own settings.</p>
      ) : (
        sorted.map((c, i) => (
          <KnownCubeCard
            key={c.id}
            cube={c}
            last={i === sorted.length - 1}
            connected={connectedId === c.id}
            records={counts.get(c.id) ?? 0}
            logos={logos}
            open={openId === c.id}
            onToggle={() => setOpenId(openId === c.id ? null : c.id)}
            confirmForget={confirmForget === c.id}
            onForget={() => {
              if (confirmForget === c.id) {
                forgetCube(c.id);
                setConfirmForget(null);
              } else setConfirmForget(c.id);
            }}
            onLookPart={(part, value) => setLookPart(c, part, value)}
          />
        ))
      )}
    </Section>
  );
}

/**
 * One remembered cube: its name and records, and — opened — its look laid
 * out exactly like Cube look / Turn arrows above: a preview and the same
 * rows, each either the cube's own or as set above.
 */
function KnownCubeCard({
  cube: c,
  last,
  connected,
  records,
  logos,
  open,
  onToggle,
  confirmForget,
  onForget,
  onLookPart,
}: {
  cube: KnownCube;
  last: boolean;
  connected: boolean;
  records: number;
  logos: StoredLogo[];
  open: boolean;
  onToggle: () => void;
  confirmForget: boolean;
  onForget: () => void;
  onLookPart: (part: keyof CubeLook, value: string) => void;
}) {
  const { look: appLook } = useCubeLook();
  // The skin this cube gets drawn with: its own look over the app's; "auto" = the one that suits it.
  const skin = useMemo(() => {
    const suits = skinForCube({ protocol: { id: c.protocol }, name: c.deviceName });
    const auto = ((Object.keys(SKINS) as SkinName[]).find((k) => SKINS[k] === suits) ?? "default") as SkinName;
    return resolveSkin(lookForCube(appLook, c.look), auto);
  }, [appLook, c.look, c.protocol, c.deviceName]);
  const own = (part: keyof CubeLook) => c.look?.[part];
  return (
    <div className={`py-3 ${last ? "" : "border-b border-white/[0.06]"}`}>
      <div className="flex items-center gap-3">
        <Bluetooth size={15} className={connected ? "text-emerald-400 shrink-0" : "text-gray-600 shrink-0"} />
        <div className="flex-1 min-w-0">
          <input
            className="w-full bg-transparent border-b border-transparent hover:border-white/10 focus:border-white/20 text-[16px] font-semibold text-white outline-none"
            defaultValue={c.label ?? ""}
            placeholder={c.deviceName}
            onBlur={(e) => updateCube(c.id, { label: e.target.value.trim() || undefined })}
            title="Your name for this cube"
          />
          <p className="mt-0.5 truncate text-[13px] text-gray-400">
            {c.deviceName} · {c.protocol} · last used {new Date(c.lastSeen).toLocaleDateString()} · {records} {records === 1 ? "record" : "records"}
          </p>
        </div>
        {connected && <span className="text-[15px] font-semibold text-emerald-400">Connected</span>}
        <button onClick={onToggle} className={BTN} aria-expanded={open} title={open ? "Hide this cube's settings" : "This cube's settings"}>
          Settings <ChevronDown size={13} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        <button
          onClick={onForget}
          className={`p-1.5 transition-colors ${confirmForget ? "text-red-400" : "text-gray-600 hover:text-red-500"}`}
          title={confirmForget ? "Click again to forget this cube (its records stay)" : "Forget this cube"}
        >
          <Trash2 size={14} />
        </button>
      </div>

      {open && (
        <div className="mt-2 sm:pl-7">
          <div className="flex flex-col sm:flex-row gap-4 py-3 border-b border-white/[0.06] sm:items-center">
            <div className="size-32 shrink-0 self-center sm:self-auto">
              <CubeVisualisation skin={skin} cameraLatitude={28} cameraLongitude={32} />
            </div>
            <p className="text-[15px] leading-snug text-gray-400">
              How this cube is drawn while it's connected. Each setting is its own, or <strong className="text-gray-300">as in Cube look</strong> above — the skin by
              default the one that suits it.
            </p>
          </div>
          <SettingsRow
            title="Skin"
            description="Its shapes and colours."
            action={
              <select className={selectClass} value={own("skin") && own("skin") !== "auto" ? own("skin") : APP} onChange={(e) => onLookPart("skin", e.target.value)}>
                <option value={APP}>The one that suits it</option>
                {(Object.keys(SKIN_LABELS) as SkinName[]).map((k) => (
                  <option key={k} value={k}>
                    {SKIN_LABELS[k]}
                  </option>
                ))}
              </select>
            }
          />
          <SettingsRow
            title="Stickers"
            description="Stickers on black plastic, or as the skin is."
            action={
              <select className={selectClass} value={own("stickers") ?? APP} onChange={(e) => onLookPart("stickers", e.target.value)}>
                <option value={APP}>As in Cube look</option>
                {STICKERS.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            }
          />
          <SettingsRow
            title="Finish"
            description="Matte or glossy plastic."
            action={
              <select className={selectClass} value={own("finish") ?? APP} onChange={(e) => onLookPart("finish", e.target.value)}>
                <option value={APP}>As in Cube look</option>
                {FINISHES.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            }
          />
          <SettingsRow
            title="Logo"
            description="On the white centre (add images in Cube look)."
            action={
              <select className={selectClass} value={own("logo") ?? APP} onChange={(e) => onLookPart("logo", e.target.value)}>
                <option value={APP}>As in Cube look</option>
                <LogoOptions logos={logos} />
              </select>
            }
          />
          <SettingsRow
            title="Gyroscope"
            description="The 3D cube turns as you hold it (if the cube has one)."
            action={
              <select
                className={selectClass}
                value={c.gyro === undefined ? APP : c.gyro ? "on" : "off"}
                onChange={(e) => updateCube(c.id, { gyro: e.target.value === APP ? undefined : e.target.value === "on" })}
              >
                <option value={APP}>As in Smart cube</option>
                <option value="on">On</option>
                <option value="off">Off</option>
              </select>
            }
          />
          <SettingsRow
            title="Count rotations"
            description="Cube rotations in solves, from its gyroscope."
            action={
              <select
                className={selectClass}
                value={c.rotations === undefined ? APP : c.rotations ? "on" : "off"}
                onChange={(e) => updateCube(c.id, { rotations: e.target.value === APP ? undefined : e.target.value === "on" })}
              >
                <option value={APP}>As in Smart cube</option>
                <option value="on">On</option>
                <option value="off">Off</option>
              </select>
            }
          />
          <SettingsRow
            title="Turn arrows"
            description="The next move drawn on the cube."
            last
            action={
              <select
                className={selectClass}
                value={c.arrows ?? APP}
                onChange={(e) => updateCube(c.id, { arrows: e.target.value === APP ? undefined : (e.target.value as ArrowMode) })}
              >
                <option value={APP}>As in Smart cube</option>
                {ARROW_MODES.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            }
          />
        </div>
      )}
    </div>
  );
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
const failure = (what: string, err: unknown) =>
  isQuotaError(err) ? `${what} failed: not enough storage space.` : err instanceof SyntaxError ? `${what} failed: this file is not a backup.` : `${what} failed: the storage did not answer.`;

/** What the page answers to a click; `reload`: it stays until the page is loaded again. */
interface Said {
  text: string;
  reload: boolean;
}

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** First on the page: everything is in this browser, and this is the only way to keep it. */
function BackupSection({ say }: { say: (text: string, reload?: boolean) => void }) {
  const [last, setLast] = useState(lastBackup);
  const linked = useLink()?.savedAt && isLinked();
  const [busy, setBusy] = useState(false);
  const merge = useRef<HTMLInputElement>(null);
  const restore = useRef<HTMLInputElement>(null);
  const solves = getSolves().length;
  const attempts = getTrainerAttempts().length;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
      setLast(lastBackup());
    }
  };
  const save = () =>
    run(async () => {
      try {
        await downloadBackup();
        say("Backup saved. It is in your downloads.");
      } catch (err) {
        say(failure("Saving the backup", err));
      }
    });
  const add = (file: File) =>
    run(async () => {
      try {
        const r = await mergeBackupFile(await file.text());
        const parts = [
          ...(r.added || !r.attemptsAdded ? [`${count(r.added, "solve")} added`] : []),
          ...(r.attemptsAdded ? [`${count(r.attemptsAdded, "trainer attempt")} added`] : []),
          ...(r.skipped ? [`${r.skipped} already here`] : []),
          ...(r.invalid ? [`${r.invalid} unreadable`] : []),
        ];
        say(`${parts.join(", ")}.`);
      } catch (err) {
        say(`${failure("Adding the backup", err)} Nothing was changed.`);
      }
    });
  const replace = (file: File) =>
    run(async () => {
      try {
        const text = await file.text();
        const there = backupContents(text);
        const lines = [
          there.solves === null ? "It has no solves: those here stay." : `Your ${count(solves, "solve")} here are replaced by its ${there.solves}.`,
          there.attempts === null ? "It has no trainer attempts: those here stay." : `Your ${count(attempts, "trainer attempt")} here are replaced by its ${there.attempts}.`,
          "Algorithm progress and settings in it replace those here.",
        ];
        if (solves + attempts > 0 && !confirm(`Restore "${file.name}"?\n\n${lines.join("\n")}`)) return;
        const { invalid } = await importBackup(text);
        say(`Backup restored.${invalid ? ` ${count(invalid, "unreadable record")} left out.` : ""} Reload to see all of it.`, true);
      } catch (err) {
        say(`${failure("Restoring", err)} Nothing was changed.`);
      }
    });
  const file = (ref: React.RefObject<HTMLInputElement | null>, label: string, use: (f: File) => void) => (
    <input
      ref={ref}
      type="file"
      aria-label={label}
      accept="application/json,.json"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) use(f);
      }}
    />
  );

  return (
    <Section title="Backup">
      <p className="mt-2 max-w-[60ch] text-[16px] leading-snug text-gray-200">
        {solves + attempts > 0
          ? `Your ${[solves && count(solves, "solve"), attempts && count(attempts, "trainer attempt")].filter(Boolean).join(" and ")} are ${linked ? "in this browser and on GitHub" : "only in this browser"}. `
          : "Everything you do here is kept in this browser only. "}
        {last ? `Last backup: ${day(last)}.` : "Save them as a file, in case its data is ever cleared."}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button disabled={busy} onClick={() => void save()} className="min-h-12 rounded-xl bg-gray-100 px-6 text-[18px] font-semibold text-gray-950 hover:bg-white disabled:opacity-50">
          Save a backup
        </button>
        <button disabled={busy} onClick={() => merge.current?.click()} className={BTN}>
          Add from a backup
        </button>
        <button disabled={busy} onClick={() => restore.current?.click()} className={BTN}>
          Restore a backup
        </button>
        {file(merge, "Backup to add", (f) => void add(f))}
        {file(restore, "Backup to restore", (f) => void replace(f))}
      </div>
      <p className="mt-3 max-w-[60ch] text-[15px] leading-snug text-gray-400">
        The file holds your solves with their gyro recordings, sessions, trainer attempts, plans, algorithm progress and settings. Adding keeps what is here. Restoring replaces it.
      </p>
    </Section>
  );
}

const BTN = "inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-white/[0.06] px-4 text-[15px] font-medium text-gray-200 hover:bg-white/[0.12] disabled:opacity-50";
const BTN_DANGER = "inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-white/[0.06] px-4 text-[15px] font-medium text-red-400 hover:bg-white/[0.12]";

function SettingsRow({
  title,
  description,
  action,
  last = false,
}: {
  title: string;
  description: React.ReactNode;
  action: React.ReactNode;
  last?: boolean;
}) {
  return (
    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-x-4 gap-y-2 py-4 ${last ? "" : "border-b border-white/[0.06]"}`}>
      <div>
        <p className="text-[16px] font-semibold text-gray-100">{title}</p>
        <div className="mt-0.5 max-w-lg text-[15px] leading-snug text-gray-400">{description}</div>
      </div>
      {action}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-12 first:mt-0">
      <h2 className="mb-1 text-[22px] font-semibold text-white">{title}</h2>
      <div>{children}</div>
    </section>
  );
}

export default function SettingsPage() {
  const [said, setSaid] = useState<Said | null>(null);
  const say = (text: string, reload = false) => setSaid({ text, reload });
  useEffect(() => {
    if (!said || said.reload) return;
    const timer = setTimeout(() => setSaid(null), 6000);
    return () => clearTimeout(timer);
  }, [said]);
  // Part of the history may be out of reach (the notice says so): not cleared then, and never said to be.
  const cleared = (what: string) => (recordDb.complete() ? `${what} cleared.` : `${what}: only what is shown now was cleared.`);

  return (
    <div className="px-4 sm:px-6 py-3 pb-24">
      <div className="max-w-3xl mx-auto pt-6">
      <h1 className="mb-8 text-[28px] font-semibold text-white">Settings</h1>

      {said && (
        <div role="status" className="fixed inset-x-4 bottom-4 z-50 mx-auto flex w-fit max-w-[calc(100vw-2rem)] flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-white/15 bg-gray-900 px-5 py-3 text-[16px] text-gray-100 shadow-lg shadow-black/30">
          {said.text}
          {said.reload && (
            <button onClick={() => location.reload()} className="min-h-10 rounded-lg bg-gray-100 px-4 text-[15px] font-semibold text-gray-950 hover:bg-white">
              Reload
            </button>
          )}
        </div>
      )}

      <BackupSection say={say} />
      <Section title="Keep my data on GitHub">
        <GithubSection />
      </Section>
      <CubeLookSection />
      <TurnArrowsSection />
      <MyCubesSection />

      <Section title="Algorithm progress">
        <SettingsRow
          title="Reset all algorithm progress"
          description="Clears learning status and recorded times for every built-in group (OLL, PLL, F2L, Advanced F2L, VLS, ZBLL, CMLL, COLL, …) and reloads its cases from the bundled defaults. Custom groups are left alone."
          last
          action={
            <button
              onClick={() => {
                if (!confirm("Clear learning status and times of every built-in algorithm set? This cannot be undone.")) return;
                listGroups()
                  .filter((g) => g.isBuiltIn)
                  .forEach((g) => resetBuiltInGroup(g.id));
                say("Algorithm progress reset.");
              }}
              className={BTN_DANGER}
            >
              <RotateCcw size={13} /> Reset
            </button>
          }
        />
      </Section>

      <Section title="History">
        <SettingsRow
          title="Clear all solve history"
          description="Deletes every recorded solve and session. Trainer attempts and algorithm times are not affected."
          action={
            <button
              onClick={() =>
                confirm(`Delete all ${getSolves().length} solves and every session? This cannot be undone.`) && void clearSolveHistory().then(() => say(cleared("Solve history")))
              }
              className={BTN_DANGER}
            >
              <Trash2 size={13} /> Clear
            </button>
          }
        />
        <SettingsRow
          title="Clear trainer history"
          description="Deletes every recorded attempt of the step trainers (cross, F2L, OLL, PLL, …). Solves and algorithm times are not affected."
          last
          action={
            <button
              onClick={() =>
                confirm(`Delete all ${getTrainerAttempts().length} trainer attempts? This cannot be undone.`) && void clearTrainerHistory().then(() => say(cleared("Trainer history")))
              }
              className={BTN_DANGER}
            >
              <Trash2 size={13} /> Clear
            </button>
          }
        />
      </Section>

      </div>
    </div>
  );
}
