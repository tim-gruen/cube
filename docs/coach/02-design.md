# Design direction

The user asked for **simplicity and usability** above all. When a rule here and simplicity collide, simplicity wins.

## The situation we design for

Someone sits half a metre from the screen with a cube in both hands. They glance; they do not read. Between attempts they have about two seconds. Everything follows from that.

## The one memorable element: the solve line

A solve is a strip of time. **Turning is solid, waiting is an empty gap, the goal is a vertical line** (12.00) the strip crosses or does not. Stage colours fill the turning (`stageGroups.ts`; the user asked for them to stay).

Use the same line everywhere a solve, cross or average is shown: after a solve, in the cross trainer (one stage, larger scale), in the coach (your average against the goal), in a focus set. Learn it once. Do not hatch or tint the waiting, and do not add a legend: the gap explains itself. The longest gap that matters carries its length.

Everything around the line stays quiet. No other showpiece.

## Foundations (in `src/style.css`, already on branch `coach`)

- **Ground:** graphite, not black, so the black cube stands out: `#1a1c1f` dark, `#e9ebed` light. Use the `gray-*` variables, never raw hex.
- **Colour means something or is absent.** Stage colours, sticker colours (which face is up), `--insight-fast` / `--insight-slow`, `--move-current` for the next move. No decorative colour, gradients, glows or tinted cards.
- **Type:** Archivo throughout, `tabular-nums` for figures. `.time-hero` (wide) for the running or final time only. No monospaced face.
- **Sizes:** 15 px is the smallest text on Solve, Cross and Coach; 13 px only inside tables. What must be read with the cube in hand: 22 px or more. Scale: 13, 15, 18, 22, 28, 40, hero.
- **Structure by space**, left-aligned, not by boxes. A surface (`bg-white/[0.04]`, one radius) only for something you can open or start. No card grids, no pills for plain information.

## Rules

1. **One question per state.** Scrambling: which turn is next? Planning: how long do I have? Solving: only the time, everything else recedes. Done: what do I change next time? Show what answers it, move the rest a level down.
2. **One primary button per screen**, naming what happens: "Start 10 crosses", "Follow on my cube". It keeps its name through the flow.
3. **Hands stay on the cube.** The next scramble is already there; turning is what moves on. Mouse and keyboard are optional. Click targets at least 40 px.
4. **Everyday choices visible, at most three.** The rest sits in one "Options". Defaults right for a yellow-top CFOP solver.
5. **Sentence case.** No all-caps labels, no letter-spaced eyebrows above headings, no middle-dot strings of metadata, no arrows appended to button text, no "WORD: fragment" labels.
6. **Plain words.** "You waited 1.4 s before the second pair", not "f2l_between +0.8". Say what happened, then what to do. Numbers to one decimal in sentences, two in times. Never explain the interface in a paragraph; fix the interface.
7. **Empty and failed states say what to do next.** "Solve five more and the coach can start."
8. **Motion only answers an action.** Nothing plays or slides in by itself. Respect `prefers-reduced-motion`.
9. **Never by colour alone.** Visible keyboard focus. Text contrast at least 4.5:1 in both themes.

## Before you call a screen done

Shrink its screenshot to a third. Can you still tell what to do? Then remove one more thing.
