# Spec addendum — F2L pair mistakes, algorithm mistakes, AUF time

Status: ready to implement on top of v1 (`03-spec.md`). Changes sections 3.1, 4.2, 4.3, 4.4, 4.5, 4.8, 4.10, 5.2, 5.3 and 7. Folds in two findings of `04-review-ux.md` (**M3** move letters, **M4** top-layer turn and return) and touches code-review **S3** (the cache depends on the algorithm sets) and UX **S8** (Show me on a broken algorithm).

Everything here is Tier 1: replay with `applyMove`, checks on `view(state, frame)`, case recognisers and algorithm texts. No solver, no `planPairs`, no xcross tables.

Prototype and validation scripts (bun, cwd = worktree): `C:\Users\gruen\AppData\Local\Temp\claude\s\412117335746\scratchpad\v3\` — `proto.ts` (slot contents), `f2ldetect.ts` (pair mistakes), `prefix.ts` + `llclassify.ts` (algorithm classifier), `facts3.ts` (whole v2 partition over the 18 solves, with invariants), `synth*.ts` (the synthetic fixtures of 10.2), `perf.ts`. They are a prototype; the code below is the normative description.

---

## 0. Decisions in one table

| Question | Decision |
|---|---|
| How to tell an "inserted" pair from pieces passing through a slot | Both pieces of the pair **enter the slot with one move of that slot's faces**, coming from outside it, and the state **settles**: a pause ≥ 400 ms, a pair boundary, or ≥ 4 more moves with the pieces still there. Pieces passing through during a trigger never settle (every real pass-through in the 18 solves lasts 1–2 moves with gaps under 300 ms). |
| Misslot kinds | `misslot`: a correctly built pair (cross colour down, side colours matching each other) in another pair's slot. `twisted`: both pieces in their own slot, not solved (corner twisted and/or edge flipped). `pairBroken`: a solved pair taken apart and not restored within 3 moves (with a pause ≥ 400 ms inside, or ≥ 6 moves). |
| Cost of a pair mistake | From the move that put the pair in until the move that first took it out again. If another pair was completed in between (the wrong pair was **parked**), only from that pair's completion until the extraction. Broken pair: from the move that gained something (or the breaking move) until the pair is solved again. |
| Stage boundaries | Not affected. The tracker only moves forward (`MethodTracker.advance`: `stageIndex++` only), so f2l-n = "n pairs solved for the first time". A misslot never counts as solved; a broken pair lowers the count but cannot remove a boundary. The affected unit is longer, and its F2L case may be named for the wrong pair. |
| Per-pair baselines | A unit that contains a pair mistake gets `pairMistake: true` and is left out of the **unit** baselines (`units[f2l-n]`). Group, idle and case baselines keep it (its mistake time is in `mistakeMs`, as for undos). |
| Wrong algorithm in OLL / PLL | New classifier over units whose moves did not end in their own case's algorithm, **or** did after a false start. Results: `misrecognition` (a complete algorithm of another case, in the user's set, before the first clean state), `execution` (diverged from the case's own algorithm at step n: expected vs played), `twoLook` (not a mistake), `unknown`. It refines `broken` and adds `mistake:alg` below the broken threshold. |
| Small recoverable messes | **Undone sequences**: any span of moves inside one unit that cancels completely (`R U U' R'`, `D' U U' D`). This generalises the adjacent undo. Reliable by construction: the moves literally take themselves back. |
| Messed-up F2L algorithms | **Left out.** On the real data, 32 of the 72 pairs are done "own way". Their moves match a prefix of the case's algorithm for 1–7 moves and then diverge, which is intuitive F2L, not a slip. The visible outcomes (misslot, twisted pair, broken pair, undone sequences) are covered. |
| M4 (top-layer `U … U'` in cross / F2L) | Not a mistake unless the closing gap is under **250 ms** (a misturn). Otherwise it is searching; its time stays in `cross_pause` / `f2l_between` / `f2l_inside`. Applies only in cross and F2L units; in OLL / PLL a top-layer `X X'` is part of the AUF fumble rule or an undo. |
| M3 (letters) | Every move name in verdict texts is a **held letter**: `heldLetter(frameForBottom(crossFace), raw)` (the cross face is D, the last layer U). `heldTokens` still win when rotations were recorded. One helper, `heldName(rec, boundaries)`, is the default `nameOf`. The classifier compares held letters too. |
| Pre-AUF time | New idle category **`auf`** (the waiting parts of the AUF gaps, taken out of `ll_inside` and, for a PLL skip, out of `pll_recog`). It is a re-labelling of waits, so the sum invariant holds unchanged. The unit partition becomes `look + auf + pause + turn + mistake = total`. |
| AUF verdict | `auf:oll`, `auf:pll`, `auf:end`; the measure is the unit's **AUF cost** = AUF waits + its AUF fumble ms; ✗ when cost − usual ≥ max(400, 2 × MAD), n ≥ 5, and no `mistake:auf` item is shown for that unit. |
| Cache | `INSIGHTS_VERSION` 1 → **2**. The store header gets `algs: <fingerprint>` (code review S3), because `done`, `broken` and the classifier read the user's algorithm sets. |

---

## 1. Shared pieces

### 1.1 One replay per solve

`computeFacts` already replays the solve inside `solveCases` (only at stage boundaries). Add one full replay, shared by the new detections:

```ts
// facts.ts (internal)
states[0] = applyMoves(solvedState(), rec.scramble)
states[i + 1] = applyMove(states[i], parsed(rec.moves[i].move))     // parsed: module Map cache, as moveOf in solveCases
frame = frameForBottom(crossFace)      // crossFace = detail of the cross boundary; no cross → no new detections
V(i) = view(states[i], frame)          // lazily, cached per i
```

This costs 0.3 ms for 81 moves. `crossFrame()` in `solveCases` checks that the named face really has a cross. Reuse that rule: if `checks.crossSolved(V(crossBoundary + 1))` is false, skip the F2L detections (as `solveCases` returns `{}`).

### 1.2 Held letters (M3)

```ts
// src/logic/insights/held.ts (new, pure)
export function heldLetter(frame: Frame, raw: string): string        // moved from solveCases (export it there or move it here; same body)
export function heldName(rec: InsightRecord, boundaries): (rawIndex: number) => string
  // rec.heldTokens present (rotations recorded) → that token, as today
  // else crossFace known → heldLetter(frameForBottom(crossFace), rec.moves[i].move)
  // else rec.moves[i].move
