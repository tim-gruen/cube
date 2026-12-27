# 16. The practice data on GitHub

Everything practised is kept in the browser, and there are two computers. Settings → **Keep my data on GitHub** saves it to a private repository of the user's own. The coach's reviewer reads it from there, and the other computer gets it from there. Without it nothing changes: no request leaves the page.

## Setting it up

1. Make a private repository on GitHub (an empty one is fine).
2. Settings → Keep my data on GitHub: type `owner/name`, then follow “make one on GitHub”. On that page choose “Only select repositories” and the repository; the right (Contents: read and write) and the time (366 days) are filled in. GitHub has no address for choosing the repository.
3. Paste the token, press Connect. The same on the other computer, best with a token of its own.

Connect tests at once: is the token good, is the repository there, is it private, may the token write. A public repository is refused, at every save again. For a wrong name and for a token without access GitHub gives the same answer, so the page names both.

The token is in this browser's localStorage (`nact_github`) and in the Authorization header, nowhere else: that key is in no backup and in no saved copy, and errors are words of our own. All sites under the same `github.io` address share that storage, so another page published there could read it. That is one more reason for a token that opens this one repository only.

## What is there

```
devices/<computer>/state.json          who it is, how much there is, settings, sessions, the coach's plans
devices/<computer>/algorithms.json     the algorithm sets with their times
devices/<computer>/deleted.jsonl       what was deleted there
devices/<computer>/solves/<day>.jsonl  the solves of that day (UTC), a line each, with every turn and its time
devices/<computer>/tries/<day>.jsonl   the tries of the exercises
devices/<computer>/tracks/<day>.jsonl  how the cube was held
```

A computer writes only in its own folder (`mac-chrome-1a2b`), so two can't overwrite each other. A line is a record as the database keeps it (`services/dbKinds`), the keys in `state.json` are those of a backup file (`logic/backupKeys`).

A save is one commit: it appears whole or not at all. Files are compared by the names git gives them, and only those that differ are sent. A day that is over never differs again, so a save is today's files and `state.json`. If the other computer saved in the same moment, GitHub refuses to move the branch, and the save is made again on top of it.

**Size**, measured with solves from a real backup and changed times (240 practice days, 5,760 solves, 3,840 tries, four saves a day):

| | |
| --- | ---: |
| Files at the end of the year | 41 MB (solves 27, gyro 9, tries 5.5) |
| Sent with each save | 0.25 MB on average |
| History, 960 commits, packed well by git | 12 MB |
| History, no version packed against another | 44 MB |

GitHub recommends staying under 1 GB. How GitHub itself packs it is not known; between the last two lines.

## When

Ten seconds after the page was opened; at the end of a session; when the cube has been still for three minutes; when the page is hidden. Only if something has changed, and never while a clock runs. What the other computer did waits until the cube has been still for 6 seconds with no case to look at (or three minutes, whatever is open). The work is done in a worker. With 5,000 solves, connecting and the first save caused no long task on the page (Edge, a desktop). Getting 5,000 solves of the other computer for the first time took 6 seconds, with the page busy for 0.2 to 0.3 s twice; after that only new ones come. What failed is tried again after 1, 5, 15 and 60 minutes, and at once when the browser is back online. If only the user can put it right (an expired token), it is not tried again until the page is opened anew, and the header says so.

## Between the computers

“Also bring in what I did on my other computer” is on unless switched off.

- **Solves and tries** are joined by their id. One that is here stays as it is. **What is missing on the other side is never a reason to delete.**
- **Deletions** go across, whoever made the solve. Not if more than 20 went at once, everything was cleared, or a backup was restored: that is about one browser. The same for several at once from before the computer was first connected, as older versions did not note why they went. The other computer then keeps its copies, and saves them from then on in its own folder. A solve brought in from a file after it was deleted stays, whatever the clocks say.
- **Edits** (don't count, another session) stay on the computer they were made on.
- **Sessions** are joined by name, as when a backup is added.
- **The coach's plan** stays with its computer: today's plan, the goal and the length are never touched, and what was done elsewhere does not tick off a block here. Only the plans of days that are over, and that have no plan here, are taken, so that the coach knows what was practised. The findings are made from the solves of both. So nothing flips to and fro: a plan has one owner.
- **Check-ups** are joined by id.
- **Settings and the times of the algorithm drill** are saved but not joined: those times have no ids, and adding them up would count them twice.

If a file of the other computer has fewer solves than before and no deletion says why (edited by hand, damaged), this computer saves its copies of them in its own folder. Lines that are no solves do not come in.

If there is no room in the browser for what the other computer did, what is here is saved all the same, and the settings say so.

If the browser has lost this computer's data but still knows the connection, it is taken back from its own folder. If it has lost all, connecting again makes a new folder, and the old one is read as another computer's.

A newer version of the site may write a newer format (`v` in `state.json`). An older one then leaves that folder alone and says that the page should be loaded again; it does not write over its own folder either.

## Reading it

```
bun scripts/pull-data.ts <owner/name>     into C:/Projects/cube-data, with the login of the GitHub CLI
bun scripts/day.ts [date] [device]        one day, for a review
bun scripts/day.ts backup.json [date]     the same from a backup file
```

`pull-data` refuses a folder inside this repository, which is public. `day` puts the solves of all computers together and marks those that were not done on the one with the plan; with a `device` it takes only that one.

## In the code

`logic/githubSync/files` (what the files look like), `services/githubSync` (`api` GitHub, `store` the database, `run` a round, `sync.worker`), `services/githubSave` (when), `services/githubLink` (repository, token, how it went), `components/GithubSection`. `githubSave.alone` holds when it may happen at all. The tests in `githubSync/run.test` run two computers against a GitHub in memory (`testing/fakeGithub`): the line dead at every single call, half files, clocks years wrong, a newer version on the other side, restored backups, two tabs, two saves at once, and two histories with every step at random. It was also played once against the real GitHub (27 December 2026).
