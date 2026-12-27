# 15. Around the exercise

How every exercise page looks and behaves around the exercise itself. Decided in 14-critique-2 (section 3), built here.

## In a block of the coach there is only the exercise

A page that was opened for a block shows `components/practice/SessionLine`: "4 of 15", what counts, "Stop". Before the
first try what counts and the one thing to think of stand there large, after it only what counts, small. While the line
is on the page the site's header is gone (`services/practising`), and so is everything to choose: selects, options,
averages, history. After a try there is the result and one sentence.

A page is in a block only when a button of the coach opened it. Opened by the menu it is free practice with everything
on it, and one line offers to go on with today's block (`GoOnLine`).

## Words

| Word | When |
| --- | --- |
| Same scramble again, Same case again | after a result: the one just done, instead of the new one |
| Another scramble, Another case | after a result, where the same one comes by itself: a new one instead |
| Next case | on the screen only: uncovers it, the first one as well where the look is timed |
| Go on | after a block, or a round of it, whose last try was missed: to what comes next |
| Again | the running one from the start |
| Skip | this one not, before it or in the middle of it |
| Help | the way, or a part of it |
| Stop | leave the exercise |

The coach calls the exercises by six names (`logic/coach/names`): Cross and first pair, Finding pairs, Shorter pairs,
Seeing the last layer, One algorithm, Solves with one task. Which step it is and how many tries stands below, small.
Solves without a task are "Warm up" or "Solves".

After a result the next scramble is there already, above it. The line over it says which one it is, "Next scramble" or
"Same scramble again", and how to hold it; the button always offers the other one. So the result says nothing about it,
and the button is not the main one: the main thing is the scramble. Missed twice, the page says to leave it at that, and
there is no button.

When the last try of a block was missed, its page stays until the user goes on: the button says "Go on" and leads to the
next exercise. The same after a miss at the end of a round, where drill and solves take turns; after a pass the solves
come by themselves. An F2L with a pair to practise counts when that is over. "Stop" ends what counts: solves after it are the
user's own until a block is opened again.

The opening before the drill: the bottom four times goes through it, any other side four times goes straight to the
exercise. It counts as shown only then, so a reload in the middle of it brings it again.

## Where things stand

The same place in every exercise (`components/practice/layout`): the session's line, under it how to hold the cube, the
scramble, always in one size, and the result. A page that joins a session takes `PAGE`, `SETUP` and `SCRAMBLE` from there.
Two are different on purpose: F2L cases show one large turn at a time, and Lookahead has no large number.

## Four turns of the bottom

They do what the page's one button says (`components/practice/NextButton`), and the line at that button is the only place
that explains it. Where there is no button with that line, they do nothing. Whoever adds a phase gives the same action to
both.

| Page | Phase | Button |
| --- | --- | --- |
| Cross, Steps | scramble | Skip |
| | before the first turn | Help, then Show all of it, then Skip |
| | turning | Skip |
| | asked for the followed piece | Skip, but the line is not shown: one turn of the bottom is an answer there |
| | after a try | Same scramble again; where it comes by itself, Another scramble; missed twice, nothing |
| | the next case is covered | Next case, or Same case again |
| Pair cases | setting up, turning | Skip or Help, as the button says |
| Lookahead | first page | Start |
| | scramble | Skip |
| | finding and turning | Help, then Show the way |
| | after a try | Another scramble; after a missed one See it without the stops |
| | after four missed | the easier step, or Go on |
| | after a free set | See your F2L patterns |
| Last layer | looking, scramble | Skip |
| | turning | Again |
| | after a try | Next case; scrambled on the cube Same case again, or Another case where it comes by itself |
| Algorithms | turning | Again; after a mistake seen often, only those turns |
| | between two tries | nothing: the next one starts with its first turn |
| Any | the block is done | Back to the plan |
| Solve, turning drill, warm-up | always | nothing |

It cannot happen by accident: no scramble and no solution has the same side four times in a row, a pause of more than
0.9 s starts the count again, and scrambled the other way up (where that side is the top one) it is not heard.

## Cross and Steps

Cross lists the way from the cross into the first two pairs: Cross, + one corner, + corner and edge, + first pair,
+ two pairs, XCross. Everything else is under More, Steps, the F2L first (F2L slots, Pair, XXCross). Settings kept from
before still open: a step that moved is found in the other entry (`services/trainerEntry`).

## Not done: one view of a case

A case opens in three ways: `CaseAlgorithmsModal` (Case times, the analysis of a solve), `F2lWay` inside a finding (F2L
patterns) and the open row of `CaseLibrary` (Algorithms). They share the pictures, not the frame. One view would have,
from the top: the picture and name, your times (last twelve, best, against the usual), the ways to do it with yours
marked, and one button, "Practise it". The modal is nearest to that. To do it:

1. Take its body out as `CaseView` (kind, name), without the modal around it.
2. Open it from a row in the F2L patterns; `F2lWay` becomes its "ways" part for a pair, by slot.
3. In Algorithms let the row open it too, and move what only that page has (tick, own algorithms, groups) to one
   "Edit" inside it. This is the larger part: `CaseLibrary` also edits.

It touches the files of three others and changes no exercise, so it was left out.