```

- `buildVerdict`'s default `nameOf` becomes `heldName(rec, boundaries)` instead of the raw move. The modal passes the same function.
- The scorecard's open row and Solve moves use it. Add the caption "Lettered with the cross on the bottom." next to Solve moves, as M3 asks.
- **Everything in facts that compares faces uses the raw letters plus `topFace = OPPOSITE_FACE[crossFace]`**, as today. Only texts and the algorithm comparison (2.2) use held letters. The prototype's AUF evidence for solve 9 reads `U' U U` (raw `D' D D`).

### 1.3 Types (`types.ts`)

```ts
export const INSIGHTS_VERSION = 2;

export type IdleCategory = /* v1 */ … | "auf";                      // + "auf"; IDLE_CATEGORIES gets "auf" after "pll_recog"

export interface UnitFacts {
  …v1…
  aufMs: number;               // waiting parts of this unit's AUF gaps (0 for cross / F2L / other methods); part of the partition
  auf?: { turns: number; spanMs: number; costMs: number; post?: { turns: number; spanMs: number; costMs: number } };
                               // OLL / PLL only, when the unit had a leading top-layer run (post: PLL's final AUF)
  case?: { kind; name; slot?; subgroup?; done: boolean | null; setup?: number };   // + setup: CaseExecution.setup when done
  pairMistake?: true;          // contains a misslot / twisted / broken pair (left out of units[] baselines)
  alg?: AlgIssue;              // OLL / PLL: what the classifier found (2.2)
}
// invariant per unit: lookMs + aufMs + pauseMs + turnMs + mistakeMs == totalMs

export type AlgIssue =
  | { kind: "misrecognition"; did: string; was: string; atMove: number; cleanAt: number; finalCase?: string }
  | { kind: "execution"; alg: string; step: number; expected: string; played: string; atMove: number; finalCase?: string; restart?: true }
  | { kind: "twoLook"; did: string; cleanAt: number }
  | { kind: "unknown"; atMove: number };

export interface Mistake {
  kind: "undo" | "auf" | "broken" | "alg" | "misslot" | "twisted" | "pairBroken";
  unit: string;
  fromMove: number; toMove: number; fromMs: number; toMs: number; ms: number;
  pair?: Slot; slot?: Slot;     // pair mistakes: canonical slots (cross on D), as checks.Slot
  parked?: true;                // pair mistake left while another pair was completed
  twist?: { corner: boolean; edge: boolean };   // twisted: which piece is misoriented
  top?: true;                   // undo made of top-layer turns only (a misturn, closing gap < 250 ms)
}

export interface Baselines {
  …v1…
  auf: Record<"oll" | "pll" | "end", Stat>;    // AUF cost per unit (2.3); "end" = PLL's final AUF
}
export type Metric = "totalMs" | "lookMs" | "aufMs" | "pauseMs" | "turnMs" | "moves";   // + aufMs

export type DrillTarget =
  | { type: "trainer"; trainer: "cross" | "f2l" | "oll" | "pll"; stage: string; caseName?: string; slot?: Slot }   // + slot
  | { type: "drill"; kind: string; name: string; subgroup?: string };
```

New constants:

| Constant | Value | Used by |
|---|---|---|
| `SETTLE_MS` | 400 | a pair placement counts as settled after a pause this long; a lasting break needs one inside it |
| `DWELL_MOVES` | 4 | …or after this many more moves with the pieces still there |
| `BREAK_GRACE_MOVES` | 3 | a pair restored within this many moves was only passing through a trigger |
| `BREAK_LONG_MOVES` | 6 | a break this long counts even without a pause |
| `TOP_MISTURN_MS` | 250 | a top-layer `X … X'` in cross / F2L is an undo only below this closing gap (M4) |
| `MIN_PAIR_MS` | 500 | Σ pair-mistake ms for a ✗ |
| `MIN_ALG_MS` | 500 | Σ algorithm-mistake ms (not broken) for a ✗ |
| `MIN_AUF_MS` | 400 (exists) | also the floor of the `auf:*` items |

### 1.4 Store

`nact_solve_insights` → `{ v: 2, stages, algs, facts }`. `algs` = a 32-bit FNV-1a hash of `JSON.stringify` of the OLL, PLL, F2L and Advanced F2L groups' `algList` (`id`, `alg` only), computed by `insightStore` on load. If `v`, `stages` or `algs` differs, the whole store is dropped. That follows the v1 rule and fixes code review S3. Recomputing all 18 solves in the background costs about 0.25 s of idle time.

### 1.5 Precedence (replaces 4.3's list)

**broken / alg > pair mistake > AUF fumble > undone sequence > normal.** Each rule marks gaps `"all"` (or `"turn"` for the opening move of an undo). A lower rule whose gaps (beyond its own first) are already marked is dropped, as the v1 undo rule does. Order of evaluation:

1. Algorithm classifier (2.2) on OLL / PLL; `broken` (v1 thresholds) keeps its flag and its exclusion from baselines. When the classifier names a span, that span replaces "every gap after the first".
2. Pair mistakes (2.1), F2L units only.
3. AUF fumble (v1 rule 2, unchanged; not on broken units).
4. Undone sequences (2.2.4) with the M4 rule.

---

## 2. The detections

### 2.1 F2L pair mistakes

#### 2.1.1 Slot contents

Canonical slots (cross on D): `FR` corner at (1,−1,1), edge at (1,0,1); `FL` (−1,−1,1)/(−1,0,1); `BL` (−1,−1,−1)/(−1,0,−1); `BR` (1,−1,−1)/(1,0,−1); sides `FR: F,R · FL: F,L · BL: B,L · BR: B,R`. Facelets come from `checks.cubieAt` and `checks.faceletOn` once, at module load.

```
slotContents(v):            // v = V(i)
  D = centerColor(v,"D"); for each slot q with sides (a,b):
    cornerColours = {colorAt(v, cD), colorAt(v, cA), colorAt(v, cB)}  → pairOf(corner) = slot p whose {D, centre(p.a), centre(p.b)} equals it, else null
    edgeColours   = {colorAt(v, eA), colorAt(v, eB)}                  → pairOf(edge)   = slot p whose {centre(p.a), centre(p.b)} equals it, else null
    formed  = colorAt(cA) == colorAt(eA) && colorAt(cB) == colorAt(eB)   // corner and edge stuck together as a block
    downOk  = colorAt(cD) == D                                            // cross colour faces down
  return { corner: pairOf(corner), edge: pairOf(edge), formed, downOk } per slot
solved(i) = new Set(checks.solvedPairs(V(i)))
```

