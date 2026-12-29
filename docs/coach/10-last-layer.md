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
| OLL into the PLL | Look at the corners in front in the last three turns of the OLL: solved, adjacent or diagonal swap | "From the OLL into the PLL" | `pll-before` | the step before it is Zemdegs, lookahead framework [C]; the three turns are a rule of thumb |
| A case done with two algorithms | Its one algorithm: read three times, then from memory, and again on other days | "Turn the algorithm", turns hidden | `case-new` | spaced practice S30 [A], for other skills than this one; the days are ours |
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
| PLL late | `recog:pll`; once PLLs are seen fast enough from a picture and the solves still are late, `ll-flow:pll` |
| A case twice in two steps, and never in one of the last three times | `learn:…`, beside the weakness of the day |
| A case that goes wrong at the same turn (`logic/coach/sameTurn`): 3 times, in half of its last 10, in one of the newest 2 | `fix:…`, five minutes a day until it went well on two days; the finding names the turns made and the right ones, and the drill begins with those turns |
| Last turn late | `last-turn` |
| One algorithm slow | `drill:…`, with the slow turn named after 5 tries |

When OLL and PLL are both late, the one with more to gain comes first. The first mark is a fifth of the way from the shown average to the goal, both said as the gap between two turns, and never easier than that average, however slow the tries in the exercise are. The picture on the screen gets no extra time. 20 cases a block instead of 40.

## What it does not know

- Somebody who does the U written at the end of an algorithm and then another turn of the top has corrected, for this exercise. No default algorithm ends in one.
- Whether the user really said the edges or the last turn, or guessed. Only the stop is measured.
- Why a turn is slow. A regrip, a finger and a doubt look the same in the turns.
- With a picture on the screen, seeing includes the way from the eyes to the hands. The time is not that of a solve, and the two are never put into one average.

## What went wrong (`logic/insights/algCompare`)

A wrong name sends the user to practise the wrong thing. So the case's own algorithm is asked first:

| Seen in the turns | Called |
|---|---|
| The case's algorithm, followed further than any other before the first turn back; or its beginning and its end with other turns in the middle | It broke: which turns were made, which are right |
| The whole algorithm the user has for another case | The wrong case. A listed one the user does not use counts only when the case's own explains nothing |
| The case's own algorithm, whole, and the case not solved | From the wrong side: the top was not turned into place |
| OLL 43, 44 or 45, and then all edges right; T, Y, Ja or Jb, and then all corners right | Two steps, no mistake |
| Any other algorithm after which edges or corners happen to be right | The wrong case. Until here this was taken for two steps, and its time for no mistake |

The limits are ours. Somebody who does a case in two steps with another first algorithm is told "wrong case".

A pair in the wrong slot or the wrong way round (`logic/insights/pairMistakes`) is only reported where the pair itself was put in. Not when it lay there from the start and came back, when its two pieces fell into the slot apart while another pair was made, or when the insert took a piece of the next pair out. A pair left in a wrong slot while another is solved costs the take-out, not the other pair.

## A case learned (`logic/coach/lessons`)

- Two steps are seen, not guessed: a whole listed algorithm of another case, and after it the edges (OLL) or the corners (PLL) are right. A mix-up can look like that once. So it takes two times in the same case, and none of the last three in one step. An algorithm the app does not know says nothing.
- These solves were marked as mistakes before. They are none: knowing 2-look is a level, not an error.
- One case at a time, the most frequent first, so PLLs come before OLLs. It is learned with the algorithm chosen in the case list.
- It comes back the next day, after three days and after a week. A new case begins only when the last one went well on two days. Looking at the hidden turns is allowed, but that try does not pass.

## From a picture or out of the OLL?

A PLL can be late because the case is not known by sight, or because looking begins only when the OLL has ended. The exercise with pictures tells the two apart: at least 12 tries, 8 in 10 right, on average inside the goal. The plan says so with the number. The time from a picture and that of a solve are not the same thing; it is used only to choose the exercise.

Which corners stay together through the user's own OLL can be computed. It is not taught: it is another rule for each of 57 algorithms and says nothing the last three turns do not show.

## Is another algorithm faster for you? (`logic/algDrill/compare`)

The user's own question, asked in the drill of any OLL or PLL. Both in turn, five each without a mistake, neither always the warmer one. The fastest and slowest fifth are left out. One day decides nothing; from the second day on a difference is named only when chance alone would show it less than 1 in 20 times. A made-up history without a difference is called one in fewer than 9 of 100 (test). It never changes what the site recommends. The untried ones are listed with the easiest to turn first (`algEffort`), and the own one written another way is left out. Idea: McNeill, "Time your algorithms" [C]; the numbers are ours.

## Which algorithms cost most (`logic/algReport`, `scripts/alg-report.ts`)

Every OLL, PLL and pair of the user's solves, by the algorithm actually turned. Three parts, in ms a solve: turned slowly for how easy it is, seen late, gone wrong.

- **Fair time.** `a + b · turns + c · effort` (`algEffort`), fitted to all the user's other algorithms. It is an estimate of ours: no source with a fair time for each case was found. With 12 % of error in the finger model and no weakness at all, about 13 of 74 cases still come out as likely or clearly slow; without that error, none. So "slow" alone is a reason to look, not a finding; a slip or a stop at the same turn is one.
- **Gone wrong** is read from the cube: where it is again as it was some turns before, everything between was for nothing. Slices in two halves, wide turns and a U inside the algorithm can not be taken for a mistake.
- Few times seen: pulled towards the user's usual; failure rates are corrected for the number of cases asked.

## Not built

1. **Grip at the start.** The same algorithm right after a last pair and alone, compared. Shows a regrip without claiming one.
2. **One picture of the last layer** (looking, turning, last turn over many solves). Left out on purpose: the coach page already names the part and what to do, and a picture alone gives no instruction.
3. **A case kept.** A learned case is not tested again after its third good day.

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
