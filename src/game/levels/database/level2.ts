import { acquire, Pool, sleep, type Process, type Ticket } from '../../../sim/engine'
import { Lock } from '../../../sim/lock'
import { World, type Change, type Look, type NodeState } from '../../world'

const LOCK_WAIT = 12
/** After this long the database checks whether two transactions wait for each other. */
const DEADLOCK_CHECK = 1

/**
 * Orders cannot be saved, and the database has almost nothing to do.
 *
 * migration: a change to the orders table waits for a report, and all orders wait behind it.
 * session:   somebody's unfinished transaction holds a row that every order needs.
 * deadlock:  a release takes two locks in the opposite order from the delivery planner.
 */
export class Database2 extends World {
  private orders: Lock
  private numbers: Pool
  private restaurant: Pool
  private driver: Pool
  private driverFirst = false
  private saving = 0
  private report: { since: number; ticket: Ticket | null } | null = null
  private migration: { since: number; cancel: () => void } | null = null
  private session: { since: number; ticket: Ticket | null } | null = null
  private wanted = { report: true, migration: false, session: false }
  private connections = 100

  looks: Look[]
  changes: Change[]
  protected voiceTexts = [
    'It hangs on “Saving your order”.',
    'The menu is fast, but ordering never finishes.',
    'Pressed “Order” five minutes ago. Still turning.',
    '“Your order could not be saved.” Why not?',
    'Browsing works. Buying doesn’t.',
    'Please just take my order.',
  ]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    this.orders = new Lock(this.sim)
    this.numbers = new Pool(this.sim, 1)
    this.restaurant = new Pool(this.sim, 1)
    this.driver = new Pool(this.sim, 1)
    const r = this.sim.random

    const broke = -(190 + r() * 50)
    const released = variant === 'deadlock' ? broke : -(420 + r() * 300)
    const column = variant === 'migration' ? broke : -(700 + r() * 200)
    const support = variant === 'session' ? broke : -(500 + r() * 300)
    this.sim.at(-(1000 + r() * 60), () => this.startReport())
    this.sim.at(broke, () => {
      if (variant === 'deadlock') this.driverFirst = true
      if (variant === 'migration') {
        this.wanted.migration = true
        this.startMigration()
      }
      if (variant === 'session') {
        this.wanted.session = true
        this.startSession()
      }
    })

    this.changes = [
      { t: released, who: 'Orders team', text: variant === 'deadlock' ? 'Release 73. Checkout now reserves a driver first, and then the restaurant.' : 'Release 73. New picture on the thank-you page.' },
      { t: column, who: 'Data team', text: variant === 'migration' ? 'Adding a “gift note” column to the orders table.' : 'Added a new, separate table for gift notes. Done in a second.' },
      {
        t: support,
        who: 'Support team',
        text: variant === 'session' ? 'Correcting the order numbers by hand, directly in the database.' : 'Corrected one restaurant’s address by hand. Saved and closed.',
      },
    ].sort((a, b) => b.t - a.t)

    const rate = 1.9 + r() * 0.2
    this.arrivals(
      () => rate,
      () => this.checkout(),
      () => this.settleOrder(false),
    )
    this.arrivals(
      () => 2,
      () => this.planDelivery(),
    )
    this.sim.every(5, () => {
      this.m.sample('cpu', 11 + r() * 4)
      this.m.sample('waiting', this.waiting())
    })