Compute this for states `crossEnd + 1 … f2l4End + 1` (state index = moves done). 0.4 ms per solve including the replay.

#### 2.1.2 Misslot and twisted pair

```
in(i, p, q)   = SC[i][q].corner == p && SC[i][q].edge == p
cond(i, p, q) = in(i, p, q) && (p == q ? !solved(i).has(q)                     // twisted: own slot, not solved
                                       : SC[i][q].formed && SC[i][q].downOk)   // misslot: a built pair, wrong slot
reported = {}
for m in crossEnd+1 … f2l4End:                      // raw move m; state after it = m+1
  for each slot q, pair p not in reported:
    if !cond(m+1, p, q) or cond(m, p, q): continue
    if heldLetter(m)[0] not in sides(q): continue    // the move turned a face of q
    if SC[m][q].corner == p or SC[m][q].edge == p: continue   // both pieces entered together
    e = m; while e+1 ≤ f2l4End and cond(e+2, p, q): e++        // the episode: states m+1 … e+1
    settled = ∃ i in m … e: i is an f2l-n boundary moveIndex, or gap(i+1) ≥ SETTLE_MS
              or (e − m) ≥ DWELL_MOVES
    if !settled: continue
    x = min(e + 1, (first move after m with p solved) ?? f2l4End)   // first exit: the extraction
    parked = ∃ f2l boundary b with m ≤ b < x
    from = parked ? max such b : m
    mistake { kind: p==q ? "twisted" : "misslot", pair: p, slot: q, fromMove: from, toMove: x,
              ms = t[x] − t[from], parked?, twist (twisted: corner = !downOk, edge = colorAt(eA) != centre(q.a)) }
    gaps from+1 … x → "all";  reported.add(p)
```

- Since facts version 9 (`pairMistakes.ts`): not reported when p lay in q from the start; when a twisted pair was parked; when the insert took a piece of the next pair out of q, p was not built before it, and no look of 0.8 s followed. Parked: `from = x − 1`, only the take-out. Solves 2 and 16 below have no pair mistake any more.
- One report per pair per solve: the first qualifying episode. If the same pair goes back into the wrong slot later, that is not added. This is conservative; solve 7 below shows it.
- `unit` = the unit that contains `x`. That unit, and the unit that contains `m` if it is a different one, get `pairMistake: true`.

#### 2.1.3 Broken pair

```
for b in crossEnd+1 … f2l4End, for p in solved(b) (state before move b):
  if solved(b+1).has(p): continue
  rm = first move ≥ b+1 with solved(rm+1).has(p)   (always exists by f2l-4)
  if rm − b ≤ BREAK_GRACE_MOVES: continue                         // a trigger through a solved slot (R U R' next to it)
  if rm − b < BREAK_LONG_MOVES and max gap(b+1 … rm) < SETTLE_MS: continue
  gm = first i in b … rm−1 with |solved(i+1)| ≥ |solved(b)|, else b      // the insert that broke it gained a pair: count from there
  mistake { kind: "pairBroken", pair: p, slot: p, fromMove: gm, toMove: rm, ms = t[rm] − t[gm] }
  gaps gm+1 … rm → "all" (only those not yet marked; drop it if any is marked)
```

On the real data every break of a solved pair are restored after 2 or 3 moves (R U R′ beside a solved BR, F U′ F′ beside a solved FR…), and their largest inside gap is 401 ms. None is reported.

#### 2.1.4 Interaction

- **Boundaries**: see section 0. The unit grows; `solveCases` may name the wrong pair's case for a unit with a broken pair. That is acceptable: `pairMistake` keeps it out of the unit baseline.
- **Undo**: a misturned undo inside the span is absorbed (solve 7: the `U' U` at 17–18 is inside the misslot).
- **M4**: top-layer searching inside the span is part of the mistake. Outside it, it is waiting.

#### 2.1.5 Verdict item `mistake:pair`

| Field | Value |
|---|---|
| condition | Σ ms of `misslot` / `twisted` / `pairBroken` ≥ `MIN_PAIR_MS` (500); no baseline needed |
| `ms` | that sum |
| confidence | `medium` |
| text from | the costliest one |
| title | misslot: `Pair {P} went into slot {Q}` · twisted: `Pair {P} went in {twisted | flipped | twisted and flipped}` · broken: `Pair {P} broken by the next insert` |
| evidence | misslot / twisted, not parked: `At {nameOf(m)} (move {m+1}) — out again {sec(ms)} s later at {nameOf(x)}.` · parked: `At {nameOf(m)} (move {m+1}). You finished {n} other pair{s} first; taking it out cost {sec(ms)} s.` · broken: `{nameOf(b)} took it apart; solved again {sec(ms)} s later at {nameOf(rm)}.` · plus `[ {k} pair mistakes, {sec(sum)} s in all.]` |
| phrase | `{d} s lost to a misslotted pair` / `… to a twisted pair` / `… to a broken pair` |
| replay | `{ fromMs: t[m] − min(gap(m),300), toMs: t[x], fromMove: m, toMove: x }` (from the placing move, also when parked) |
| drill | `{ type: "trainer", trainer: "f2l", stage: <unit that contains m>, slot: P }` → `resolveDrill`: `stageStartOf(record, unit)` and `openTrainer({ type: "f2l", variant: "free", slots: [P], bottom: face, virtual: false, caseState: start })`, label `Train · pair {P} from here`. The slots are canonical, as the trainer's `slots` are for `bottom`. |

Slot names in texts are held names: canonical `FR` = front-right with the cross down. That is what the user sees, so it is right as is.

### 2.2 Algorithm mistakes

#### 2.2.1 When the classifier runs

For CFOP units `oll` and `pll` with a real case (not `skip` / `other`):
- `case.done === false` (no algorithm of the case as the ending), **or**
- `case.done === true` and `case.setup > k`, where k = the leading top-layer run. The algorithm was done in the end, but after a false start. Store `setup` from `CaseExecution.setup` in `UnitFacts.case.setup`.

Units with `done === true` and `setup ≤ k` are clean (35 of the 36 last-layer units in the export). Slips inside them are left to undone sequences.

