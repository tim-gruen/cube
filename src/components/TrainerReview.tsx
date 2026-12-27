/**
 * TrainerReview — one attempt at a trainer case, looked at afterwards (or, as
 * a preview, a solution from the position one is at).
 *
 * It answers one question: what should I have done instead, and where did mine
 * go another way? The verdict says it in a sentence, "Your moves" marks the
 * move, and the player below stands at the start of the answer. For the cross
 * that is the coach's (services/crossCoach): the solution the user's way was
 * closest to, or the easiest. For the rest: your own moves for as long as they
 * were right, then the shortest way on. Click any of your moves for the
 * shortest way on from there. Nothing plays by itself.
 *
 * The coach can take seconds on a busy machine. After COACH_WAIT_MS the review
 * goes ahead with what is known, and his solution is offered, not swapped in
 * under the user's eyes, when it comes.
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
import { type Frame, applyMoves, buildMask, parseAlg, transformMoves, view } from "@wodzik/cubecore/core";
import { useSmartCubeConnection } from "../hooks/useSmartCube";
import { heldAlg } from "../logic/frameView";
import { type ReviewSolution, continued, divergence, reviewContext, reviewSolutions, reviewSpans, reviewVerdict, solutionKey, spansInHand } from "../logic/trainerReview";
import { type CoachedSolution, canCoach, coachCross, compareWithCoached } from "../services/crossCoach";
import { cubecoreSolver } from "../services/cubecoreSolver";
import type { TrainerAttempt, TrainerMoveAnalysis } from "../types/trainer";
import { OverlayModal } from "./OverlayModal";
import { AttemptReplay } from "./player/AttemptReplay";
import { FollowOnCube } from "./player/FollowOnCube";
import { StepPlayer } from "./player/StepPlayer";
import { Named } from "./practice/Named";

export interface TrainerReviewRequest {
  attempt: TrainerAttempt;
  /** Open on this solution (as held). */
  solution?: string;
  /** Open on the best way on from this one of your moves. */
  moveIndex?: number;
  /** Open on the attempt as it was turned. */
  mine?: boolean;
  /** Solutions from the position one is at, no attempt to judge. */
  preview?: boolean;
}

