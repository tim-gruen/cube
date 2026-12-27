# The last layer

What the site teaches about OLL and PLL, why, and what is still missing. Strength of a source as in 06: [A] measured or computed, [B] small or indirect, [C] what a strong cuber or coach teaches, [D] shop or guide without evidence. **There is no experiment on any of these drills.** That they help is [C] at best; what the user's own numbers do afterwards is the test.

## What was missing

The site knew when a case was seen late and sent the user to repeat it. A coach does something before that: says where to look, hides the picture once it is gone, and asks for the answer before the hands move. Three moments cost time without a single turn: before the OLL, before the PLL, before the last turn.

## What is taught

| Moment | What to do | Exercise | Entry | Source |
|---|---|---|---|---|
| Last pair into the OLL | Say what the edges on top will be: dot, line, L or cross | "From the last pair into the OLL" | `oll-before` | Zemdegs, lookahead framework [C] |
| PLL | From two sides, without turning the cube: corners first, then equal stickers | "See it from two sides" | `pll-see` | Strong, 2-side guide [C]; Cubefreak, tips [C] |
| OLL | Edges, then corners, then the side stickers | the same, for OLL | `oll-see` | order is a rule of thumb; which stickers tell is computed [A] |
| Last turn | One sticker, before the first turn of the PLL | "Say the last turn" | `auf-last` | McNeill, the last turn [C]; sticker computed [A] |
| Algorithm | The one turn that is slow, alone, then the whole | "Turn the algorithm" | `case-slow` | Zemdegs, turning speed, for repeating [C]; finding the turn is ours |

### Where the sources disagree

- **Can an OLL be foreseen?** Zemdegs makes it a step of its own and gives the edges as the easy form. Cubefreak calls it very difficult to foresee effectively. We ask for the edges only, and count the stop, not the prediction: the site cannot hear what was said. It shows the edges afterwards and asks.
- **How many sides for a PLL?** Both sources read and the shop guide (Cubelelo, [D]) agree on two.

## What was computed [A]

On the cube model, for all cases and all four positions of the top:

- PLL: 284 pictures of front and right, colours included; 71 when only the pattern matters. No two cases share one, so two sides are always enough.
- OLL: 215 pictures of top, front and right, none shared. The top alone leaves up to 6 cases open.
- Every cue shown is checked to hold for its case from that side and for no other case. This is a test, `logic/recognition/cues.test.ts`. The words are those of two-side guides (bar, headlights, bookends, checkerboard, opposite and adjacent colours), a side described as a whole. A cue is the smallest set of such statements, the most telling first: one or two for 65 of the 71 PLL pictures, and for six of them (G and T) also "All four colours".
- Last turn: all 21 default PLLs have a marked sticker in view. The table in 06 §4 comes out the same. It is computed for the algorithm and the starting side the user really used. Without a sticker of its side's colour, the shift is computed and included in the rule: 158 of the 1370 listed PLL algorithms, none of the defaults. Checked for all 1370, from every side, with every last turn. Where two listed algorithms are the same turns from two sides, the user's chosen one says from which it was seen; an H turned from the opposite side looks alike and cannot be told apart. Turns of the top written before or after an algorithm are left out of its rule: such a U is part of the last turn.

## How a weakness leads here

| In the solves | Block |
|---|---|
| OLL late as a whole | `ll-flow` |
| Only some OLLs late | `recog:oll`, those more often |
| PLL late | `recog:pll` |
| Last turn late | `last-turn` |
| One algorithm slow | `drill:…`, with the slow turn named after 5 tries |

When OLL and PLL are both late, the one with more to gain comes first. The first mark is a fifth of the way from the shown average to the goal, both said as the gap between two turns, and never easier than that average, however slow the tries in the exercise are. The picture on the screen gets no extra time. 20 cases a block instead of 40.

## What it does not know

- Somebody who does the U written at the end of an algorithm and then another turn of the top has corrected, for this exercise. No default algorithm ends in one.
- Whether the user really said the edges or the last turn, or guessed. Only the stop is measured.
- Why a turn is slow. A regrip, a finger and a doubt look the same in the turns.
- With a picture on the screen, seeing includes the way from the eyes to the hands. The time is not that of a solve, and the two are never put into one average.

## Not built, most valuable first

1. **Two steps where one would do.** A last layer solved with two OLLs or two PLLs is noticed inside the exercises only. In solves it needs its own finding, "you know 57, you used two here", and which cases these are. Needs care: a slip that leads to another case looks alike.
2. **Is another algorithm faster for you?** The old and the new one in turn, five each, again after some days, averages compared (06, recommendation 10). It must stay the user's own choice and must not change what the site recommends. The relearning has to be said: the new one is slow at first.
3. **From the OLL into the PLL.** Which corners stay together through the user's own OLL can be computed. The other half of the flow exercise; the frame for it is there.
4. **One picture of the last layer.** Looking, turning, last turn, per case over many solves, so that it shows which third to work on. Today the coach picks it, but the user cannot look around.
5. **Grip at the start.** The same algorithm right after a last pair and alone, compared. Shows a regrip without claiming one.

## Sources

| Source | Read | Strength |
|---|---|---|
| Zemdegs, [Lookahead framework](https://www.cubeskills.com/blog/lookahead-progression-framework) | full | C |
| Strong, [2-side PLL recognition](https://sarah.cubing.net/3x3x3/pll-recognition-guide) | text, without its pictures | C |
| Cubefreak, [Tips](https://defhacks.github.io/cubefreak-mirror/speed/articles/tips.html) | full | C, old |
| McNeill, [The last turn](https://www.jaydenmcneillcubing.com/blog/blog-post-five-7llsk) | through 06 (T12) | C |
| Zemdegs, [Turning speed](https://www.cubeskills.com/blog/improving-turning-speed) | through 06 (T22) | C |
| Cubelelo, [Two-sided PLL](https://www.cubelelo.com/blogs/cubing/two-sided-pll-recognition) | full | D, shop |

Not opened: Speedsolving threads block automated reading. No usable source was found on the side stickers of OLLs.
