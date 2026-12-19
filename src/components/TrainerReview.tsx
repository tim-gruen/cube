import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Repeat2 } from "lucide-react";
import "@wodzik/cubecore/element";
import type { CubePlayer } from "@wodzik/cubecore/element";
import { buildMask, formatMove, view } from "@wodzik/cubecore/core";
import { OverlayModal } from "./OverlayModal";
import { useCubeLook } from "../hooks/useCubeLook";
import { cubecoreSolver } from "../services/cubecoreSolver";
import { heldAlg } from "../logic/frameView";
import { attemptPlayback, reviewContext, reviewSpans, solutionPlayback } from "../logic/trainerReview";
import { applyMoves, parseAlg } from "@wodzik/cubecore/core";
import type { TrainerAttempt, TrainerMoveAnalysis } from "../types/trainer";

export interface TrainerReviewRequest {
  attempt: TrainerAttempt;
  solution?: string;
  moveIndex?: number;
  preview?: boolean;
}

type Mode = "mine" | "optimal" | "branchMine" | "suggestion";
const buttonClass = "rounded-lg px-3 py-2 text-xs font-semibold bg-white/[0.06] hover:bg-white/[0.12] focus-visible:outline-2 focus-visible:outline-sky-400 disabled:opacity-40";
const verdict = (a: TrainerMoveAnalysis) => a.distAfter < a.distBefore ? "Closer" : a.distAfter === a.distBefore ? "No progress" : "Further away";

