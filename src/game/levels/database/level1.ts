import { Cores } from '../../../sim/cores'
import { acquire, Pool, sleep, type Process } from '../../../sim/engine'
import { World, type Change, type Look, type NodeState } from '../../world'

const QUERY_LIMIT = 8
const CONNECTION_WAIT = 8
/** Seconds of work to read the whole table of addresses. */
const READ_ALL = 9
const DISHES = 60

type Query = 'menu' | 'find' | 'dish' | 'save'
const NAMES: Record<Query, string> = {
  menu: 'Load a menu',
  find: 'Find an address by phone number',
  dish: 'Load the allergies of one dish',
  save: 'Save an order',
}

/**
 * The database is at its limit.
 *
 * dropped:  a clean-up removed an index that was still needed.
 * stats:    after a big import the database plans with numbers that are out of date.
 * nplusone: a release asks for every dish of a menu in a separate query.
 */
export class Database1 extends World {
  private conns: Pool
  private cores: Cores
  private hasIndex = true
  private freshNumbers = true
  private perDish = false
  private limit = QUERY_LIMIT
  private rows = '2.1 million'
  private planBefore: string[] | null = null

  looks: Look[]
  changes: Change[]
  protected voiceTexts = [
    'Can’t order. It hangs on my address.',
    'Entering my phone number takes for ever.',
    'Everything spins and then fails.',
    'Ordering worked an hour ago. Now nothing.',
    'It said “try again later”. It is later.',
    'I only want one pizza. How hard can it be?',
  ]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    this.conns = new Pool(this.sim, 60)
    this.cores = new Cores(this.sim, 8)
    const r = this.sim.random

    const broke = -(190 + r() * 50)
    const cleaned = variant === 'dropped' ? broke : -(27 * 3600)
    const imported = variant === 'stats' ? broke : -(5 * 3600)
    const released = variant === 'nplusone' ? broke : -(21 * 3600)
    this.sim.at(broke, () => {
      if (variant === 'dropped') this.hasIndex = false
      if (variant === 'stats') {
        this.freshNumbers = false
        this.rows = '5.5 million'
        this.log('db', 'info', 'Import finished: 3.4 million new addresses')
      }
      if (variant === 'nplusone') this.perDish = true
    })

    this.changes = [
      { t: cleaned, who: 'Database team', text: variant === 'dropped' ? 'Clean-up: removed 4 indexes that looked unused, to save space.' : 'Clean-up: removed 2 empty tables.' },
      {
        t: imported,
        who: 'Data team',
        text: variant === 'stats' ? 'Imported 3.4 million addresses from QuickBite, the company we bought.' : 'Imported 40 new street names.',
      },
      { t: released, who: 'Menu team', text: variant === 'nplusone' ? 'Release 57. Menus now list the allergies of every dish.' : 'Release 56. New font for menus.' },
    ].sort((a, b) => b.t - a.t)

    const orders = 1.9 + r() * 0.2
    this.arrivals(
      () => orders,
      () => this.checkout(),
      () => this.settleOrder(false),
    )
    this.arrivals(
      () => 20,
      () => this.menu(),
    )
    this.sim.every(5, () => {
      this.m.sample('cpu', (this.cores.busy / this.cores.size) * 100)
      this.m.sample('conns', this.conns.inUse)
    })

    this.sim.at(0, () => (this.planBefore = this.planNow()))