Notation: `s = startMove`, `e` = the moveIndex of the unit's **stage** boundary (`oll`, or `pll`, without the AUF stage), k = the leading run of raw moves on `topFace`, `a = s + k`. `H[i] = heldLetter(frame, rec.moves[i].move)`.

#### 2.2.2 Comparison helper (`algCompare.ts`, new, pure)

```
reduceGroups(moves): Group[]        // stack reduction by axis: consecutive turns on one axis form a group
                                    // {axis, net per face mod 4, from, to}; a group that nets to nothing is popped
variants(kind, name): per algList entry v: turns[y] = toFaceTurns(v.alg).moves relabelled by y^k (F→L→B→R→F), k = 0..3
                    // module cache per kind|name (toFaceTurns once per variant: ~1–3 ms per case, cold)
compare(kind, name, H[from..to]):   // best over variants × 4 angles
  R = reduceGroups(H), A = reduceGroups(turns[y]); skip leading groups that are only U on both sides
  walk the raw moves one by one, keeping reduceGroups of the prefix; the prefix "fits" while its groups equal
  A's leading groups, the last one possibly a part (a quarter of a half turn: L' while L2 is due)
  d = the first raw index after which the prefix no longer fits; if the last fitting group was a part,
      d = that group's first raw index and played = that part ("L'"), else played = the group at d
  result { vi, y, matched (groups), full (all of A matched, the rest only U), atMove: d, step, expected, played }
  ranking: full ≫ matched groups ≫ y == 0 ≫ no leading U in the variant ≫ face-turn-only text ≫ isDefault
  step     = 1 + number of the variant's written moves before the diverging group (for a face-turn-only text: its move number)
  expected / played: in the variant's own letters (undo the y relabelling); expected from the written token at that step
```

#### 2.2.3 Classification

```
clean(i) = checks.f2lSolved(V(i)) && (kind == "oll" || checks.topOriented(V(i)))
cps = [ i in a … e−1 : clean(i+1) && reduceGroups(H[s..i]) has a non-U group ]      // clean states after real moves
recog(st) = kind == "pll" ? recognizePll(view(st, frame)) : recognizeOll(view(st, frame))

final = last c in cps (descending) whose recog(states[c+1]) is a real case C* with compare(kind, C*, H[c+1 .. e]).full
        → finalFirst = first non-top move after c          // the last algorithm, started from a clean state
if done && setup > k: finalFirst = s + setup               // false start, then the right algorithm

if cps nonempty:
  c1 = cps[0]; segment = rec.moves[s .. c1]
  did = recog(applyMoves(solvedState(), invert(parseAlg(segment raw))))     // the case whose algorithm the segment is
  if did real && did.id != C && compare(kind, did.id, H[s..c1]).full:
    twoLook = kind == "pll" ? recog(states[c1+1]).id ∈ {Ua,Ub,H,Z} && C ∉ {Ua,Ub,H,Z}
                            : topEdgesOriented(V(c1+1)) && !topEdgesOriented(V(s))
    issue = twoLook ? { twoLook, did, cleanAt: c1 } : { misrecognition, did, was: C, atMove: a, cleanAt: c1, finalCase }
    span  = (a, finalFirst ?? e]
    → done
cmp = compare(kind, C, H[s .. (done && setup > k ? s+setup−1 : cps[0] ?? e)])
cmp.matched == 0 → { unknown, atMove: a }, span (a, finalFirst ?? e]
else             → { execution, alg, step, expected, played, atMove: cmp.atMove, finalCase, restart? }, span (atMove−1, finalFirst ?? e]
```

- **Span → marks**: gaps `max(from+1, s+1) … to` are `"all"`. The unit's first gap stays recognition. `ms = t[to] − t[from]`. `twoLook` marks nothing.
- **broken** (the v1 thresholds still decide the flag): the mistake keeps `kind: "broken"` and takes the classifier's span. The final algorithm's moves are turning again, and the hatched block starts where it went wrong (this also fixes UX S8: Show me replays from the divergence). With `unknown`, or without a span, the v1 span is kept.
- **not broken**: `kind: "alg"`.
- In OLL / PLL, undone sequences inside an algorithm-mistake span are absorbed. Outside it they are reported as usual.

#### 2.2.4 Undone sequences (replaces v1 rule 3) and M4

```
stack = []; spans = []
for i in 0 … n−1:
  top = stack.last
  if top && face(top) == face(i) && (quarter(top) + quarter(i)) % 4 == 0 && unitOf(top.i) == unitOf(i):
    pop; span = [top.i, i]; drop spans already inside it; push span      // maximal spans: X X', X Y Y' X', R L' L R'
  else push i
for each span [a, b]:
  if unitOf(b).group ∈ {cross, f2l}:                                    // M4
    while face(a) == topFace && face(b) == topFace && b > a+1 && gap(b) ≥ TOP_MISTURN_MS: a++, b−−   // peel the outer U … U' (searching)
    if b == a+1 && face(a) == topFace && gap(b) ≥ TOP_MISTURN_MS: continue       // a top-layer turn and its return = waiting
  skip if any gap a+1 … b is marked, or gap a is "all"
  gaps a+1 … b → "all"; gap a → "turn" if unmarked
  mistake { kind: "undo", fromMove: a, toMove: b, ms = min(gap(a),300) + t[b] − t[a], top?: all top-layer }
```

- **Same unit only.** v1 paired the last move of a unit with an inverse first move of the next. Solve 4: the pair's last `R′` and OLL 9's first `R` with 912 ms between them were "an undo"; that is a missed cancellation, and the 912 ms is OLL recognition. v2 drops it.
- Slices stay safe: `R L'` never cancels (different faces); `R L' L R'` (M then M′) does, as v1 intended.
- AUF fumbles keep precedence over the leading top-layer run of OLL / PLL.
- Item `mistake:undo` is unchanged (Σ ≥ 500). Title for a top-layer misturn (`top`): `Top layer turned and turned back in {unit}` (M4.2). Drill: cross / F2L → `F2L from this cross` (M4.3); OLL / PLL → the case's algorithm, as today.

#### 2.2.5 Verdict item `mistake:alg:<unit>`, and the broken item's texts

