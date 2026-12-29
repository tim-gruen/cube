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

## How the cube is held

One hold for a whole session, the one the user solves in (for a white cross: yellow on top, green in front):

| Step | Before | Now |
| --- | --- | --- |
| Solves (warm-up, slow, timed): scramble | white on top | as you solve |
| Solves: solving | as you solve, so turned over after every scramble, and back after every solve | the same hold |
| Cross and first pair: scramble, planning, turning | as you solve | the same |
| Finding pairs, F2L cases, last layer, algorithm, turning | as you solve, any front for algorithms and turning | the same |
| Opening, through solves of one's own | as that solve was held: another front may be asked for | the same, and the change is shown |

Free Solve, outside a session, stays as scrambles are written: white on top, green in front. The hold stands small beside
"Scramble"; going there from the session, or back, shows the change once, not at every solve.

"Hold it to scramble" (Cross and Steps: Options; Solve: Options), once chosen by hand, goes for crosses and solves
everywhere, in the session and outside: with white on top the cube does go over in the session, and every time it says so.
A scramble typed in, and Solve without a smart cube, are always white on top. Scrambles are stored as they were.

A hold that changes cannot be missed:

- `HoldLabel` is on every page that asks for a hold, and it remembers what the hands were asked for last, on whichever
  page (`services/holdAsked`). Another one now: `HoldChange` covers the page before the first turn and shows the cube being
  turned from the old hold to the new one. With a gyroscope "Right" comes by itself; without one, or where it is wrong,
  four turns of any side or the button. Outside a session only where the cube was turned on the page before: who only looks
  around is not stopped.
- The same when the gyroscope says, before an exercise's first turn, that another colour is on top.
- The cube is taken over meanwhile: no turn made there counts.
- Between two exercises the moment shows it already, so the page does not stop once more.
- In the middle of a block only the label says it, large: the cube is looked at from all sides there.

## From one exercise to the next

`SessionMoment` covers the page: how the last one went (dots: filled passed, ring missed), which of the day's exercises
this is, the next one's picture, name and one line, and the hold. Between drill and solves, or slow and timed solves, it
covers the page as well, goes by itself after 4.5 s or with the first turn, and what it said stands large on the page until
the first try of that round (`justBegun`).

Six pictures (`practice/KindSymbol`, `exerciseKind`), the same on the plan, in the moment and beside the count: the cube
from the front, with what it is about lit in that stage's colour. Solves have a clock in the corner; slow ones and the
warm-up a crossed out one.

## Colours and pictures in the text

`<Named>{sentence}</Named>` (`practice/Named`) is the one place for it. The logic goes on returning plain sentences, which
are tested, stored and read out; `logic/practice/named` finds in them what is on the cube, and each is shown beside its
words, once per text:

| In the sentence | Shown |
| --- | --- |
| "blue-red", "white side", "white-green-red corner" | the stickers |
| "back left", "both back slots" | the place on a small cube from above, the front at the bottom |
| Cross, F2L, OLL, PLL | the word in the colour of its solve line (darker on the light page) |

The words always stay. Whatever is new and says something about the cube goes through `Named`; a bare pair without words
is `Stickers`. "Dot, line, L or cross" is a shape on top and stays plain.

Pictures instead of words, or in the place of another picture:

- Where to look: a cue that names a place has a picture of it (`logic/practice/lookAt`, `practice/LookPicture`), numbered
  where one comes after the other. It takes the place of the large symbol while a round begins, and in Lookahead it stands
  beside the cue before the first turn.
- "Four times": a side in its colour, turned round (`practice/FourTimes`), beside every sentence about that gesture.
- The first time the next pair is to be shown, a cube from above says how each slot is lifted. It replaced "Front right is
  R R'", which left three slots open.
- Passed and missed: dots (`practice/Tally`) at the end of a block and of a set of F2Ls.

## In one window

What matters now is in the window without scrolling, on a MacBook too: with the dock, tabs and bookmarks 1440 x 700 is
left of one. More may follow below, and its first line shows at the bottom edge. How a page does that:

- Say first what matters in this phase. That is little: the scramble and the cube; or the result, what to do about it
  and the next scramble. What does not matter goes below, or away. It is not made smaller.
- The page's first part is as high as the window (`SCREEN`, or `SCREEN_AND_MORE` when more follows). One part of it is
  `REST` and gets the height the text leaves; the cube in it (`CUBE_ROOM`, `cubeSide`) is as big as fits. Scramble,
  result and instruction keep their size.
- A laptop's window is wide and low: what there is to do stands beside the result, not under it. An exercise with a cube
  on the screen has the words left and the cube right (`SIDES`); the pictures of a case are at most `CASE_MOST`.
- On Cross and Steps the cube stands beside the scramble as well, so it is large and the result has the whole height.
- A better way stands there at once, under the user's own, turn under turn, with a line where they part. One press plays
  it on the page's cube; a press on a turn shows that turn. In a session as well.
- Every phase shares the same parts, so nothing moves from one to the next. No scroll box inside the page.

`bun scripts/fits.ts` plays the pages through and measures it in seven sizes. A page marks what matters with
`data-now="name"`; `scripts/fits/` says which marks a phase needs (or a CSS selector, of which the first match counts).
A new page or phase gets a line there. Not played: a DNF, because Solve never records one.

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
| | after a try | Same scramble again; where it comes by itself, Another scramble; missed twice, where a new one comes by itself, Play the better way, if there is one |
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

## The two ways on see-through cubes

After a cross that could have been shorter, both ways turn under each other where the cube stands, until the hands go on (`components/crossTraining/GlassCross`, `logic/glass/cross`). Only the centres and the four edges are in colour. A line joins edges that fit each other, a "1" marks one that a single side turn puts in beside them. Dragging turns both. The turn buttons and "Play it" work on them; the longer way goes on to its own end. Not while planning: in a solve nobody can see through the cube.