    this.looks = [
      this.customerLook(),
      {
        id: 'app.graphs',
        node: 'app',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Database connections in use', unit: '', points: this.m.average('conns'), limit: { value: this.conns.size, label: 'limit' } },
            { title: 'Menus opened each minute', unit: '', points: this.m.perMinute('menus') },
          ],
        }),
      },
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
            { title: 'Queries each minute', unit: '', points: this.m.perMinute('queries') },
          ],
        }),
      },
      { id: 'db.queries', node: 'db', label: 'Queries that use the most time', minutes: 2, view: () => ({ kind: 'table', table: this.topQueries() }) },
      { id: 'db.plan', node: 'db', label: 'How it looks up a phone number', minutes: 3, view: () => ({ kind: 'table', table: this.plan() }) },
      this.changesLook(),
    ]
  }

  private get readsAll() {
    return !this.hasIndex || !this.freshNumbers
  }

  /** Run one query, or a few of the same kind in a row. */
  private *query(kind: Query, work: number, ended: (ok: boolean) => void, times = 1): Process {
    const began = this.sim.now
    this.m.count('queries', times)
    this.m.count(`runs.${kind}`, times)
    yield* this.cores.run(this.sim.vary(work) * times, this.limit * times, (ok) => {
      const took = this.sim.now - began
      this.m.count(`time.${kind}`, took)
      if (!ok) this.logOften('app', 'error', kind, 25, `Query cancelled after ${this.limit} s: ${NAMES[kind].toLowerCase()}`)
      ended(ok)
    })
  }

  private *menu(): Process {
    this.m.count('menus')
    const conn = yield acquire(this.conns, CONNECTION_WAIT)
    if (!conn) return
    yield* this.query('menu', 0.03, () => {})
    // Ten at a time keeps the simulation quick. The load on the database is the same.
    for (let i = 0; this.perDish && i < DISHES; i += 10) yield* this.query('dish', 0.022, () => {}, 10)
    conn.pool.release(conn)
  }

  private *checkout(): Process {
    const done = this.order()
    const conn = yield acquire(this.conns, CONNECTION_WAIT)
    if (!conn) {
      this.logOften('app', 'error', 'conn', 25, `Order failed: no database connection for ${CONNECTION_WAIT} s, all ${this.conns.size} are in use`)
      return done(false)
    }
    let ok = true
    yield* this.query('find', this.readsAll ? READ_ALL : 0.01, (fine) => (ok = fine))
    if (ok) {
      yield sleep(this.sim.vary(1))
      yield* this.query('save', 0.05, (fine) => (ok = fine))
    }
    conn.pool.release(conn)
    done(ok)
  }

  private topQueries() {
    const rows = (Object.keys(NAMES) as Query[])
      .map((kind) => ({ kind, runs: this.m.recent(`runs.${kind}`, 120) / 2.5, time: this.m.recent(`time.${kind}`, 120) / 2.5 }))
      .filter((q) => q.runs > 0)
      .sort((a, b) => b.time - a.time)
      .map((q) => [NAMES[q.kind], Math.round(q.runs).toLocaleString('en-US'), `${(q.time / q.runs).toFixed(2)} s`])
    return { columns: ['Query', 'Runs each minute', 'Time for one'], rows, note: 'The one that uses the most time in total is at the top.' }
  }

  private planNow() {
    return [
      this.hasIndex ? 'Yes' : 'No',
      this.readsAll ? 'Reads the whole table' : 'Uses the index',
      !this.hasIndex ? this.rows : this.freshNumbers ? '1' : '900',
      this.readsAll ? this.rows : '1',
    ]
  }

  private plan() {
    const now = this.planNow()
    const before = this.planBefore
    // After a fix the old plan stays next to the new one, so it can still be compared.
    const changed = before && before.join() !== now.join()
    const questions = ['Is there an index on the phone number?', 'What does the database do?', 'How many rows does it expect to read?', 'How many rows does it really read?']
    return {
      columns: changed ? ['Question', 'When the alarm rang', 'Now'] : ['Question', 'Answer'],
      rows: questions.map((q, i) => (changed ? [q, before[i]!, now[i]!] : [q, now[i]!])),
      note: 'Engineers call this the query plan. The database makes it from what it knows about the size of its tables.',
    }
  }

  node(id: string): NodeState {
    if (id === 'customers') return this.customersNode()
    if (id === 'app') return { busy: this.conns.inUse, size: this.conns.size, waiting: this.conns.waiting, caption: 'Connections to the database' }
    return { busy: this.cores.busy, size: 8, waiting: this.cores.waiting, caption: `${this.cores.size} cores`, text: `${this.cores.busy} of ${this.cores.size} busy` }
  }

  apply(action: string): string {
    switch (action) {
      case 'rollback':
        this.perDish = false
        return 'The menu pages of the previous release are live again.'
      case 'index':
        if (this.hasIndex) return 'There is already an index on the phone number, so nothing was added.'
        this.hasIndex = true
        return 'The index on the phone number is back.'
      case 'numbers':
        this.freshNumbers = true
        this.log('db', 'info', 'Counted all tables again')
        return 'The database counted its tables again and made new plans.'
      default:
        this.closeDoor(45, 10)
        this.conns.reset()
        this.cores.reset()
        this.log('db', 'warn', 'Database restarted')
        return 'The database restarted. Nobody could order while it was coming back.'
    }
  }
}
