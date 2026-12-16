import type { LevelDef } from '../types'
import { Database1 } from './level1'
import { Database2 } from './level2'
import { Database3 } from './level3'

export const database: LevelDef[] = [
  {
    id: 21,
    path: 'database',
    step: 1,
    rank: 'Intern',
    headline: 'The database is at its limit',
    alarm: 'Every core is busy and orders are failing. There are no more customers than on any other evening.',
    teaser: 'One thing is wrong, and the database can tell you what.',
    settle: 100,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [13, 50], tall: [50, 13] },
      { id: 'app', name: 'App', wide: [49, 50], tall: [50, 48] },
      { id: 'db', name: 'Database', wide: [85, 50], tall: [50, 85] },
    ],
    edges: [
      ['customers', 'app'],
      ['app', 'db'],
    ],
    actions: [
      { id: 'rollback', label: 'Undo the last release', minutes: 3 },
      { id: 'index', label: 'Add a shortcut for finding phone numbers (an index)', minutes: 5 },
      { id: 'numbers', label: 'Let the database count its tables again (statistics)', minutes: 3 },
      { id: 'dbrestart', label: 'Restart the database', minutes: 3, again: true },
    ],
    causes: [
      { id: 'dropped', label: 'An index that was still needed had been removed' },
      { id: 'stats', label: 'The database planned with out-of-date numbers' },
      { id: 'nplusone', label: 'A page ran one query for each dish instead of one for all' },
      { id: 'rush', label: 'Far more customers than usual came at once' },
      { id: 'machine', label: 'The database machine was too small' },
    ],
    stories: {
      dropped: {
        title: 'The index nobody seemed to use',
        happened:
          'The clean-up removed an [[index]] that looked unused. Checkout needed it to find an address by phone number. Without it, the database read all 2.1 million rows for every single order, and gave up after 8 seconds.',
        clue: 'One query took seconds instead of a hundredth of one, and its [[query plan]] said there was no index to use.',
        prevent: 'Before you remove an index, hide it from the database for a week. If nothing gets slower, remove it. A bigger machine would only read the whole table a little faster.',
        proof: ['db.plan'],
        par: 26000,
        hints: [
          'The database is busy. Find out which query keeps it busy.',
          'One query is far slower than the others. Ask how the database runs it.',
          'It reads the whole table because it has no shortcut. It used to have one.',
        ],
      },
      stats: {
        title: 'A map of a smaller town',
        happened:
          'The database decides how to run a query from its [[statistics]], a rough count of what is in each table. After the import they still said 900 rows. For 900 rows, reading everything is quickest, so it ignored the index and read 5.5 million.',
        clue: 'The index was there, but it was not used. The database expected 900 rows and read millions.',
        prevent: 'Refresh the statistics as the last step of every big import. When a query is suddenly slow, compare how many rows the database expects with how many it reads.',
        proof: ['db.plan'],
        par: 21000,
        hints: [
          'The database is busy. Find out which query keeps it busy.',
          'There is an index for that query. Is it being used?',
          'The database thinks the table is tiny. What made it grow tonight?',
        ],
      },
      nplusone: {
        title: 'Sixty-one questions for one menu',
        happened:
          'The new release loads a menu, and then asks for the allergies of each dish in a query of its own. With 60 dishes that makes 61 queries for one page. Each is fast. All of them together were more than the database could do. Engineers call this the [[N+1 problem]].',
        clue: 'No query was slow, but the number of queries had jumped while the number of menus opened stayed the same.',
        prevent: 'Ask for all dishes in one query. Count the queries for each page in your tests, so that a loop like this fails before it goes live.',
        proof: ['db.queries', 'db.graphs'],
        par: 16000,
        hints: [
          'Look at the slowest queries. Are any of them really slow?',
          'It is not how long they take. It is how many there are.',
          'One page now asks the same small question again and again.',
        ],
      },
    },
    guide: {
      variant: 'nplusone',
      steps: [
        { open: 'db.queries', say: 'The database has too much to do. See which questions take its time: open the lit clue below.' },
        { open: 'changes', say: 'A query is one question to the database. The top one asks about the allergies of a single dish, and it runs thousands of times a minute. Who started asking that? Open the recent changes.' },
        { fix: 'rollback', say: 'Release 57 lists the allergies of every dish, and it asks for each dish separately. Undo the release.' },
      ],
    },
    make: (v, s) => new Database1(v, s),
  },
  {
    id: 22,
    path: 'database',
    step: 2,
    rank: 'Junior',
    headline: 'Orders can’t be saved',
    alarm: 'Orders hang and then fail. The database has almost nothing to do.',
    teaser: 'Three things changed tonight. Two of them are innocent.',
    settle: 100,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [11, 50], tall: [50, 9] },
      { id: 'app', name: 'App', wide: [36, 50], tall: [50, 33] },
      { id: 'db', name: 'Database', wide: [63, 50], tall: [50, 62] },
      { id: 'report', name: 'Sales report', wide: [87, 16], tall: [26, 91] },
      { id: 'planner', name: 'Delivery planner', wide: [87, 84], tall: [74, 91] },
    ],
    edges: [
      ['customers', 'app'],
      ['app', 'db'],
      ['report', 'db'],
      ['planner', 'db'],
    ],
    actions: [
      { id: 'rollback', label: 'Undo the last release', minutes: 3 },
      { id: 'column', label: 'Cancel the change to the orders table', minutes: 2 },
      { id: 'session', label: 'End the support team’s session', minutes: 2 },
      { id: 'report', label: 'Stop the sales report', minutes: 2 },
      { id: 'connections', label: 'Allow 200 more connections', minutes: 2 },
      { id: 'cores', label: 'Move to a machine with twice the cores', minutes: 8 },
      { id: 'dbrestart', label: 'Restart the database', minutes: 3, again: true },
    ],
    causes: [
      { id: 'migration', label: 'A table change was waiting, and every order waited behind it' },
      { id: 'session', label: 'Somebody left a change by hand unfinished' },
      { id: 'deadlock', label: 'Two jobs took the same locks in opposite order' },
      { id: 'report', label: 'The sales report locked the orders by itself' },
      { id: 'work', label: 'The database had too much work' },
    ],
    stories: {
      migration: {
        title: 'The polite queue',
        happened:
          'Adding a column needs the orders table alone for a moment. The sales report was still reading it, so the change had to wait. Locks are handed out in order, so every new order then waited behind the change. The report was harmless for a quarter of an hour, until something stood in line behind it.',
        clue: 'The orders waited for the table change, and the table change waited for the report. Each was fine alone.',
        prevent: 'Give table changes a short [[lock]] timeout, such as 2 seconds, and try again later. Check for long queries before you start one.',
        proof: ['db.chain', 'db.running', 'db.logs'],
        par: 19000,
        hints: [
          'The database is not busy. So what are the orders waiting for?',
          'The report has been running for a while without any trouble. What came after it?',
          'There is a line for the orders table. See who stands at the front.',
        ],
      },
      session: {
        title: 'Gone for coffee',
        happened:
          'Somebody in support opened a [[transaction]] to correct the order numbers by hand, and never finished it. Until a transaction ends, what it changed stays locked. Every order needs the next order number, so every order waited for one person.',
        clue: 'One session was open and doing nothing, and all of the orders were waiting for it.',
        prevent: 'Let the database end sessions that sit idle inside a transaction, and make changes by hand through a small tool that always finishes them. A restart helps only until the person tries again.',
        proof: ['db.chain', 'db.running', 'db.logs'],
        par: 19000,
        hints: [
          'The database is not busy. So what are the orders waiting for?',
          'Look at what is open right now. Does anything look strange?',
          'Doing nothing can still block others, if you hold something they need.',
        ],
      },
      deadlock: {
        title: 'After you. No, after you.',
        happened:
          'The delivery planner locks the restaurant and then a driver. The new release locked the driver first. So an order could hold the driver and wait for the restaurant, while the planner held the restaurant and waited for the driver. Neither could go on. That is a [[deadlock]], and the database ends it by cancelling one of them.',
        clue: 'The database log said “deadlock”, and the first ones came right after the release.',
        prevent: 'Take locks in the same order everywhere. Keep transactions short, and try again when one is cancelled.',
        proof: ['db.logs', 'db.chain', 'app.logs'],
        par: 22000,
        hints: [
          'The database is not busy. Its log says what it does instead.',
          'Orders are cancelled by the database itself. Why would it do that?',
          'Two jobs need the same two things. Which one changed the order tonight?',
        ],
      },
    },
    make: (v, s) => new Database2(v, s),
  },
  {
    id: 23,
    path: 'database',
    step: 3,
    rank: 'Engineer',
    headline: 'Paid orders are disappearing',
    alarm: 'Customers pay, and then the app says their order does not exist. Saving works. No database reports an error.',
    teaser: 'The orders are there. The app is looking somewhere else.',
    settle: 170,
    nodes: [
      { id: 'customers', name: 'Customers', wide: [10, 50], tall: [50, 9] },
      { id: 'app', name: 'App', wide: [39, 50], tall: [50, 36] },
      { id: 'main', name: 'Main database', wide: [68, 50], tall: [50, 64] },
      { id: 'copyA', name: 'Copy A', wide: [89, 20], tall: [26, 90] },
      { id: 'copyB', name: 'Copy B', wide: [89, 80], tall: [74, 90] },
    ],
    edges: [
      ['customers', 'app'],
      ['app', 'main'],
      ['main', 'copyA'],
      ['main', 'copyB'],
    ],
    actions: [
      { id: 'rollback', label: 'Undo the last release', minutes: 3 },
      { id: 'cleanup', label: 'Stop the clean-up of old orders', minutes: 3 },
      { id: 'dashboard', label: 'Stop the sales dashboard’s query', minutes: 3 },
      { id: 'copyA', label: 'Stop reading from copy A', minutes: 3 },
      { id: 'readmain', label: 'Read new orders from where they were saved', minutes: 6 },
      { id: 'restart', label: 'Restart the app servers', minutes: 3, again: true },
      { id: 'third', label: 'Add a third copy', minutes: 7 },
    ],
    causes: [
      { id: 'backlog', label: 'A huge job wrote more changes than the copies could repeat' },
      { id: 'paused', label: 'A long query on one copy stopped it from repeating changes' },
      { id: 'twomains', label: 'Some servers still saved to the old main database' },
      { id: 'lost', label: 'The main database lost the orders' },
      { id: 'bar', label: 'The new order page was broken' },
      { id: 'payment', label: 'The payment company did not report back' },
    ],
    stories: {
      backlog: {
        title: 'Forty million goodbyes',
        happened:
          'Each change on the main database is repeated on its [[copies|replica]], one after the other. Deleting 40 million orders in one go wrote changes faster than any copy could repeat them. New orders stood in the same line, so the copies learned about them minutes too late.',
        clue: 'Both copies fell behind at the same time, and the main database was writing many times more changes than usual.',
        prevent: 'Delete in small batches with a pause after each one, and stop by yourself when the copies fall behind. Let customers read their own new order from the main database.',
        proof: ['main.graphs', 'main.logs', 'copyA.running', 'copyB.running'],
        par: 29000,
        hints: [
          'Orders are saved on one machine and read from another. Check the second one.',
          'How far behind is each copy? Compare the two.',
          'Both are behind, so the reason is on the main database. What is it writing?',
        ],
      },
      paused: {
        title: 'Do not disturb',
        happened:
          'The dashboard read a whole year of orders from copy A in one query. To give it a steady picture, the [[copy|replica]] stopped repeating changes until the query was done. Copy A froze in time. Most customers read from copy A, because it is closer to the app.',
        clue: 'Copy B was up to date and copy A was not. So the main database was fine, and something on copy A was different.',
        prevent: 'Give reports a copy of their own that customers never read from, and set a limit on how long a query may hold up the repeating.',
        proof: ['copyA.running', 'copyA.graphs'],
        par: 21000,
        hints: [
          'Orders are saved on one machine and read from another. Check the second one.',
          'How far behind is each copy? Compare the two.',
          'Only one copy is behind. What is it doing instead?',
        ],
      },
      twomains: {
        title: 'Two captains',
        happened:
          'The main database went quiet for 20 seconds, so machine 2 took over. That is called a [[failover]]. Two of the three app servers had remembered the old address, and machine 1 was awake again and happily took their orders. The copies now followed machine 2, so they never heard of them.',
        clue: 'The copies were up to date, but the main database was saving only a third of the usual orders.',
        prevent: 'Make the old main refuse new orders the moment another one takes over, and have servers look up the address again after an error. Afterwards, the orders on machine 1 have to be moved over by hand.',
        proof: ['app.servers', 'main.logs', 'main.graphs'],
        par: 15000,
        hints: [
          'Both copies are up to date, so they are not late. Do they ever get the orders?',
          'How many orders does the main database save each minute? Is that all of them?',
          'Check where each app server saves its orders.',
        ],
      },
    },
    make: (v, s) => new Database3(v, s),
  },
]