const sentence = (reasons: readonly string[]) => {
  const s = reasons.join(", ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** How long the coach may keep the review waiting. */
const COACH_WAIT_MS = 1200;

interface TrainerReviewProps {
  request: TrainerReviewRequest;
  onClose: () => void;
  onRetry: (a: TrainerAttempt) => void;
  /** The coach's solutions for this case, if the page has them already (else asked for here, where there is a coach). */
  coached?: CoachedSolution[];
  /** Called on closing when the cube was turned in here: an attempt running underneath no longer matches it. */
  onCubeTurned?: () => void;
}

export function TrainerReview({ request, onClose, onRetry, coached: given, onCubeTurned }: TrainerReviewProps) {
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

  /** The best way on from the position before your move `index`, lettered as `held` (left out: as the attempt; null: none found). */
  const solveFrom = useCallback(
    async (index: number, held?: Pick<ReviewSolution, "frame" | "front">): Promise<ReviewSolution | null> => {
      if (!c?.stage) return null;
      const frame = held?.frame ?? c.frame;
      const state = applyMoves(c.state, spans.slice(0, index).map((s) => s.move).join(" "));
      const [best] = await cubecoreSolver().stageSolve(c.stage, state, { frame, limit: 1 });
      return best ? { ...continued(spans.map((s) => heldAlg(parseAlg(s.move), frame)), index, heldAlg(best, frame)), frame: held?.frame, front: held?.front } : null;
    },
    [c, spans]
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

  // The coach (cross only). late: the review went ahead without him.
  const [coached, setCoached] = useState<CoachedSolution[] | null>(given ?? null);
  const [coach, setCoach] = useState<"asked" | "used" | "late" | "none">(given ? "used" : c && canCoach(c.def.id) ? "asked" : "none");
  useEffect(() => {
    if (given || !c || !canCoach(c.def.id)) return;
    const abort = new AbortController();
    const late = setTimeout(() => setCoach((was) => (was === "asked" ? "late" : was)), COACH_WAIT_MS);
    coachCross(c.state, c.frame, { signal: abort.signal })
      .then((list) => {
        if (abort.signal.aborted) return;
        setCoached(list);
        setCoach((was) => (!list.length ? "none" : was === "asked" ? "used" : was));
      })
      .catch(() => !abort.signal.aborted && setCoach("none"));
    return () => {
      clearTimeout(late);
      abort.abort();
    };
  }, [given, c]);
  const comparison = useMemo(
    () => (coached?.length && c && !preview ? compareWithCoached(c.state, c.frame, attempt.moves.map((m) => m.move), coached) : null),
    [coached, c, preview, attempt]
  );

  const known = useMemo(() => reviewSolutions({ repaired, optimal }), [repaired, optimal]);
  const advised = useMemo(() => (coached?.length ? reviewSolutions({ coached, comparison, optimal: [] }) : []), [coached, comparison]);
  const solutions = coach === "used" ? advised : known;
  // "Instead of L (blue in front)": your moves are lettered as the sentence about them is, or L would be marked as an R.
  const told = coach === "used" && comparison && !comparison.right && comparison.divergedAt !== null ? advised[0] : undefined;
  const mineAsTold = useMemo(() => (told?.frame ? spans.map((s) => heldAlg(parseAlg(s.move), told.frame!)) : (c && spansInHand(attempt, spans, c.frame)) ?? own), [told, spans, own, c, attempt]);
  /** Chosen by hand (null: the best answer there is). */
  const [picked, setPicked] = useState<ReviewSolution | null>(() => (request.solution ? { tokens: request.solution.split(/\s+/).filter(Boolean) } : null));
  const [pickedMove, setPickedMove] = useState<number | null>(null);
  // Not another solution first and this one a moment later: the player would change under one's eyes.
  const wait = picked === null && coach !== "used" && (coach === "asked" || loading || (left !== null && !repaired && !unrepaired && !!c?.stage));
  const shown = picked ?? solutions[0] ?? null;
  const [mine, setMine] = useState(request.mine ?? false);
  const [following, setFollowing] = useState(false);

  const asked = useRef(0);
  const fromMove = async (index: number) => {
    const seq = ++asked.current;
    setPickedMove(index);
    setError(null);
    try {
      const s = await solveFrom(index, told);
      if (seq !== asked.current) return;
      if (!s) throw new Error();
      setMine(false);
      setPicked({ ...s, startAt: index });
    } catch {
      if (seq === asked.current) setError("No better way on was found from that turn.");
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

  // A solution may want another side in front: it is shown, lettered and followed held like that.
  const frame: Frame | null = shown?.frame ?? c?.frame ?? null;
  const setup = useMemo(() => (c && frame ? view(c.state, frame) : null), [c, frame]);
  const mask = useMemo(() => (c && frame ? buildMask(c.def.mask(c.variant, c.slots), frame) : null), [c, frame]);

  if (following && c && shown && frame) {
    // Asked "and from here?": on the cube, too, it starts there and not with the moves that led astray.
    const at = shown.startAt ?? 0;
    const lead = applyMoves(c.state, transformMoves(parseAlg(shown.tokens.slice(0, at).join(" ")), frame));
    return (
      <FollowOnCube
        caseState={lead}
        frame={frame}
        tokens={shown.tokens.slice(at)}
        steps={shown.steps?.filter((s) => s.to > at).map((s) => ({ ...s, from: Math.max(0, s.from - at), to: s.to - at }))}
        mask={mask}
        turnsSinceCase={[...(at > 0 || attempt.virtual ? [] : attempt.moves.map((m) => m.move)), ...captured.current]}
        onTurned={preview ? onCubeTurned : undefined}
        onClose={() => setFollowing(false)}
      />
    );
  }

  const verdict = reviewVerdict({ made: attempt.moveCount, fewest: preview ? (optimal[0]?.split(/\s+/).length ?? 0) * (attempt.optimalLength ? 1 : 0) : attempt.optimalLength, analysis: judged, spans, comparison: coach === "used" ? comparison : null, preview, gaveUp: attempt.isDNF });
  const others = [...(coach === "used" ? [] : advised), ...solutions].filter((s, i, all) => (!shown || solutionKey(s) !== solutionKey(shown)) && all.findIndex((o) => solutionKey(o) === solutionKey(s)) === i);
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
              <li key={solutionKey(o)} className="pl-2">
                <button type="button" className={`${row} text-[18px]`} onClick={() => pick(o)}>
                  {o.tokens.join(" ")}
                  {(o.front || !!o.reasons?.length) && <span className="block text-[15px] text-gray-400">{o.reasons?.length ? sentence(o.reasons) : `Hold ${o.front} in front`}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );

  return (
    <OverlayModal onClose={onClose} header={<h2 className="text-[22px] font-semibold leading-tight text-gray-100">{verdict.title}</h2>} className="w-[min(97vw,72rem)] h-full sm:h-auto" bodyClassName="flex flex-col">
      <div ref={body} tabIndex={-1} role="dialog" aria-modal="true" aria-label={preview ? "Solution" : "Review this attempt"} className="flex min-h-0 flex-1 flex-col text-gray-200 outline-none">
        {/* only this part scrolls: the main button stays in reach on a phone */}
        <div className="min-h-0 space-y-5 overflow-y-auto px-5 pb-1">
          {!preview && own.length > 0 && (
            <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
              {verdict.detail && <p className="text-[18px] text-gray-300">{verdict.detail}</p>}
              <div className="-ml-2 flex flex-wrap text-[22px]" role="group" aria-label="Your turns">
                {mineAsTold.map((m, i) => {
                  const bad = verdict.at === i;
                  const cls = `min-h-10 min-w-10 rounded-lg px-2 text-center ${bad ? "font-bold underline decoration-2 underline-offset-[6px]" : "text-gray-300"} ${pickedMove === i ? "bg-white/[0.12]" : ""}`;
                  const style = bad ? { color: "var(--insight-slow)" } : undefined;
                  return c?.stage ? (
                    <button key={i} type="button" className={`${cls} hover:bg-white/[0.08]`} style={style} aria-pressed={pickedMove === i} title={bad ? "Here you went another way. Show the shortest way from here" : "Show the shortest way from here"} aria-label={`Your turn ${i + 1}, ${m}${bad ? ", here you went another way" : ""}. Show the shortest way from here`} onClick={() => void fromMove(i)}>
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
              {shown.front && <p className="text-[22px] text-gray-100"><Named>{`Turn the whole cube first: ${shown.front} in front.`}</Named></p>}
              {/* the verdict has said why already, unless another one was picked */}
              {(picked || !verdict.detail) && !!shown.reasons?.length && <p className="text-[15px] text-gray-300"><Named>{sentence(shown.reasons)}</Named></p>}
              <StepPlayer setup={setup} tokens={shown.tokens} steps={shown.steps} mask={mask} startAt={shown.startAt} options={options} />
              {coach === "late" && advised.length > 0 && !picked && (
                <button
                  type="button"
                  className="-ml-2 min-h-10 rounded-lg px-2 text-[18px] font-semibold text-gray-100 underline underline-offset-4 hover:bg-white/[0.08]"
                  onClick={() => setCoach("used")}
                >
                  Show the easiest solution
                </button>
              )}
            </div>
          ) : (
            c && <AttemptReplay attempt={attempt} mask={mask} />
          )}
        </div>
        <div className="mt-auto shrink-0 px-5 pb-5 pt-4 empty:pt-0">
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
      </div>
    </OverlayModal>
  );
}