    this.looks = [
      this.customerLook(),
      { id: 'app.logs', node: 'app', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('app') }) },
      {
        id: 'db.graphs',
        node: 'db',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'How busy the database is', unit: '%', max: 100, points: this.m.average('cpu') },
            { title: 'Transactions waiting for a lock', unit: '', points: this.m.average('waiting') },
          ],
        }),
      },
      { id: 'db.logs', node: 'db', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('db') }) },
      { id: 'db.running', node: 'db', label: 'What is open right now', minutes: 2, view: () => ({ kind: 'table', table: this.openNow() }) },
      { id: 'db.chain', node: 'db', label: 'Who is waiting for whom', minutes: 4, view: () => ({ kind: 'table', table: this.chain() }) },
      {
        id: 'report.runs',
        node: 'report',
        label: 'Its last runs',
        minutes: 1,
        view: () => ({
          kind: 'table',
          table: {
            columns: ['Evening', 'Took', 'Orders failed meanwhile'],
            rows: [
              ['Tonight', this.report ? `${this.age(this.report.since)} so far` : 'Stopped', 'Yes'],
              ['Yesterday', '52 min', 'No'],
              ['Two days ago', '49 min', 'No'],
              ['Three days ago', '55 min', 'No'],
            ],
            note: 'It reads all orders of this year and changes nothing.',
          },
        }),
      },
      {
        id: 'planner.graphs',
        node: 'planner',
        label: 'Graphs',
        minutes: 2,
        view: () => ({ kind: 'charts', charts: [{ title: 'Deliveries planned each minute', unit: '', points: this.m.perMinute('planned') }] }),
      },
      this.changesLook(),
    ]
  }

  private waiting() {
    return this.orders.waiting + this.numbers.waiting + this.restaurant.waiting + this.driver.waiting
  }

  private startReport() {
    const report: { since: number; ticket: Ticket | null } = { since: this.sim.now, ticket: null }
    this.report = report
    this.orders.shared.request(Infinity, (t) => (report.ticket = t))
    this.log('db', 'info', 'Sales report started: reading all orders of this year')
  }

  private startMigration() {
    const since = this.sim.now
    const cancel = this.orders.alone.request(Infinity, (ticket) => {
      if (!ticket) return
      // It has the table alone at last. Adding the column takes a moment.
      this.sim.after(4, () => {
        ticket.pool.release(ticket)
        this.migration = null
        this.wanted.migration = false
        this.log('db', 'info', 'Column “gift note” added to orders')
      })
    })
    this.migration = { since, cancel }
    this.log('db', 'info', 'Change to the orders table: waiting to have the table alone')
  }

  private startSession() {
    const session: { since: number; ticket: Ticket | null } = { since: this.sim.now, ticket: null }
    this.session = session
    this.log('db', 'info', 'Support session: opened a transaction and changed the next order number')
    this.numbers.request(60, (t) => (session.ticket = t))
  }

  private *checkout(): Process {
    const done = this.order()
    this.saving++
    let ok = false
    yield* this.save(() => (ok = true))
    this.saving--
    done(ok)
  }

  private *save(finished: () => void): Process {
    const table = yield acquire(this.orders.shared, LOCK_WAIT)
    if (!table) return this.gaveUp('the orders table')
    const number = yield acquire(this.numbers, LOCK_WAIT)
    if (!number) {
      table.pool.release(table)
      return this.gaveUp('the next order number')
    }
    yield sleep(0.02)
    number.pool.release(number)
    yield* this.takeBoth(this.driverFirst, 'order', finished)
    table.pool.release(table)
  }

  /** Reserve the restaurant and a driver. Both stay locked until the end. */
  private *takeBoth(driverFirst: boolean, who: 'order' | 'planner', finished: () => void): Process {
    const [one, two] = driverFirst ? [this.driver, this.restaurant] : [this.restaurant, this.driver]
    const first = yield acquire(one, LOCK_WAIT)
    if (!first) {
      if (who === 'order') this.gaveUp(driverFirst ? 'a driver' : 'the restaurant')
      return
    }
    yield sleep(this.sim.vary(0.06))
    // Whoever holds the second lock can only be waiting if it waits for our first one.
    const second = yield acquire(two, DEADLOCK_CHECK)
    if (second) {
      yield sleep(this.sim.vary(0.06))
      second.pool.release(second)
      finished()
    } else {
      this.logOften('db', 'error', 'deadlock', 25, 'Deadlock: two transactions wait for each other. One was cancelled')
      if (who === 'order') this.logOften('app', 'error', 'deadlock', 25, 'Order failed: the database cancelled it (deadlock)')
    }
    first.pool.release(first)
  }

  private *planDelivery(): Process {
    yield* this.takeBoth(false, 'planner', () => this.m.count('planned'))
  }

  private gaveUp(what: string) {
    this.logOften('app', 'error', what, 25, `Order failed: waited ${LOCK_WAIT} s for ${what}`)
    this.logOften('db', 'warn', what, 30, `A transaction waited over 10 s for a lock on ${what}`)
  }

  private age(since: number) {
    return `${Math.max(1, Math.round((this.sim.now - since) / 60))} min`
  }

  private openNow() {
    const rows: string[][] = []
    if (this.report) rows.push(['Sales report', 'Reading orders', this.age(this.report.since)])
    if (this.migration) rows.push(['Table change: add “gift note”', 'Waiting', this.age(this.migration.since)])
    if (this.session) rows.push(['Support session', 'Open, doing nothing', this.age(this.session.since)])
    if (this.saving) rows.push([`${this.saving} ${this.saving === 1 ? 'order' : 'orders'}`, this.saving > 3 ? 'Waiting' : 'Saving', this.saving > 3 ? `up to ${LOCK_WAIT} s` : '0.1 s'])
    rows.push(['Delivery planner', this.driverFirst ? 'Waiting' : 'Working', this.driverFirst ? `up to ${LOCK_WAIT} s` : '0.1 s'])
    return { columns: ['Who', 'Doing what', 'For how long'], rows }
  }

  private chain() {
    const orders = `${Math.max(1, this.saving)} ${this.saving > 1 ? 'orders' : 'order'}`
    const rows: string[][] = []
    if (this.migration) {
      rows.push([orders, 'The table change', 'The orders table'])
      rows.push(['The table change', 'The sales report', 'The orders table, alone'])
      rows.push(['The sales report', 'Nobody. It is reading', ''])
    } else if (this.session) {
      rows.push([orders, 'The support session', 'The next order number'])
      rows.push(['The support session', 'Nobody. It was never finished', ''])
    } else if (this.driverFirst) {
      rows.push(['An order, holding the driver', 'The delivery planner', 'The restaurant'])
      rows.push(['The delivery planner, holding the restaurant', 'The same order', 'The driver'])
    } else rows.push(['Nobody', '', ''])
    return { columns: ['Who waits', 'For whom', 'For what'], rows }
  }

  node(id: string): NodeState {
    const plain = (caption: string) => ({ busy: 0, size: 0, waiting: 0, caption })
    if (id === 'customers') return this.customersNode()
    if (id === 'app') return plain('3 servers')
    if (id === 'db') {
      const waiting = this.waiting()
      return { busy: 1, size: 8, waiting, caption: '8 cores' }
    }
    if (id === 'report') return plain(this.report ? `Running for ${this.age(this.report.since)}` : 'Stopped')
    return plain('Sends out drivers')
  }

  apply(action: string): string {
    switch (action) {
      case 'rollback':
        this.driverFirst = false
        return 'Release 72 is live again.'
      case 'column':
        if (!this.migration) return 'No table change is waiting, so nothing was cancelled.'
        this.wanted.migration = false
        this.migration.cancel()
        this.migration = null
        this.log('db', 'info', 'Change to the orders table cancelled by hand')
        return 'The change to the orders table was cancelled. The column can be added another day.'
      case 'session':
        if (!this.session) return 'No support session is open.'
        this.wanted.session = false
        if (this.session.ticket) this.session.ticket.pool.release(this.session.ticket)
        this.session = null
        this.log('db', 'info', 'Support session ended by hand, its changes were undone')
        return 'The support session was ended and its unfinished change was undone.'
      case 'report':
        this.wanted.report = false
        if (this.report?.ticket) this.report.ticket.pool.release(this.report.ticket)
        this.report = null
        this.log('db', 'info', 'Sales report stopped by hand')
        return 'The sales report was stopped.'
      case 'connections':
        this.connections += 200
        return `The database now accepts ${this.connections} connections.`
      case 'cores':
        this.closeDoor(20, 10)
        return 'The database runs on a machine with 16 cores. Nobody could order during the move.'
      default: {
        this.closeDoor(45, 10)
        for (const lock of [this.orders, this.numbers, this.restaurant, this.driver]) lock.reset()
        this.report = null
        this.migration = null
        this.session = null
        this.log('db', 'warn', 'Database restarted, everything open was closed')
        // Nobody told the people and tools behind these to stop, so they try again.
        this.sim.after(70, () => this.wanted.report && !this.report && this.startReport())
        this.sim.after(260, () => this.wanted.migration && !this.migration && this.startMigration())
        this.sim.after(260, () => this.wanted.session && !this.session && this.startSession())
        return 'The database restarted and closed everything that was open. Nobody could order meanwhile.'
      }
    }
  }
}
