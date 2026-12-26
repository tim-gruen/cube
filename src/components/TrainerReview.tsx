/**
 * TrainerReview — one attempt at a trainer case, looked at afterwards (or, as
 * a preview, a solution from the position one is at).
 *
 * It answers one question: what should I have done instead, and where did mine
 * go another way? The verdict says it in a sentence, "Your moves" marks the
 * move, and the player below stands at the start of the answer — your own
 * moves for as long as they were right, then the best way on. Click any other
 * of your moves for the best way on from there. Nothing plays by itself.
 *
 * One main button: "Follow on my cube" (FollowOnCube). Everything else (the
 * attempt as it was turned, the other solutions, the case again) is in the
 * player's Options.
 *
 * While an attempt is reviewed the cube is taken over (useSmartCube
 * captureMoves): turning along must not start the next one. In a preview it is
 * not: there, turning is the attempt.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyMoves, buildMask, parseAlg, transformMoves, view } from "@wodzik/cubecore/core";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { heldAlg } from "../logic/frameView";
import { type CoachedSolution, type ReviewSolution, continued, divergence, reviewContext, reviewSolutions, reviewSpans, reviewVerdict } from "../logic/trainerReview";
import { cubecoreSolver } from "../services/cubecoreSolver";
import type { TrainerAttempt, TrainerMoveAnalysis } from "../types/trainer";
import { OverlayModal } from "./OverlayModal";
import { AttemptReplay } from "./player/AttemptReplay";
import { FollowOnCube } from "./player/FollowOnCube";
import { StepPlayer } from "./player/StepPlayer";

export interface TrainerReviewRequest {
  attempt: TrainerAttempt;
  /** Open on this solution (as held). */
  solution?: string;
  /** Open on the best way on from this one of your moves. */
  moveIndex?: number;
  /** Solutions from the position one is at, no attempt to judge. */
  preview?: boolean;
}

interface TrainerReviewProps {
  request: TrainerReviewRequest;
  onClose: () => void;
  onRetry: (a: TrainerAttempt) => void;
  /** The coach's solutions for this case (services/crossCoach), easiest to turn first. Without them: the shortest ones. */
  coached?: CoachedSolution[];
  /** Called on closing when the cube was turned in here: an attempt running underneath no longer matches it. */
  onCubeTurned?: () => void;
}