| Field | misrecognition | execution / restart |
|---|---|---|
| id | `mistake:alg:<unit>` (not broken; Σ ≥ `MIN_ALG_MS` 500) — broken units keep `mistake:broken:<unit>` | same |
| `ms` | the mistake's ms (no baseline needed) | same |
| confidence | high | high (the comparison is exact) |
| title | `You did the {did} — the case was {was}` (`caseTitle`: "PLL Aa", "OLL 27") | `Your {case} went wrong at move {step} ({played} instead of {expected})`; restart: `…; you started again` |
| evidence | `{did}'s algorithm, then {sec(t[finalFirst]−t[cleanAt])} s to recognise {finalCase} and finish. {sec(ms)} s in all.` | `{alg} — move {step} was {played}. {sec(ms)} s until {finalCase ? "a clean " + KIND + " (" + finalCase + ") came up" : "the end"}.` |
| phrase | `{d} s lost: {did} instead of {was}` | `{d} s lost to a slip in {case}` |
| replay | `{ fromMs: t[a] − min(gap(a),300), toMs: t[cleanAt], … }` | `{ fromMs: t[atMove] − 1000 clamp, toMs: min(t[to], t[atMove] + 3000) }` (at most 4 s, per S8) |
| drill | `{ trainer: kind, stage: unit, caseName: was }` → "Train · recognise {was}" | `{ type: "drill", kind, name: case }` → "Train · {case}" |

The **broken** item keeps its id, ranking (first) and headline (state 2). Its title becomes the classifier's title when there is one ("Your PLL Ab went wrong at move 4 (L′ instead of L2)"), and its evidence ends with v1's sentence `Not counted in your PLL average.` Its `ms` is still `totalMs − median` (with a baseline), so the headline does not change.

`twoLook` and `unknown` make no item of their own. `unknown` inside a broken unit leaves the v1 broken texts.

### 2.3 AUF time

#### 2.3.1 Facts

```
for unit u in {oll, pll} with moves:
  k = leading run of raw moves on topFace (v1); AUF gaps = s+1 … min(s+k, endMove)      // between the turns, and the gap after the last
  PLL skip (pll stage has no moves of its own, the unit is only the AUF stage): gap s is an AUF gap too
pll unit: gaps pllBoundary+1 … aufBoundary are AUF gaps (post)
category(i) = i is an AUF gap → "auf", else v1 (4.2)
unit.aufMs  = Σ waiting parts of its unmarked AUF gaps                    // partition, 300 ms rule
unit.auf    = { turns: k, spanMs: t[s+k] − t[s] (k ≥ 1, s+k ≤ endMove), costMs: aufMs(pre) + ms of this unit's AUF fumble,
                post: { turns, spanMs: t[aufEnd] − t[pllEnd], costMs: post waits } }
```

- **Budget**: `auf` replaces those waits in `ll_inside` (and in `pll_recog` for a PLL skip). The invariant is untouched, because these are waits relabelled. `turningMs` is unchanged.
- **Why waits and not the raw span**: the 300 ms rule keeps Look / AUF / Pause / Turn additive in every table. The raw span is still given in the evidence ("0.76 s from the first turn to the first move of the algorithm").
- **PLL skip** (code review N7, in part): its look goes to `auf`, not `pll_recog`, so a skip no longer pulls the PLL recognition median down. Leaving skips out of the PLL stage goods remains N7's decision.

#### 2.3.2 Baseline

`Baselines.auf[x]` = `stat` of `costMs` over the window's solves whose unit had an AUF there (`turns ≥ 1`; for `end`, AUF-stage moves ≥ 1) and whose unit is usable (not broken). `idle.auf` also exists as a category stat (`idleSample("auf")` = OLL and PLL groups ok). `units[*].aufMs` exists through `Metric`.

#### 2.3.3 Verdict item `auf:<oll|pll|end>`

| Field | Value |
|---|---|
| needs | `baselines.auf[x].n ≥ 5`; the unit is not broken; no `mistake:auf` item for that unit (a fumble ≥ 400 ms has its own, more specific item) |
| condition | `lost = costMs − median ≥ max(MIN_AUF_MS, 2 × MAD)` |
| `ms` | `lost` |
| confidence | high |
| title | `AUF before {OLL | case} {sec(costMs)} s` · end: `Final AUF {sec(costMs)} s` |
| evidence | `{names of the k turns} — {k} turn{s} for {needed: U | U2 | U'}, {sec(spanMs)} s from the first turn to the first move of the algorithm. Your usual is {sec(median)} s (n={n}).` (end: `… to the last turn`) |
| phrase | `{d} s extra on the AUF before {OLL | case}` · end: `{d} s extra on the final AUF` |
| replay | `{ fromMs: t[s] − min(gap(s),300), toMs: t[s+k], fromMove: s, toMove: s+k }` |
| drill | `oll` / `pll` → `{ trainer: kind, stage: unit, caseName }` ("Train · recognise {case}"; the angle is part of recognition) · `end` → none |

A fumble below 400 ms (solve 9: 377 ms) now reaches the user through this item, because the cost includes it.

### 2.4 Ranking, caps, headline

- Ranking: `mistake:broken:*` first (unchanged); everything else by `ms`, as today. The new items are ordinary ✗ items under the 3-item cap. Streaks use the ids as given (`mistake:pair`, `mistake:alg:pll`, `auf:oll`).
- Headline: no new state. The new phrases enter states 5 and 6 through `B`, and `again` works as before. State 2 (`broken`) is unchanged; its phrase is the item's `phrase`. For a classified broken unit that is `{case} fell apart` (unchanged), and the title / evidence carry the detail.
- `rankBad` and `show` need no change. `mistake:*` items are not baseline-gated; `auf:*` is.

---

## 3. UI

| Where | Change |
|---|---|
| `SolveFeedback` rows, `VerdictCards` | No layout change; new ids render like the others. The pin uses `replay.fromMs`. |
| `BudgetBar` | Category `auf`, label **"AUF turns"**. It is a hollow segment like the other idle categories, placed after `pll_recog` in solve order. |
| `StageScorecard` | New column **AUF** between Look and Pause (desktop): values on OLL and PLL rows (PLL includes the final AUF), `—` on others, summed in the Solve row. The row check becomes Look + AUF + Pause + Turn + ✕ = Total. Shading "vs you" uses `units[oll|pll].aufMs` with floor 200 (as Look). Level mode: no target (cell without difference). Phones: no column; `AUF 0.35` in the stage cell, next to `⏸`. A unit with a pair mistake shows `✕ 0.95` (as today) and its F2L case chip gets a small `misslot` / `twisted` tag. |
| `SolveTimeline` / `TimelineModel` | Blocks gain `sub?: "auf"` for waits in AUF gaps; drawn hollow with a **dashed** 1.5 px border (shape, not colour). With `itemId` `auf:*` the border is `--insight-slow`, 2 px. Mistake blocks of the new kinds are hatched as today; `owner` maps them to `mistake:pair` and `mistake:alg:<unit>` (broken → `mistake:broken:<unit>`). A pair mistake adds no extra glyph. The modal legend of UX S2 gets `┄ AUF`. |
| Open scorecard row (OLL / PLL with `alg`) | One line under "done with … / own way": misrecognition `You did {did} here, then {finalCase}.`; execution `Went wrong at move {step}: {played} instead of {expected}.` The move at `atMove` is framed in the move list. |
| Move letters (M3) | Verdict texts, the open row and Solve moves use `heldName`. Caption "Lettered with the cross on the bottom." |
| `insightDrill.resolveDrill` | trainer `f2l` with `slot`: `stageStartOf(record, target.stage, boundaries)` and `slots: [target.slot]`, label `Train · pair {slot} from here`. Without `slot`: unchanged. |