export function TrainerReview({ request, onClose, onRetry }: { request: TrainerReviewRequest; onClose: () => void; onRetry: (a: TrainerAttempt) => void }) {
  const { attempt } = request;
  const context = useMemo(() => {
    try { return { value: reviewContext(attempt), error: null }; }
    catch (error) { return { value: null, error: (error as Error).message }; }
  }, [attempt]);
  const spans = useMemo(() => reviewSpans(attempt), [attempt]);
  const [analysis, setAnalysis] = useState(attempt.moveAnalysis ?? []);
  const [solutions, setSolutions] = useState(attempt.optimalSolutions ?? []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(context.error);
  const [mode, setMode] = useState<Mode>(request.solution ? "optimal" : "mine");
  const [solution, setSolution] = useState(request.solution ?? "");
  const [selected, setSelected] = useState<number | null>(request.moveIndex ?? null);
  const [evenPace, setEvenPace] = useState(false);
  const [focus, setFocus] = useState(true);
  const [pauseAtFlags, setPauseAtFlags] = useState(false);
  const [suggestions, setSuggestions] = useState<Record<number, string>>({});
  const [suggesting, setSuggesting] = useState(false);
  const suggestionRequest = useRef(0);
  const [applied, setApplied] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const player = useRef<CubePlayer | null>(null);
  const pausedFlags = useRef(new Set<number>());
  const resumingFlag = useRef(false);
  const pendingShowMove = useRef(false);
  const showUntilApplied = useRef<number | null>(null);
  const { skin } = useCubeLook();

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    backButton.current?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const shell = body.current?.parentElement?.parentElement;
      const targets = shell?.querySelectorAll<HTMLElement>('button:not(:disabled), select, input, cube-player');
      if (!targets?.length) return;
      const first = targets[0], last = targets[targets.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", trap);
    return () => { window.removeEventListener("keydown", trap); previous?.focus(); suggestionRequest.current++; };
  }, []);

  useEffect(() => {
    const c = context.value;
    if (!c?.stage || (attempt.moveAnalysis && attempt.optimalSolutions)) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const solver = cubecoreSolver();
      if (!attempt.optimalSolutions) {
        const sols = await solver.stageSolve(c.stage!, c.state, { frame: c.frame, all: true, limit: 8 });
        if (!cancelled) setSolutions(sols.map((s) => heldAlg(s, c.frame)));
      }
      if (!attempt.moveAnalysis && spans.length <= 40) {
        const rows: TrainerMoveAnalysis[] = [];
        let state = c.state;
        let before = await solver.stageDistance(c.stage!, state, { frame: c.frame });
        for (const span of spans) {
          if (cancelled) return;
          state = applyMoves(state, span.move);
          const after = await solver.stageDistance(c.stage!, state, { frame: c.frame });
          rows.push({ move: heldAlg(parseAlg(span.move), c.frame), distBefore: before, distAfter: after, wasted: after >= before });
          before = after;
        }
        if (!cancelled) setAnalysis(rows);
      }
    })().catch((e) => { if (!cancelled) setError(`Move feedback unavailable: ${e instanceof Error ? e.message : String(e)}`); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [attempt, context, spans]);

  const branchRaw = mode === "branchMine" || mode === "suggestion" ? (selected === null ? undefined : spans[selected]?.first) : undefined;
  const suggestedSolution = mode === "suggestion" && selected !== null ? suggestions[selected] ?? "" : "";
  const playback = useMemo(() => {
    const c = context.value;
    if (!c) return null;
    if (mode === "optimal") return { ...solutionPlayback(view(c.state, c.frame), solution), turns: null };
    const raw = branchRaw;
    if (mode === "suggestion" && raw !== undefined) {
      const setup = attemptPlayback(attempt, true, raw).setup;
      return { ...solutionPlayback(setup, suggestedSolution), turns: null };
    }
    return attemptPlayback(attempt, mode === "branchMine" || evenPace, mode === "branchMine" ? raw : undefined);
  }, [attempt, context, mode, solution, branchRaw, suggestedSolution, evenPace]);

  useEffect(() => {
    const p = document.createElement("cube-player") as CubePlayer;
    p.setAttribute("progress", "");
    p.setAttribute("aria-label", "Attempt replay. Space to play or pause; arrow keys to step.");
    p.style.width = "100%";
    p.style.height = "100%";
    p.style.color = "inherit";
    host.current?.append(p);
    player.current = p;
    const theme = () => p.setAttribute("theme", document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");
    theme();
    const watcher = new MutationObserver(theme);
    watcher.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => { watcher.disconnect(); p.pause(); p.remove(); player.current = null; };
  }, []);

  useEffect(() => { if (player.current) player.current.skin = skin; }, [skin]);
  useEffect(() => {
    if (player.current && context.value) {
      const c = context.value;
      player.current.mask = focus ? buildMask(c.def.mask(c.variant, c.slots), c.frame) : null;
      player.current.renderer?.setCamera({ latitude: focus ? -25 : 20, longitude: c.def.family === "roux" ? -35 : 30 });
      player.current.setAttribute("back-view", "top-right");
    }
  }, [context, focus]);

  useEffect(() => {
    const p = player.current;
    if (!p || !playback) return;
    p.pause();
    p.setup = playback.setup;
    p.recording = playback.recording;
    pausedFlags.current.clear();
    resumingFlag.current = false;
    showUntilApplied.current = null;
    setApplied(p.applied);
    // Selecting a move enters review before that turn; playing a solution starts immediately.
    if (mode === "mine" && selected !== null) {
      const at = playback.turns?.findIndex((t) => t.raw === spans[selected]?.first) ?? -1;
      if (at >= 0) p.seekToMove(at);
      if (pendingShowMove.current) {
        pendingShowMove.current = false;
        const end = playback.turns?.findIndex((t) => t.raw === spans[selected]?.last) ?? -1;
        if (end >= 0) { showUntilApplied.current = end + 1; p.play(); }
      }
    } else p.play();
    setApplied(p.applied);
  }, [playback]);

  useEffect(() => {
    const p = player.current;
    if (!p || !playback) return;
    let previousApplied = p.applied;
    const onTime = () => {
      const before = previousApplied;
      previousApplied = p.applied;
      setApplied(p.applied);
      if (showUntilApplied.current !== null) {
        if (p.applied >= showUntilApplied.current) {
          showUntilApplied.current = null;
          p.pause();
        }
        return;
      }
      if (mode !== "mine" || !pauseAtFlags || !p.playing) return;
      for (let i = 0; i < analysis.length; i++) {
        if (!analysis[i].wasted || pausedFlags.current.has(i)) continue;
        const at = playback.turns?.findIndex((t) => t.raw === spans[i]?.first) ?? -1;
        if (at >= 0 && before <= at && p.applied > at) {
          pausedFlags.current.add(i);
          p.pause();
          resumingFlag.current = true;
          setSelected(i);
          p.seekToMove(at);
          break;
        }
      }
    };
    const onPlay = () => {
      if (p.currentTime === 0 && !resumingFlag.current) pausedFlags.current.clear();
      resumingFlag.current = false;
    };
    p.addEventListener("timeupdate", onTime);
    p.addEventListener("play", onPlay);
    return () => { p.removeEventListener("timeupdate", onTime); p.removeEventListener("play", onPlay); };
  }, [playback, analysis, pauseAtFlags, mode, spans]);

  const inspect = (index: number, showMove = false) => {
    suggestionRequest.current++;
    setSuggesting(false);
    setSelected(index);
    setMode("mine");
    const at = playback?.turns?.findIndex((t) => t.raw === spans[index]?.first) ?? -1;
    if (mode === "mine" && at >= 0) {
      showUntilApplied.current = null;
      player.current?.pause(); player.current?.seekToMove(at);
      if (showMove) {
        const end = playback?.turns?.findIndex((t) => t.raw === spans[index]?.last) ?? -1;
        if (end >= 0) { showUntilApplied.current = end + 1; player.current?.play(); }
      }
    } else pendingShowMove.current = showMove;
  };
  const showSuggestion = async () => {
    const c = context.value;
    if (selected === null || !c?.stage) return;
    const index = selected;
    if (suggestions[index] !== undefined) {
      setMode("suggestion");
      if (mode === "suggestion") { player.current?.toStart(); player.current?.play(); }
      return;
    }
    const sequence = ++suggestionRequest.current;
    setSuggesting(true);
    setError(null);
    try {
      const state = applyMoves(c.state, attempt.moves.slice(0, spans[index].first).map((m) => m.move).join(" "));
      const [sol] = await cubecoreSolver().stageSolve(c.stage, state, { frame: c.frame, limit: 1 });
      if (sequence !== suggestionRequest.current) return;
      if (!sol) throw new Error("No continuation was found for this position.");
      setSuggestions((old) => ({ ...old, [index]: heldAlg(sol, c.frame) }));
      setMode("suggestion");
    } catch (e) { if (sequence === suggestionRequest.current) setError((e as Error).message); }
    finally { if (sequence === suggestionRequest.current) setSuggesting(false); }
  };

  const currentRaw = playback?.turns?.[applied - 1]?.raw;
  const currentAnalysis = currentRaw == null ? -1 : spans.findIndex((s) => currentRaw >= s.first && currentRaw <= s.last);
  const selectedAnalysis = selected === null ? null : analysis[selected];
  const flagged = analysis.flatMap((a, i) => a.wasted ? [i] : []);
  const closest = useMemo(() => {
    let best: { solution: string; shared: number } | null = null;
    for (const sol of solutions) {
      const tokens = sol.split(/\s+/);
      let shared = 0;
      while (shared < tokens.length && shared < analysis.length && tokens[shared] === analysis[shared].move) shared++;
      if (!best || shared > best.shared) best = { solution: sol, shared };
    }
    return best;
  }, [solutions, analysis]);
  const cancelSuggestion = () => { suggestionRequest.current++; setSuggesting(false); };
  const playSolution = (sol: string) => {
    cancelSuggestion(); setSolution(sol); setMode("optimal"); player.current?.toStart();
    if (mode === "optimal" && solution === sol) player.current?.play();
  };
  const replayMine = () => {
    cancelSuggestion();
    setSelected(null); setMode("mine"); pausedFlags.current.clear(); resumingFlag.current = false;
    showUntilApplied.current = null;
    player.current?.toStart();
    if (mode === "mine") player.current?.play();
  };

  return (
    <OverlayModal onClose={onClose} header={<span className="text-sm font-semibold">{request.preview ? "Solution preview" : "Review this attempt"} · {context.value?.def.label ?? attempt.type}</span>}
      className="w-[min(97vw,70rem)] h-full sm:h-auto" bodyClassName="overflow-y-auto p-4 sm:p-5">
      <div ref={body} role="dialog" aria-modal="true" aria-label="Review this attempt" className="space-y-4 text-gray-200">
        <div className="flex flex-wrap items-center gap-2">
          <button ref={backButton} className={buttonClass} onClick={onClose}>Back to training</button>
          {attempt.caseState && !request.preview && <button className={buttonClass} onClick={() => { onClose(); onRetry(attempt); }}><Repeat2 size={13} className="inline mr-1" />Retry this case</button>}
          <span className="text-xs text-gray-400">{request.preview ? "From the position when you revealed the solution" : `${attempt.moveCount} moves`}{attempt.optimalLength > 0 && ` · fewest ${attempt.optimalLength}`}</span>
        </div>
        {error && <p role="status" className="text-sm text-amber-300">{error}</p>}
        <div className="grid gap-5 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap justify-between items-center gap-2">
              <span className="text-sm font-semibold">{mode === "mine" ? "Your recorded solution" : mode === "optimal" ? "Optimal solution" : mode === "branchMine" ? "Your continuation" : "Suggested continuation"}</span>
              <button className={buttonClass} onClick={() => setFocus((v) => !v)}>{focus ? (context.value?.def.family === "cross" ? "Cross focus" : "Target focus") : "Full cube"}</button>
            </div>
            <div ref={host} className="h-[min(48vh,25rem)] min-h-64 w-full rounded-xl bg-white/[0.025]" />
            <div className="flex flex-wrap gap-1 font-mono text-xs" aria-label="Playback moves">
              {playback?.recording.moves.map((m, i) => <button key={i} className={`px-2 py-1 rounded ${i === applied - 1 ? "bg-sky-500/25 text-sky-200 ring-1 ring-sky-400" : "bg-white/[0.04]"}`}
                aria-label={`Show position after move ${i + 1}: ${formatMove(m.move)}`} onClick={() => { player.current?.pause(); player.current?.seekToMove(i + 1); }}>{formatMove(m.move)}</button>)}
            </div>
            {mode === "mine" && <>
              <label className="flex items-center gap-2 text-xs">Timing
                <select className="rounded bg-gray-800 px-2 py-1" value={evenPace ? "even" : "recorded"} onChange={(e) => setEvenPace(e.target.value === "even")}>
                  <option value="recorded">Recorded timing</option><option value="even">Even pace</option>
                </select>
              </label>
              <p className="text-xs text-gray-400">Turn timing recorded · {attempt.startRotation !== undefined ? "rotations recorded" : "rotations unavailable"}</p>
              {playback && "leadInMs" in playback && playback.leadInMs > 0 && <p className="text-xs text-gray-500">A 0.5 s lead-in makes the first turn visible; recorded intervals stay intact.</p>}
              {flagged.length > 0 && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={pauseAtFlags} onChange={(e) => setPauseAtFlags(e.target.checked)} />Pause at flagged moves</label>}
            </>}
            {(mode === "branchMine" || mode === "suggestion") && <p className="text-xs text-gray-400">Both continuations start before move {(selected ?? 0) + 1}, in the same training view at an even pace.</p>}
          </div>
          <div className="min-w-0 space-y-4">
            {!request.preview && <div>
              <div className="flex items-center justify-between mb-2"><span className="text-sm font-semibold">Your solution</span><button className={buttonClass} onClick={replayMine}><Play size={12} className="inline mr-1" />Replay mine</button></div>
              {loading && <p role="status" className="text-xs text-gray-400">Preparing move feedback…</p>}
              <div className="flex flex-wrap gap-1">
                {analysis.map((a, i) => <button key={i} onClick={() => inspect(i)} aria-label={`Inspect move ${i + 1}: ${a.move}, ${verdict(a)}`}
                  className={`px-2 py-1 rounded text-xs font-mono ${a.wasted ? "bg-amber-500/15 text-amber-300" : "bg-emerald-500/10 text-emerald-300"} ${selected === i || currentAnalysis === i ? "ring-1 ring-sky-400" : ""}`}>
                  {a.move}<span className="ml-1 font-sans text-[10px]">{a.wasted ? "!" : "↓"}</span>
                </button>)}
              </div>
              {analysis.length > 0 && <p className="text-xs text-gray-400 mt-2">↓ Closer · ! No progress or further away. Feedback measures the trained target; a turn may still help a later step.</p>}
            </div>}
            {selectedAnalysis && <div className="rounded-xl border border-white/10 p-3 space-y-3">
              <p className="font-semibold text-sm">Move {selected! + 1}: {selectedAnalysis.move} · {verdict(selectedAnalysis)}</p>
              <p className="text-xs leading-relaxed">The shortest remaining solution was {selectedAnalysis.distBefore} {selectedAnalysis.distBefore === 1 ? "move" : "moves"} before this turn and {selectedAnalysis.distAfter} afterward.</p>
              <div className="flex flex-wrap gap-2">
                <button className={buttonClass} onClick={() => inspect(selected!, true)}>Show move</button>
                {flagged.length > 0 && <button className={buttonClass} onClick={() => inspect(flagged.find((i) => i > selected!) ?? flagged[0])}>Next flagged move</button>}
                {context.value?.stage && <button className={buttonClass} disabled={suggesting} onClick={() => void showSuggestion()}>{suggesting ? "Finding continuation…" : "Show a better continuation"}</button>}
                <button className={buttonClass} onClick={() => { cancelSuggestion(); setMode("branchMine"); if (mode === "branchMine") { player.current?.toStart(); player.current?.play(); } }}>Your continuation</button>
                {suggestions[selected!] !== undefined && <button className={buttonClass} onClick={() => { setMode("suggestion"); if (mode === "suggestion") { player.current?.toStart(); player.current?.play(); } }}>Suggested continuation</button>}
              </div>
              {suggestions[selected!] !== undefined && <p className="font-mono text-xs text-emerald-300">{suggestions[selected!] || "Target already solved"}</p>}
            </div>}
            {closest && !request.preview && <div className="space-y-2"><p className="text-xs text-gray-400">Closest optimal · shares your first {closest.shared} moves</p><button className={`${buttonClass} text-left font-mono w-full`} onClick={() => playSolution(closest.solution)}><Play size={12} className="inline mr-2" />{closest.solution}</button></div>}
            {solutions.length > 0 && <details open><summary className="text-sm font-semibold cursor-pointer">Optimal solutions ({solutions.length})</summary>
              <p className="text-xs text-gray-400 my-2">Optimal means fewest moves for this target. A different optimal path is also valid.</p>
              <ul className="space-y-1 max-h-48 overflow-y-auto">{solutions.map((sol, i) => <li key={i} className={`flex items-center gap-2 rounded p-2 ${mode === "optimal" && solution === sol ? "bg-sky-500/15" : "bg-white/[0.03]"}`}>
                <span className="font-mono text-xs flex-1">{sol}</span><button className={buttonClass} aria-label={`Play optimal solution ${i + 1}`} onClick={() => playSolution(sol)}><Play size={13} /></button>
              </li>)}</ul>
            </details>}
          </div>
        </div>
      </div>
    </OverlayModal>
  );
}
