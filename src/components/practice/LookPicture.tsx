/**
 * Where to look, from above with the front at the bottom (logic/practice/lookAt):
 * what comes first is numbered 1. It stands beside the cue in the place of the
 * exercise's symbol, and says it before the sentence is read.
 */

import { type LookAt, SLOT_AT } from "../../logic/practice/lookAt";
import { stageGroupShades } from "../stageGroups";

const SLOTS: number[] = Object.values(SLOT_AT);
const isTop = (i: number) => i % 5 > 0 && i % 5 < 4 && i > 4 && i < 20;
/** On the front or the right side, as the cues ask. */
const sideStep = (step: readonly number[]) => step.every((i) => !SLOTS.includes(i) && !isTop(i));

export function LookPicture({ look, size = 84, className = "" }: { look: LookAt; size?: number; className?: string }) {
  const [, light] = stageGroupShades(look.stage);
  const many = look.steps.length > 1;
  const lit = new Map(look.steps.flatMap((s, k) => s.map((i) => [i, k] as const)));
  const slots = [...lit.keys()].some((i) => SLOTS.includes(i));
  const sides = [...lit.keys()].some((i) => !SLOTS.includes(i) && !isTop(i));
  // a side's stickers are flat from above, the slots are whole
  const at = (n: number) => (n === 0 ? 0 : n === 4 ? 44 : 11 + (n - 1) * 11);
  const pad = slots ? 0 : sides ? 3 : 10;
  const view = 54 - 2 * pad + (sides && many ? 13 : 0);
  return (
    <svg aria-hidden data-look={look.steps.map((s) => s.join(",")).join(" ")} viewBox={`${pad} ${pad} ${view} ${view}`} style={{ width: size, height: size }} className={`shrink-0 text-gray-300 ${className}`}>
      {Array.from({ length: 25 }, (_, i) => {
        const slot = SLOTS.includes(i);
        if (slot ? !slots : !isTop(i) && !sides) return null;
        const [c, r] = [i % 5, Math.floor(i / 5)];
        const flatX = !slot && (c === 0 || c === 4);
        const flatY = !slot && (r === 0 || r === 4);
        const box = { x: at(c) + (flatX && c === 0 ? 3 : 0), y: at(r) + (flatY && r === 0 ? 3 : 0), width: flatX ? 7 : 10, height: flatY ? 7 : 10 };
        const step = lit.get(i);
        // a number is on the middle one of a group, else on each
        const number = many && step !== undefined && !flatX && !flatY && (look.steps[step].length < 9 || i === 12);
        return (
          <g key={i}>
            <rect {...box} rx={1.8} fill={step === undefined ? "currentColor" : light} opacity={step === undefined ? 0.2 : 1 - step * 0.25} />
            {number && (
              <text x={box.x + 5} y={box.y + 8} textAnchor="middle" fontSize={8.5} fontWeight={700} fill="#16181b">
                {step + 1}
              </text>
            )}
          </g>
        );
      })}
      {/* the stickers of a side are too flat for a number: it stands beside the side */}
      {many &&
        look.steps.map((step, k) => {
          if (!sideStep(step)) return null;
          const right = step.every((i) => i % 5 === 4);
          return (
            <text key={k} x={right ? 59 : 27} y={right ? 30.5 : 62} textAnchor="middle" fontSize={11} fontWeight={700} fill="currentColor">
              {k + 1}
            </text>
          );
        })}
    </svg>
  );
}