---

## 4. Performance (bun 1.3.13, desktop, the 18 solves)

| Step | Cost |
|---|---|
| v1 `computeFacts` (unchanged, dominated by `solveCases`) | median 13.8 ms, max 42 ms per solve (cold) |
| Full replay + slot contents + solved pairs for F2L + pair rules | median **0.39 ms**, max 0.50 ms (81 moves per solve) |
| Undone sequences (stack), AUF facts | < 0.05 ms |
| Algorithm classifier, only on units it applies to (1 of 36 in the export) | solve 1's PLL: **13.2 ms** cold (`toFaceTurns` for the case's 73 variants), **2.0 ms** warm. Prefix comparison alone is 1–4 ms per last-layer unit; per-case variant preparation is cached for the session. |
| Classifier with `SequenceTracker` per variant (rejected) | 190 ms for solve 1, 1.3 s for all 36 last-layer units. Not used. |

Worst case for a new solve: 42 + 0.5 + 13 ≈ 56 ms, and only when the solve has an unmatched OLL / PLL with a case not seen this session. Within Tier 1. The dev `console.debug` above 50 ms stays.

---

## 5. Validation on the 18 real solves

Solve numbers are export order (oldest first, as in `03-spec`). Moves are raw indices; letters are held (cross down). "v1" = the current engine.

| # | Pair mistakes | Algorithm | Undone sequences (v2) | AUF |
|---|---|---|---|---|
| 1 | — | **PLL Ab, broken + execution**: `F R' F L2 F' R F L2 F2`, move 4 was `L'` instead of `L2` (raw 59). The rest of the algorithm was played; chaos until a clean PLL state at raw 108–111 (**Rb**), then Rb played cleanly 112–127. Span gaps 59…112 = **16.82 s** (v1: 19.99 s, all of the unit). Matches the manual analysis. | — | PLL waits 347 ms (n = 0) |
| 2 | **twisted BL** at raw 31 (`L'` after `L U'`), pause 405 ms, out at raw 33 (`B`): **0.59 s** | — | PLL 81–82 `B' B` 690 | — |
| 3 | — | — | — | fumble OLL 560 (`mistake:auf`, unchanged) |
| 4 | — | — | PLL 64–67 `D' U U' D` **767** (nested; v1 had 65–66 255). v1's OLL "undo" 35–36 (912 ms) is gone (missed cancellation across units). | — |
| 6 | — | — | F2L-1 7–8 `B' B` 380 | M4 searching: 18–19 (1.15 s), 31–32 (264 ms) |
| 7 | **misslot: pair FR into slot BR** at raw 16 (`R`), U′ U, pause 512 ms, out at raw 19 (`B'`): **0.95 s**. It went back in at raw 21 and was only cleared at raw 52; that part is not added (one report per pair). | — | cross 5–6 `U U'` 384 (misturn) | M4 searching: 30–31, 36–37 |
| 9 | — | — | — | fumble 377 ms (below 400) + 84 ms wait = cost **461** vs usual 0 (n = 5) → **`auf:oll` ✗ 0.46 s**: `U' U U`, 0.76 s from the first turn to the first move of OLL 13. Matches the manual analysis. |
| 10 | — | — | F2L-2 14–17 `B' U U' B` 540 (nested) | — |
| 11 | — | — | OLL 56–57 `L L'` 237 | M4 searching 10–11 (400 ms) |
| 13 | — | — | F2L-2 15–16 `F' F` 820 (unchanged) | — |
| 14 | — | — | PLL 62–63 `L' L` 509 | M4 searching 34–35; PLL cost 228 vs 4 → no item |
| 15 | — | — | F2L-1 14–15 `L L'` 508 | — |
| 16 | **twisted FR**, parked: in at raw 33 (`R'`), BL completed at 37, pause 811 ms, out at raw 38 (`R`): **0.81 s** (the pause before the extraction) | — | — | PLL cost 350 vs 8 → no item (342 < 400) |
| 17 | — | — | F2L-1 9–10 `F F'` 348 (inside `U F F' U'`, the outer `U … U'` peeled off) | — |
| 5, 8, 12, 18 | — | — | 8: PLL 68–69 `R R'` 519 | — |

