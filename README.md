# Hotfix

**[Play it in your browser](https://hotfix-game.vercel.app/)**, free and with no sign-up.

![The first page: a motorway at dusk, where the lights of failing orders are red](docs/landing.jpg)

A game about finding out why an app broke. You are the engineer on call for PizzaNow, a made-up pizza company. Orders are failing, money is draining away, and you have to find the cause, fix it and make sure it stays fixed.

There are four paths, **Backend**, **Frontend**, **Database** and **DevOps**, with 3 levels each and 36 different outages. The fifth, **Mix**, takes its calls from all of them and does not say whose problem it is until the end.

## Run it

```
npm install
npm run dev      # http://localhost:5050
npm test         # plays every fix on every outage
npm run build
```

## How a game works

![The game: the broken app as a lit city, with graphs and possible fixes below it](docs/game.jpg)

1. The alarm rings. You see the app as evening traffic: orders are lights, and the failed ones turn back red.
2. You open graphs, logs and recent changes. Each one costs a few minutes of game time. They lie under each other on one clock, so you can see what went wrong first.
3. You try a fix. Some only hide the problem for a while. The fixes appear once you have opened a clue.
4. When orders go through again, you close the incident and name the real cause.
5. The game then plays the next 30 minutes. If the real problem is still there, it breaks again.

A bar under the picture always says which step you are on (find clues, fix it, prove it) and what to do now. A new player's first call is guided: the game walks them through one easy outage, and “Show me how to play again” on the levels page brings that call back. Click any part on the picture to read what it does.

The first page (`src/ui/Landing.tsx`) says what the game is. It is one night: the motorway at dusk, the game, the twelve alarms, a wrong fix, and the same motorway at dawn. Nothing on it is an image: the motorway is drawn in 3D by `src/ui/road.ts` with plain WebGL, and the game screen, the numbers and the graph come from the real simulator. The levels have a page of their own (`#levels`).

Time only moves when you do something, so you can read and think as long as you like.

To close an incident you name the cause **and** point to the evidence that proves it, out of what you have opened. A recent change is a suspect, not proof.

There are 3 marks: it stayed fixed, you named the right cause and proved it first time, and you lost less than the target. The next level opens with 2 marks, and one of them must be for the cause.

## The outages

Each level has one alarm and three possible causes. The game picks one, so answers cannot simply be copied.

| | Intern | Junior | Engineer |
|---|---|---|---|
| **Backend** | Checkout is timing out | Everything is slow | Payments are failing |
| **Frontend** | Customers see a white page | People tap and nothing happens | Customers can't pay, yet all is green |
| **Database** | The database is at its limit | Orders can't be saved | Paid orders are disappearing |
| **DevOps** | The servers keep restarting | Most orders fail, some go through | It fixes itself, then breaks again |

<details>
<summary>Show the causes (spoilers: play first!)</summary>

**Backend**

| Level | The alarm | Possible causes |
|---|---|---|
| 1 Intern | Checkout is timing out | Connection leak, slow query with no index, sudden rush of customers |
| 2 Junior | Everything is slow | Cache stampede, cache full, cache key made different for each customer |
| 3 Engineer | Payments are failing | Slow email service, retry storm, table locked by a report |

**Frontend**

| Level | The alarm | Possible causes |
|---|---|---|
| 1 Intern | Customers see a white page | Old page asking for deleted files, crash on missing data, outside script blocking the page |
| 2 Junior | People tap and nothing happens | Script too large for phones, page drawing itself all the time, listeners that are never removed |
| 3 Engineer | Customers can't pay, yet all is green | Security rules blocking the payment form, cookie too large, login renewed four times at once |

**Database**

| Level | The alarm | Possible causes |
|---|---|---|
| 1 Intern | The database is at its limit | Index removed by mistake, out-of-date table statistics, one query for each dish (N+1) |
| 2 Junior | Orders can't be saved | Table change stuck behind a report, transaction left open by a person, deadlock |
| 3 Engineer | Paid orders are disappearing | Copies far behind after a huge delete, copy paused by a long query, two main databases after a failover |

**DevOps**

| Level | The alarm | Possible causes |
|---|---|---|
| 1 Intern | The servers keep restarting | Memory leak, disks full of logs, health check that is too strict |
| 2 Junior | Most orders fail, some go through | Expired certificate, changed password that some servers never read, release stopped halfway with a missing setting |
| 3 Engineer | It fixes itself, then breaks again | Autoscaler that removes servers too early, nightly job running every 5 minutes, data centre that keeps dropping out |

</details>

**Mix** has no outages of its own. Each call is one of the 12 outages of that rank, new ones first, and not from the same team twice in a row.

## Why it feels real

Nothing on the screen is scripted. `src/sim` is a small *discrete-event simulator*: a program that moves from one event to the next, such as "a customer arrives" or "a query finishes". Every request takes a real place in a line, waits, and gives up if it waits too long. The graphs, the logs and the money lost all come from that.

So the right and wrong fixes are not a list of answers either. Restarting a leaking app helps for a few minutes because the leak really does start filling it up again.

## Where things are

| Folder | What is in it |
|---|---|
| `src/sim` | The simulator and the measurements. Knows nothing about pizza. |
| `src/game/levels` | A folder for each path: one file for each level, and `index.ts` with the words, fixes and answers |
| `src/game/incident.ts` | The rules: time, money, fixes, closing, marks |
| `src/game/parts.ts` | What each part on the picture does, in one line |
| `src/game/progress.ts` | What is saved in the browser, and which outage comes next |
| `src/ui` | The screens. `map.ts` is the camera and says where every part stands, `sky.ts` and `ground.ts` paint the city, the roads and the gates, `Traffic.tsx` decides where every light goes, `lights.ts` draws them on the graphics card (WebGL), `Timeline.tsx` is the evidence |
| `tests` | Plays every fix on every outage, with several random versions, and checks the simulator's locks and cores |

## Adding an outage

1. Make the fault happen inside the level's simulation, a few minutes before time 0.
2. Add its story, hints, target and proof to the `index.ts` of its path. Proof is the evidence that shows this cause and no other, and at least one piece must still be readable after the fix. Give the cause a name no other outage uses.
3. If it brings a new part, explain it in `src/game/parts.ts`. Intern levels have at most four fixes, and a `guide` for the first call.
4. List the fixes that really solve it in `tests/outages.test.ts`.

The tests then check that the alarm is clearly on, that the right fixes hold for 30 minutes, and that nothing else does. While tuning, `PROBE=frontend npx vitest run tests/probe.test.ts` writes `probe.txt`, a report of what every fix does.

## Licence

All rights reserved. You may read the code and run it yourself, but ask before using it for anything else. See [LICENSE](LICENSE).
