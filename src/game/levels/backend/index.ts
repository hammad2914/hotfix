import type { LevelDef } from '../types'
import { Level1 } from './level1'
import { Level2 } from './level2'
import { Level3 } from './level3'

export const backend: LevelDef[] = [
  {
    id: 1,
    path: 'backend',
    step: 1,
    rank: 'Intern',
    headline: 'Checkout is timing out',
    alarm: 'Customers wait, then see an error. Orders are failing and it is dinner time.',
    teaser: 'One thing is wrong, and the clues point to it.',
    settle: 100,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [13, 50], tall: [50, 13] },
      { id: 'app', name: 'Checkout', wide: [49, 50], tall: [50, 48] },
      { id: 'db', name: 'Database', wide: [85, 50], tall: [50, 85] },
    ],
    edges: [
      ['customers', 'app'],
      ['app', 'db'],
    ],
    actions: [
      { id: 'restart', label: 'Restart the checkout servers', minutes: 2, again: true },
      { id: 'rollback', label: 'Undo the last release', minutes: 3 },
      { id: 'servers', label: 'Add 3 more checkout servers', minutes: 4 },
      { id: 'dbrestart', label: 'Restart the database', minutes: 3, again: true },
    ],
    causes: [
      { id: 'leak', label: 'Connections were taken and never given back' },
      { id: 'slow', label: 'A new query was too slow and kept the database busy' },
      { id: 'spike', label: 'Far more customers than usual came at once' },
      { id: 'hardware', label: 'The database machine was failing' },
    ],
    stories: {
      leak: {
        title: 'The connections that never came back',
        happened:
          'The new discount check took a [[database connection]] and forgot to return it. Only some orders use a code, so the servers ran dry slowly. A restart helps for a few minutes because it frees them all, and then the same leak starts again.',
        clue: 'Connections in use climbed in small steps while the number of orders stayed flat, and the database itself had almost nothing to do.',
        prevent: 'Give connections back in a “finally” block so it happens even on errors, and raise an alarm when a connection is held for more than a minute.',
        proof: ['app.logs', 'db.running'],
        par: 24000,
        hints: [
          'Every connection is taken. Is the database actually working hard, or are they just being held?',
          'Look at connections in use over time. Compare its shape with the number of orders.',
          'It climbs and never comes down, and it started with the last release.',
        ],
      },
      slow: {
        title: 'Reading two million rows to show five',
        happened:
          'Checkout started showing past orders. The orders table had no [[index]] on customer, so the database read every row, for every customer. Each query took 5 seconds of work and there was not enough database to go round.',
        clue: 'The database was fully busy while orders stayed normal, and one query took seconds when it should take milliseconds.',
        prevent: 'Test new queries on a table as large as the real one, and read the query plan before releasing. More servers would not help, because they all share one database.',
        proof: ['db.running', 'db.graphs'],
        par: 25000,
        hints: [
          'All connections are taken. What is the database doing with them?',
          'Open the database and see what it is working on right now.',
          'One query reads the whole table for every customer. Which change brought it in?',
        ],
      },
      spike: {
        title: 'Nothing was broken',
        happened:
          'Marketing sent a half-price offer to 400,000 people. Six times more orders arrived, and each one holds a [[database connection]] while the card is checked. Thirty connections were simply not enough.',
        clue: 'Orders started each minute shot up at the same time as the failures, and there was no release tonight to blame.',
        prevent: 'Ask marketing to warn you before a big send, let servers be added automatically, and do not hold a connection while waiting for the card check.',
        proof: ['customers.graphs'],
        par: 75000,
        hints: [
          'Before asking what broke, ask if anything else is different tonight.',
          'Look at the customers. How many orders are starting each minute?',
          'It is real demand, and the database still has room. Give checkout more capacity.',
        ],
      },
    },
    guide: {
      variant: 'slow',
      steps: [
        { open: 'db.running', say: 'Checkout waits for the database. See what keeps the database busy: open the lit clue below.' },
        { open: 'changes', say: 'Look at the top line. One question to the database reads all 2.1 million rows and takes seconds, so every other order has to wait. Did somebody add it today? Open the recent changes.' },
        { fix: 'rollback', say: 'Release 214 went live minutes before the alarm, and it looks up past orders. That is the slow question. Undo the release.' },
      ],
    },
    make: (v, s) => new Level1(v, s),
  },
  {
    id: 2,
    path: 'backend',
    step: 2,
    rank: 'Junior',
    headline: 'Everything is slow',
    alarm: 'Menus take forever to open and orders are timing out. The database is completely full of work.',
    teaser: 'Three things changed tonight. Two of them are innocent.',
    settle: 150,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [12, 50], tall: [50, 11] },
      { id: 'app', name: 'App', wide: [46, 50], tall: [50, 42] },
      { id: 'cache', name: 'Menu cache', wide: [84, 24], tall: [27, 66] },
      { id: 'db', name: 'Database', wide: [84, 76], tall: [71, 88] },
    ],
    edges: [
      ['customers', 'app'],
      ['app', 'cache'],
      ['app', 'db'],
    ],
    actions: [
      { id: 'restart', label: 'Restart the app servers', minutes: 3, again: true },
      { id: 'rollback', label: 'Undo the last release', minutes: 3 },
      { id: 'settings', label: 'Undo the loyalty settings change', minutes: 3 },
      { id: 'empty', label: 'Empty the cache', minutes: 3, again: true },
      { id: 'memory', label: 'Give the cache 4 times the memory', minutes: 5 },
      { id: 'single', label: 'Let only one request rebuild each menu', minutes: 3 },
      { id: 'servers', label: 'Add 3 more servers', minutes: 4 },
    ],
    causes: [
      { id: 'stampede', label: 'All menus left the cache at once, and everyone rebuilt them together' },
      { id: 'full', label: 'The cache filled up with something else and threw the menus out' },
      { id: 'key', label: 'The cache stopped sharing menus between customers' },
      { id: 'photos', label: 'The new photo format was too heavy' },
      { id: 'traffic', label: 'Far more customers than usual came at once' },
    ],
    stories: {
      stampede: {
        title: 'The stampede',
        happened:
          'The price update removed all 40 menus from the [[cache]] at the same moment. Hundreds of requests then tried to build the same menus together, so the database was too busy to finish any of them. With nothing finished, nothing was saved, and the next customers tried again. Engineers call this a cache stampede.',
        clue: 'Menus found in the cache dropped the moment prices were updated, and the cache log showed many requests building the same menu.',
        prevent: 'Let one request rebuild a missing menu while the others wait, and replace menus one by one instead of deleting them all. A restart works only until the next price update.',
        proof: ['cache.logs'],
        par: 21000,
        hints: [
          'The database is busy because the cache stopped helping. Find out when that happened.',
          'Line up the drop in “menus found” with the list of recent changes.',
          'The menus were all removed at once. Many requests now build the same one. Why let them?',
        ],
      },
      full: {
        title: 'Pushed out by loyalty points',
        happened:
          'Loyalty points used to be kept for a minute. Once they were kept for a day, they slowly filled the [[cache]]. When it was full it threw out whatever would expire soonest, and that was always a menu. Each rebuilt menu pushed out another one.',
        clue: 'Memory used had been climbing for 20 minutes, long before the release went out, and the trouble began the minute it reached 100%.',
        prevent: 'Raise an alarm at 80% memory, and keep important data in a cache of its own so that nothing else can push it out.',
        proof: ['cache.graphs', 'cache.logs'],
        par: 24000,
        hints: [
          'The release is the easy suspect. Check whether anything started earlier.',
          'Look at the memory of the cache over the last half hour.',
          'It is full. What is being kept for much longer than before?',
        ],
      },
      key: {
        title: 'One menu for each customer',
        happened:
          'To show favourites first, the new release saved a separate copy of each menu for every customer. Forty shared menus became thousands of private ones, so almost nobody found a ready copy and the database had to build each one.',
        clue: 'The names in the cache log had a customer number in them, and menus found in the cache fell to zero when the release went live, with memory to spare.',
        prevent: 'Keep the shared part of a page in the [[cache]] and add the personal part afterwards. Watch the share of menus found in the cache after every release.',
        proof: ['cache.logs', 'app.logs'],
        par: 24000,
        hints: [
          'The cache has room and it is running, yet nobody finds anything in it.',
          'Read the names of the menus it cannot find.',
          'Each customer now has a private copy. Which change did that?',
        ],
      },
    },
    make: (v, s) => new Level2(v, s),
  },
  {
    id: 3,
    path: 'backend',
    step: 3,
    rank: 'Engineer',
    headline: 'Payments are failing',
    alarm: 'Almost no order gets past the payment step. The payment company says everything is fine on their side.',
    teaser: 'The part that looks broken is not the part that is broken.',
    settle: 100,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [12, 50], tall: [50, 10] },
      { id: 'app', name: 'Checkout', wide: [45, 50], tall: [50, 37] },
      { id: 'pay', name: 'Payments', wide: [84, 16], tall: [25, 64] },
      { id: 'db', name: 'Database', wide: [84, 50], tall: [75, 64] },
      { id: 'email', name: 'Email', wide: [84, 84], tall: [50, 89] },
    ],
    edges: [
      ['customers', 'app'],
      ['app', 'pay'],
      ['app', 'db'],
      ['app', 'email'],
    ],
    actions: [
      { id: 'restart', label: 'Restart the checkout servers', minutes: 2, again: true },
      { id: 'rollback', label: 'Undo the last release', minutes: 3 },
      { id: 'servers', label: 'Add 3 more servers', minutes: 4 },
      { id: 'receipts', label: 'Send receipts in the background', minutes: 4 },
      { id: 'retries', label: 'Stop retrying failed payments', minutes: 3 },
      { id: 'export', label: 'Stop the accounting export', minutes: 2 },
      { id: 'backup', label: 'Switch to the backup payment company', minutes: 8 },
    ],
    causes: [
      { id: 'email', label: 'Email was slow, and checkout waited for it' },
      { id: 'retries', label: 'Our own retries kept us over the payment company’s limit' },
      { id: 'export', label: 'The accounting export blocked the orders table' },
      { id: 'company', label: 'The payment company was down' },
      { id: 'map', label: 'The new receipt with the map was broken' },
      { id: 'busy', label: 'The database had too much work' },
    ],
    stories: {
      email: {
        title: 'Waiting for the postman',
        happened:
          'Checkout sent the receipt before telling customers their order had worked. When the email company slowed down, each order sat and waited for up to 90 seconds. Soon every [[worker]] was waiting for an email and nobody was left to take payments.',
        clue: 'Payments took less than a second. Following one order showed that nearly all of its time went into the receipt.',
        prevent: 'Only make customers wait for what they need. Send receipts from a [[queue]], and give every outside call a short [[timeout]].',
        proof: ['app.steps', 'email.graphs', 'email.logs'],
        par: 27000,
        hints: [
          'Customers are being charged, so the payment itself works. What happens after it?',
          'Follow one order and see which step takes the time.',
          'The customer does not need the receipt to finish the order.',
        ],
      },
      retries: {
        title: 'Blocked by our own retries',
        happened:
          'The payment company had a problem for 100 seconds. Checkout tried each payment six times with no pause, which pushed us over their limit, so they blocked us. Every blocked payment was tried six times too, and that kept us blocked long after they had recovered. Engineers call this a retry storm.',
        clue: 'The payment company was healthy, but the calls we sent them had jumped far above their limit and stayed there while orders were normal.',
        prevent: 'Wait longer after each failed try, add some randomness, and stop trying for a while when most calls fail. That last part is called a [[circuit breaker]].',
        proof: ['pay.logs', 'pay.graphs', 'app.logs'],
        par: 26000,
        hints: [
          'Payments are refused in a moment, not slowly. Who is refusing them, and why?',
          'Compare the calls we send to the payment company with the number of orders.',
          'One order should be one call. We are sending six, and that is what keeps us blocked.',
        ],
      },
      export: {
        title: 'The report that locked the till',
        happened:
          'Accounting moved its export into the dinner rush. The export [[locks|lock]] the orders table while it reads, so no new order could be saved. Cards were charged, and then checkout waited 30 seconds for a table it could not write to.',
        clue: 'The database was nearly idle, yet dozens of queries were waiting for a [[lock]]. Not busy is not the same as healthy.',
        prevent: 'Run reports on a copy of the database, limit how long anything may hold a lock, and treat schedule changes like releases.',
        proof: ['db.running', 'db.graphs'],
        par: 20000,
        hints: [
          'Customers are being charged, so the payment itself works. What happens after it?',
          'The database is not busy. Check whether anything is waiting anyway.',
          'One job is holding the orders table. It is not a customer.',
        ],
      },
    },
    make: (v, s) => new Level3(v, s),
  },
]