- No misrecognition, no lasting broken pair, and no misslot of a formed pair other than solve 7 in the export. Every OLL / PLL except solve 1's ended with its own algorithm, with `setup = 0`.
- Hits checked by hand by replaying the states (`dump.ts`; slot contents per move):
  - solve 7 after raw 16: `BR: FR/FR+` (FR's corner and edge, built, in BR).
  - solve 2 after raw 31: `BL: BL/BL~` (unsolved, in its own slot).
  - solve 16 after raw 33: `FR: FR/FR~`; after raw 37: three pairs solved with FR still twisted.
  - solve 1 raw 56–59: held `F R' F L'` against `F R' F L2`.
- **M4 on the export**: 6 top-layer `X … X'` in F2L now count as waiting (closing gaps 264–1152 ms). One (solve 7 cross 5–6) stays an undo as a misturn. One (solve 7 F2L 17–18) is absorbed by the misslot.
- **Partition**: `turningMs + mistakesMs + Σ idle == timeMs` and per unit `look + auf + pause + turn + mistake == total` for all 18 (prototype `facts3.ts`).

---

## 6. Tests

### 6.1 Fixture changes

Add solves 2, 7, 9 and 16 to `reference/solves.json` and `__fixtures__/solves.json` (keys `s2`, `s7`, `s9`, `s16`, same reduced fields). Regenerate `facts.json` and `expected.json` with the updated reference engine; the reference must implement this addendum first, because it is normative for numbers. Known values the regenerated files must contain:

| Solve | Values |
|---|---|
| 1 | `pll.broken === true`; mistake `{ kind: "broken", unit: "pll", fromMove: 58, toMove: 112, ms: 16824 }`; `pll.alg = { kind: "execution", alg: "F R' F L2 F' R F L2 F2", step: 4, expected: "L2", played: "L'", atMove: 59, finalCase: "Rb" }`; `pll.aufMs === 347`; budget `turning 11834, mistakes 16824, cross_pause 408, f2l_between 780, f2l_inside 344, oll_recog 349, pll_recog 452, auf 347, ll_inside 0`; item title `Your PLL Ab went wrong at move 4 (L' instead of L2)` |
| 4 | mistakes: only `{ kind: "undo", unit: "pll", fromMove: 64, toMove: 67, ms: 767 }`; `oll.lookMs === 500`; budget `turning 9014, mistakes 767, oll_recog 500, auf 0` |
| 13 | unchanged except `idle.auf === 4`, `idle.ll_inside === 51`, `pll.aufMs === 4` (v1 tests 7.2 otherwise hold) |
| 2 | mistake `{ kind: "twisted", pair: "BL", slot: "BL", fromMove: 31, toMove: 33, ms: 589 }`; unit `f2l-3.pairMistake === true`; item `mistake:pair` ms 589 |
| 7 | mistake `{ kind: "misslot", pair: "FR", slot: "BR", fromMove: 16, toMove: 19, ms: 945 }`; no undo at 17–18; undo `{ unit: "cross", fromMove: 5, toMove: 6 }`; 30–31 and 36–37 not mistakes |
| 9 | `oll.auf = { turns: 3, spanMs: 761, costMs: 461 }`; asRecorded `auf:oll` ✗ ms 461, title `AUF before OLL 13 0.46 s`; no `mistake:auf` item |
| 16 | mistake `{ kind: "twisted", pair: "FR", slot: "FR", fromMove: 37, toMove: 38, ms: 811, parked: true }` |

The v1 verdict expectations for solves 1, 4 and 13 change where these values feed them (solve 4's undo 1167 → 767; solve 1's budget). Re-derive them from the reference; do not hand-edit.

### 6.2 Synthetic records (`__fixtures__/synthetic.json`)

Each record: `method "CFOP"`, `startMethod "cube-move"`, `endedAt 1`, `isDNF false`, `cfop` as computed by `computeStageBoundaries(cfopStageDetector, moves, startStateOf(scramble))` and listed here for checking. The cross is on physical D, so `frameForBottom("D")` is the identity and held = raw letters. Half turns are two quarter turns, as a smart cube reports them. Each scramble is the inverse of the moves, so every record ends solved. The tests must assert the boundaries first.

**A — misslot, not parked.** FR's built pair inserted into BR with `B U B'`, a 900 ms pause, taken out, then FR and BR solved.
- scramble `R' U' R U2 R U' R' U' B U B' B U' B' U' D'`
- moves `D U B U B' B U' B' U R U R' U2 R' U R` → with U2 as `U U`: `D U B U B' B U' B' U R U R' U U R' U R`. The prototype used the run `U2` as one move; the engineer must recompute the times for the quarter-turn version and check the same result.
- times (as one-move U2) `400,1000,1150,1300,1450,2350,2500,2650,3150,3300,3450,3600,4100,4250,4400,4550`, `timeMs` = last + 200
- cfop `cross@0 f2l-1@0 f2l-2@0 f2l-3@11 f2l-4@15 oll@15 pll@15 auf@15`
- expect: one mistake `{ kind: "misslot", pair: "FR", slot: "BR", fromMove: 4, toMove: 5, ms: 900 }`; f2l-3 unit `pairMistake`; item `mistake:pair` ms 900, title `Pair FR went into slot BR`.

**B — twisted, not parked.** `R U R'` puts both FR pieces into FR with the corner twisted; a 900 ms pause; then F2L 38's algorithm.
- scramble `R U R' U' U' R U' R' U R U R' R U' R' D'`
- moves `D R U R' R U' R' U' R U R' U U R U' R'`
- times `400,1000,1150,1300,2200,2350,2500,2650,2800,2950,3100,3250,3310,3460,3610,3760`, `timeMs 3960`
- cfop `cross@0 f2l-1@0 f2l-2@0 f2l-3@0 f2l-4@15 oll@15 pll@15 auf@15`
- expect: `{ kind: "twisted", pair: "FR", slot: "FR", fromMove: 3, toMove: 4, ms: 900, twist.corner: true }`; the adjacent `R' R` (3–4) is **not** also an undo.

**C — broken pair.** FR solved (`U R U' R'`, f2l-3), `F' U' F` takes it apart, a 1200 ms pause, fixed by `U F R' F' R`, then FL and the last layer.
- scramble `U R' U' R U' R' U R U R' R' F' R U R U' R' F U R U' U' R U' U' R D R' U' U' R D' R' R' U F U' F' U L' U' L U' U R' F R F' U' F' U F R U R' U' D'`
- moves `D U R U' R' F' U' F U F R' F' R U' U L' U L U' F U F' U' R R D R' U U R D' R' U U R' U U R' U' F' R U R' U' R' F R R U' R' U' R U R' U R U'`
- times `400,1000,1150,1300,1450,1950,2100,2250,3450,3600,3750,3900,4050,4750,4900,5050,5200,5350,5500,5650,5800,5950,6550,6680,6740,6870,7000,7130,7190,7320,7450,7580,7710,7770,7900,8600,8660,8790,8920,9050,9180,9310,9440,9570,9700,9830,9960,10020,10150,10280,10410,10540,10670,10800,10930,11060,11360`, `timeMs 11560`
- cfop `cross@0 f2l-1@0 f2l-2@0 f2l-3@4 f2l-4@21 oll@34 pll@55 auf@56`
- expect: `{ kind: "pairBroken", pair: "FR", fromMove: 5, toMove: 9, ms: 1650 }` (t[9] − t[5] = 3600 − 1950); the undo `U' U` at 13–14 is in F2L, top layer, closing gap 150 ms → an undo (misturn, `top: true`).

**D — transient (control).** `U R U' R'` into FR, then `U' R U R'` through solved BR: nothing.
- scramble `R U' R' U R U R' U' D'`, moves `D U R U' R' U' R U R'`, times `400,1000,1150,1300,1450,1950,2100,2250,2400`, cfop `cross@0 f2l-1@0 f2l-2@0 f2l-3@0 f2l-4@8 …`
- expect: no pair mistake, no undo.

**E — misrecognition.** PLL Ab, the user does Aa (`x R' U R' D2 R U' R' D2 R2` as face turns), a 900 ms pause, the Aa case that came up, solved with Aa.
- scramble `R' F R' B2 R F' R' B2 R2 D'`
- moves `D R' F R' B B R F' R' B B R R R' F R' B B R F' R' B B R R`
- times `400,1100,1230,1360,1490,1550,1680,1810,1940,2070,2130,2260,2320,3220,3350,3480,3610,3670,3800,3930,4060,4190,4250,4380,4440`, `timeMs 4640`
- cfop `cross@0 … oll@0 pll@24 auf@24`; `pll.case = { name: "Ab", done: false }`
- expect: `pll.alg = { kind: "misrecognition", did: "Aa", was: "Ab", atMove: 1, cleanAt: 12, finalCase: "Aa" }`; mistake `{ kind: "alg", unit: "pll", fromMove: 1, toMove: 13, ms: 2120 }`; gap 1 (700 ms) stays `pll_recog`; the adjacent `R R'` 12–13 is **not** an undo (gap 13 is inside the span); item `mistake:alg:pll` title `You did the PLL Aa — the case was PLL Ab`; not broken (17 moves ≥ 9 + 6 but 3.3 s < 5 s).

**F — execution error, restart.** T case; the user plays T up to move 9, then `U` instead of `U'`, plays all of it back, then T cleanly.
- scramble `F R U' R' U R U R' R' F' R U R U' R' R U R' U' R' F R' R' U' R' U U' R U R' R' F' R U R U' R' D'`
- moves `D R U R' U' R' F R R U' R' U U' R U R R F' R U R U' R' R U R' U' R' F R R U' R' U' R U R' F'`
- times `400,1100,1230,1360,1490,1620,1750,1880,1940,2070,2200,2330,3130,3260,3390,3520,3580,3710,3840,3970,4100,4230,4360,4960,5090,5220,5350,5480,5610,5740,5800,5930,6060,6190,6320,6450,6580,6710`, `timeMs 6910`
- cfop `cross@0 … oll@0 pll@37 auf@37`; `pll.case = { name: "T", done: true, setup: 22 }`
- expect: `pll.alg = { kind: "execution", restart: true, alg: "R U R' U' R' F R2 U' R' U' R U R' F'", step: 10, expected: "U'", played: "U", atMove: 11 }`; mistake `{ kind: "alg", fromMove: 10, toMove: 23, ms: 2760 }` (t[23] − t[10] = 4960 − 2200; raw 23 = s + setup = 1 + 22 is the first move of the clean T; step 10 counts `R2` as one written move); the whole undone sequence 1–22 adds no `undo`.
- Note for the implementer: the restart path (classifying the setup with the incremental prefix of 2.2.2) is specified but was not run end to end in the prototype. The prototype's non-incremental reduction cancels the whole false start; solve 1 exercised the incremental case. The values above are hand-derived from the record: the `U` at raw 11 is the first move that leaves T's path.

**G — M4 unit cases** (hand-built moves; boundaries mocked as v1's synthetic tests do):
- F2L unit `… U [gap 600] U' …` → no mistake, 300 ms of the gap in `f2l_inside`;
- same with a 200 ms gap → undo with `top: true`;
- `U F F' U'` with gaps 368 / 48 / 1144 → one undo `F F'` only;
- OLL unit leading `U U'` → AUF fumble (unchanged);
- the last pair move `R'` and OLL's first `R` → no undo (different units).

**H — AUF facts**:
- OLL starting `U2` as `U U` (gaps 90, 520) → `auf.turns 2`, `aufMs 220`, `costMs 220`, no fumble;
- PLL skip (pll stage at the OLL boundary, the AUF stage `U'` after a 700 ms gap) → `idle.auf` 400, `pll_recog` 0;
- the auf item fires at cost − median ≥ 400 and not at 399 (with a baseline of five solves of cost 0), and not when `mistake:auf` is shown for that unit.

### 6.3 Unit tests of the helpers

- `slotContents`: solved cube → every slot `{ corner: q, edge: q, formed, downOk }`; after `R U R'` from solved, FR holds neither FR piece.
- `reduceGroups`: `R L' L R'` → []; `R U U' R'` → []; `R L'` → one group `{R:1, L:3}`.
- `compare("pll", "Ab", held(solve 1, 53…127))` → step 4, `L'` / `L2`, `y 0`, `F R' F L2 F' R F L2 F2`.
- The partition and per-unit sums for all 18 solves and all synthetic records.

---

## 7. Left out, and why

| Item | Why |
|---|---|
| F2L algorithm errors ("your F2L 23 went wrong at move 3") | 32 of 72 F2L units are done "own way". Their moves share a prefix of 1–7 moves with the case's algorithm and then diverge (e.g. solve 2 pair 3 matches 7 of 11 groups, solve 8 pair 3 7 of 10). That is intuitive solving, not a slip. The case algorithm is not what the user was executing, so the divergence point would be a guess. Pair mistakes and undone sequences cover what goes visibly wrong. |
| Partial misrecognition (the wrong algorithm abandoned before the cube is clean again) | Last-layer algorithms share openings (`R U R' U'` starts many); a prefix of another case's algorithm is weak evidence. It becomes `execution` against the right case, which is still true ("went wrong at move 1–2"). |
| Re-entries of the same misslotted pair (solve 7, raw 21–52) | Which part of the later moves is recovery and which is ordinary work is not measurable from the state alone. One report per pair, the first episode, is conservative. |
| Lasting cross breaks during F2L | Same mechanics as a broken pair, but out of this scope; `crossSolved` per state is already available if wanted later. |
| `twoLook` as a verdict | A deliberate method for a beginner, not a mistake. It produces no item (the user knows their method). |
| Misrecognition for users who know a case only by its 2-look | Shown as misrecognition when the intermediate state is not EPLL / edges-oriented. It is factually what happened. |
| AUF items from the raw span | The span includes turning, so it would break the Look / AUF / Pause / Turn sums. The span is kept as evidence text only. |