export function TrainerReview({ request, onClose, onRetry, coached, onCubeTurned }: TrainerReviewProps) {
  const { attempt, preview = false } = request;
  const context = useMemo(() => {
    try {
      return { value: reviewContext(attempt), error: null };
    } catch (error) {
      return { value: null, error: (error as Error).message };
    }
  }, [attempt]);
  const c = context.value;
  const cube = useSmartCubeConnection();

  const spans = useMemo(() => reviewSpans(attempt), [attempt]);
  /** Your moves as held, runs together (R R: R2) — also when no distances are known for them. */
  const own = useMemo(() => (c ? spans.map((s) => heldAlg(parseAlg(s.move), c.frame)) : []), [spans, c]);
  const [analysis, setAnalysis] = useState<TrainerMoveAnalysis[]>(attempt.moveAnalysis ?? []);
  const [optimal, setOptimal] = useState<string[]>(attempt.optimalSolutions ?? []);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(context.error);

  // Older attempts were saved without their distances and solutions.
  useEffect(() => {
    if (!c?.stage || (attempt.moveAnalysis && attempt.optimalSolutions)) return;
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const solver = cubecoreSolver();
      if (!attempt.optimalSolutions) {
        const found = await solver.stageSolve(c.stage!, c.state, { frame: c.frame, all: true, limit: 8 });
        if (!cancelled) setOptimal(found.map((s) => heldAlg(s, c.frame)));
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
    })()
      .catch(() => !cancelled && setError("The solutions for this case could not be worked out. You can still watch your attempt."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [attempt, c, spans]);

  // Slices count as one move in the Roux steps but arrive as two turns: the first half of an M would look wrong.
  const judged = !preview && !c?.def.stm && analysis.length === own.length ? analysis : [];
  const left = divergence(judged);

  /** The best way on from the position before your move `index` (null: none found). */
  const solveFrom = useCallback(
    async (index: number): Promise<ReviewSolution | null> => {
      if (!c?.stage) return null;
      const state = applyMoves(c.state, attempt.moves.slice(0, spans[index].first).map((m) => m.move).join(" "));
      const [best] = await cubecoreSolver().stageSolve(c.stage, state, { frame: c.frame, limit: 1 });
      return best ? continued(own, index, heldAlg(best, c.frame)) : null;
    },
    [attempt, c, own, spans]
  );

  /** Yours, put right where it left the shortest way. */
  const [repaired, setRepaired] = useState<ReviewSolution | null>(null);
  const [unrepaired, setUnrepaired] = useState(false);
  useEffect(() => {
    if (left === null) return;
    let cancelled = false;
    void solveFrom(left)
      .then((s) => !cancelled && (s ? setRepaired(s) : setUnrepaired(true)))
      .catch(() => !cancelled && setUnrepaired(true)); // the other solutions are still there
    return () => {
      cancelled = true;
    };
  }, [left, solveFrom]);

  const solutions = useMemo(() => reviewSolutions({ coached, repaired, optimal }), [coached, repaired, optimal]);
  /** Chosen by hand (null: the best answer there is). */
  const [picked, setPicked] = useState<ReviewSolution | null>(() => (request.solution ? { tokens: request.solution.split(/\s+/).filter(Boolean) } : null));
  const [pickedMove, setPickedMove] = useState<number | null>(null);
  // Not another solution first and this one a moment later: the player would change under one's eyes.
  const wait = picked === null && !coached?.length && (loading || (left !== null && !repaired && !unrepaired && !!c?.stage));
  const shown = picked ?? solutions[0] ?? null;
  const [mine, setMine] = useState(false);
  const [following, setFollowing] = useState(false);

  const asked = useRef(0);
  const fromMove = async (index: number) => {
    const seq = ++asked.current;
    setPickedMove(index);
    setError(null);
    try {
      const s = await solveFrom(index);
      if (seq !== asked.current) return;
      if (!s) throw new Error();
      setMine(false);
      setPicked({ ...s, startAt: index });
    } catch {
      if (seq === asked.current) setError("No better way on was found from that move.");
    }
  };
  const pick = (s: ReviewSolution | null) => {
    asked.current++;
    setPickedMove(null);
    setPicked(s);
    setMine(false);
  };
  useEffect(() => {
    if (request.moveIndex !== undefined && spans[request.moveIndex]) void fromMove(request.moveIndex);
    return () => {
      asked.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reviewing an attempt: turns of the cube are nobody's (see above).
  const turned = useRef(onCubeTurned);
  turned.current = onCubeTurned;
  const captureMoves = cube?.captureMoves;
  const captured = useRef<string[]>([]);
  useEffect(() => {
    if (preview || !captureMoves) return;
    const release = captureMoves((move) => captured.current.push(move));
    return () => {
      if (release()) turned.current?.();
    };
  }, [preview, captureMoves]);

  // Focus: into the dialog, round and round in it, and back.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    body.current?.focus({ preventScroll: true });
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !body.current) return;
      const shell = body.current.parentElement?.parentElement;
      const targets = [...(shell?.querySelectorAll<HTMLElement>("button:not(:disabled), select, summary") ?? [])].filter((el) => el.offsetParent !== null);
      const last = targets[targets.length - 1];
      if (!last) return;
      const at = document.activeElement;
      if (e.shiftKey && (at === targets[0] || at === body.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        targets[0].focus();
      }
    };
    window.addEventListener("keydown", trap);
    return () => {
      window.removeEventListener("keydown", trap);
      previous?.focus();
    };
  }, []);

  const setup = useMemo(() => (c ? view(c.state, c.frame) : null), [c]);
  const mask = useMemo(() => (c ? buildMask(c.def.mask(c.variant, c.slots), c.frame) : null), [c]);

  if (following && c && shown) {
    // Asked "and from here?": on the cube, too, it starts there and not with the moves that led astray.
    const at = shown.startAt ?? 0;
    const lead = applyMoves(c.state, transformMoves(parseAlg(shown.tokens.slice(0, at).join(" ")), c.frame));
    return (
      <FollowOnCube
        caseState={lead}
        frame={c.frame}
        tokens={shown.tokens.slice(at)}
        steps={shown.steps?.filter((s) => s.to > at).map((s) => ({ ...s, from: Math.max(0, s.from - at), to: s.to - at }))}
        mask={mask}
        turnsSinceCase={[...(at > 0 || attempt.virtual ? [] : attempt.moves.map((m) => m.move)), ...captured.current]}
        onTurned={preview ? onCubeTurned : undefined}
        onClose={() => setFollowing(false)}
      />
    );
  }

  const verdict = reviewVerdict({ made: attempt.moveCount, fewest: preview ? (optimal[0]?.split(/\s+/).length ?? 0) * (attempt.optimalLength ? 1 : 0) : attempt.optimalLength, analysis: judged, preview });
  const others = solutions.filter((s) => s !== shown && s.tokens.join(" ") !== shown?.tokens.join(" "));
  const primary = "h-14 rounded-xl bg-gray-100 px-7 text-[18px] font-semibold text-gray-950 hover:bg-white disabled:opacity-35";
  const row = "-ml-2 block min-h-10 rounded-lg px-2 text-left hover:bg-white/[0.08]";
  const retry = (
    <button
      type="button"
      className={row}
      onClick={() => {
        onClose();
        onRetry(attempt);
      }}
    >
      Retry this case
    </button>
  );
  const options = (
    <>
      {!preview && (
        <button type="button" className={row} onClick={() => setMine(true)}>
          Replay my attempt
        </button>
      )}
      {!preview && retry}
      {others.length > 0 && (
        <div className="pt-1">
          <p className="text-gray-400">Other solutions</p>
          <ul className="max-h-52 overflow-y-auto">
            {others.map((o) => (
              <li key={o.tokens.join(" ")} className="pl-2">
                <button type="button" className={`${row} text-[18px]`} onClick={() => pick(o)}>
                  {o.tokens.join(" ")}
                  {!!o.reasons?.length && <span className="block text-[15px] text-gray-400">{o.reasons.join(", ")}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );

  return (
    <OverlayModal onClose={onClose} header={<h2 className="text-[22px] font-semibold leading-tight text-gray-100">{verdict.title}</h2>} className="w-[min(97vw,72rem)] h-full sm:h-auto" bodyClassName="overflow-y-auto px-5 pb-5">
      <div ref={body} tabIndex={-1} role="dialog" aria-modal="true" aria-label={preview ? "Solution" : "Review this attempt"} className="space-y-5 text-gray-200 outline-none">
        {!preview && own.length > 0 && (
          <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
            {verdict.detail && <p className="text-[18px] text-gray-300">{verdict.detail}</p>}
            <div className="-ml-2 flex flex-wrap text-[22px]" role="group" aria-label="Your moves">
              {own.map((m, i) => {
                const bad = !!judged[i]?.wasted;
                const cls = `min-h-10 min-w-10 rounded-lg px-2 text-center ${bad ? "font-bold underline decoration-2 underline-offset-[6px]" : "text-gray-300"} ${pickedMove === i ? "bg-white/[0.12]" : ""}`;
                const style = bad ? { color: "var(--insight-slow)" } : undefined;
                return c?.stage ? (
                  <button key={i} type="button" className={`${cls} hover:bg-white/[0.08]`} style={style} aria-pressed={pickedMove === i} title={bad ? "Brought it no closer. Show a better way from here" : "Show the best way from here"} aria-label={`Your move ${i + 1}, ${m}${bad ? ", brought it no closer" : ""}. Show the best way from here`} onClick={() => void fromMove(i)}>
                    {m}
                  </button>
                ) : (
                  <span key={i} className={`${cls} py-1`} style={style}>
                    {m}
                  </span>
                );
              })}
            </div>
          </div>
        )}
        {error && (
          <p role="status" className="text-[15px]" style={{ color: "var(--insight-slow)" }}>
            {error}
          </p>
        )}
        {mine && c ? (
          <AttemptReplay attempt={attempt} mask={mask} />
        ) : wait ? (
          <p role="status" className="py-24 text-[18px] text-gray-400">
            Working out the solution
          </p>
        ) : shown && setup ? (
          <div className="space-y-2">
            {!!shown.reasons?.length && <p className="text-[15px] text-gray-300">{shown.reasons.join(", ")}</p>}
            <StepPlayer setup={setup} tokens={shown.tokens} steps={shown.steps} mask={mask} startAt={shown.startAt} options={options} />
          </div>
        ) : (
          c && <AttemptReplay attempt={attempt} mask={mask} />
        )}
        {mine ? (
          <button type="button" className={primary} onClick={() => setMine(false)}>
            Back to the solution
          </button>
        ) : shown || wait ? (
          cube?.session && (
            <button type="button" className={primary} disabled={wait} onClick={() => setFollowing(true)}>
              Follow on my cube
            </button>
          )
        ) : (
          c && retry
        )}
      </div>
    </OverlayModal>
  );
}
