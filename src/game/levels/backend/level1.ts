import { acquire, Pool, sleep, type Process } from '../../../sim/engine'
import { World, type Change, type Look, type NodeState } from '../../world'

const CONNECTION_WAIT = 8
const DATABASE_LIMIT = 100

/**
 * Checkout runs out of database connections.
 *
 * leak:  a release forgets to give connections back.
 * slow:  a release added a query that reads the whole orders table.
 * spike: nothing is broken, there are just six times more customers.
 */
export class Level1 extends World {
  private servers = 3
  private readonly perServer = 10
  private conns: Pool
  private cores: Pool
  private bad = false
  private traffic = 1
  private historySeconds = 5
  private running = new Map<string, number[]>()
  private leaks: number[] = []

  looks: Look[]
  changes: Change[]
  protected voiceTexts = [
    'Stuck on “Confirming your order” for ages, then an error.',
    'Your app takes forever and then says try again.',
    'Is it just me or is checkout broken?',
    'Tried four times. Ordering from somewhere else.',
    'The menu is slow too, by the way.',
    'Hungry kids here. Please fix this.',
  ]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    this.conns = new Pool(this.sim, 30)
    this.cores = new Pool(this.sim, 8)
    const r = this.sim.random

    const released = variant === 'leak' ? -(470 + r() * 40) : variant === 'slow' ? -(170 + r() * 40) : -(22 * 3600)
    const releaseText =
      variant === 'leak'
        ? 'Release 214. Discount codes are now checked against the database at checkout.'
        : variant === 'slow'
          ? 'Release 214. Checkout now shows customers their last five orders.'
          : 'Release 213. New wording on the thank-you page.'
    const mailed = variant === 'spike' ? -(500 + r() * 60) : -(26 * 3600)

    this.log('app', 'info', '3 servers running, 10 database connections each')
    if (variant === 'spike') {
      this.orderValue = 10 // half price tonight
      for (let i = 1; i <= 8; i++) this.sim.at(mailed + 60 + i * 45, () => (this.traffic = 1 + i * 0.7))
    } else {
      this.sim.at(released, () => {
        this.bad = true
        this.log('app', 'info', 'Release 214 is live on all 3 servers')
      })
    }

    this.changes = [
      { t: released, who: 'Checkout team', text: releaseText },
      { t: mailed, who: 'Marketing', text: 'Sent “50% off tonight” to 400,000 customers.' },
      { t: -(30 * 3600), who: 'Database team', text: 'Monthly clean-up finished. No problems.' },
    ].sort((a, b) => b.t - a.t)

    const orders = 1.9 + r() * 0.2
    this.arrivals(
      () => orders * this.traffic,
      () => this.checkout(),
      () => this.settleOrder(false),
    )
    this.arrivals(
      () => 18 * this.traffic,
      () => this.browse(),
    )
    this.sim.every(5, () => {
      this.m.sample('conns', this.conns.inUse)
      this.m.sample('line', this.conns.waiting)
      this.m.sample('cpu', (this.cores.inUse / this.cores.size) * 100)
    })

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
            { title: 'Requests waiting for a connection', unit: '', points: this.m.average('line') },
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
            { title: 'Average time for one query', unit: ' s', points: this.m.average('query') },
          ],
        }),
      },
      { id: 'db.running', node: 'db', label: 'What it is doing right now', minutes: 2, view: () => ({ kind: 'table', table: this.runningTable() }) },
      this.changesLook(),
    ]
  }

  private *query(name: string, seconds: number): Process {
    const asked = this.sim.now
    const core = yield acquire(this.cores, 60)
    if (!core) return
    const active = this.running.get(name) ?? []
    this.running.set(name, active)
    const began = this.sim.now
    active.push(began)
    yield sleep(this.sim.vary(seconds))
    active.splice(active.indexOf(began), 1)
    core.pool.release(core)
    this.m.sample('query', this.sim.now - asked)
    if (seconds > 1) {
      const took = (this.sim.now - began).toFixed(1)
      this.logOften('db', 'warn', name, 35, `Slow query, ${took} s: ${name}`)
    }
  }

  private *checkout(): Process {
    const done = this.order()
    const conn = yield acquire(this.conns, CONNECTION_WAIT)
    if (!conn) {
      this.logOften('app', 'error', 'noconn', 25, `Order failed: waited ${CONNECTION_WAIT} s for a database connection, all ${this.conns.size} are in use`)
      return done(false)
    }
    if (this.bad && this.variant === 'slow') yield* this.query('find this customer’s last orders, reading all 2.1 million rows', this.historySeconds)
    yield sleep(this.sim.vary(2.4))
    yield* this.query('save the order', 0.1)
    if (this.bad && this.variant === 'leak' && this.sim.random() < 0.055) {
      const generation = this.generation
      const number = 1 + Math.floor(this.sim.random() * this.conns.size)
      this.leaks.push(this.sim.now)
      this.sim.after(150, () => {
        if (generation === this.generation) this.logOften('app', 'warn', 'held', 50, `Connection ${number} has been held for over 2 minutes by the discount check`)
      })
    } else conn.pool.release(conn)
    done(true)
  }

  private *browse(): Process {
    const conn = yield acquire(this.conns, CONNECTION_WAIT)
    if (!conn) return
    yield* this.query('load a menu', 0.04)
    conn.pool.release(conn)
  }

  private runningTable() {
    const rows = [...this.running]
      .filter(([, began]) => began.length)
      .map(([name, began]) => [name[0]!.toUpperCase() + name.slice(1), String(began.length), `${(this.sim.now - Math.min(...began)).toFixed(1)} s`])
    const idle = this.conns.inUse - this.cores.inUse - this.cores.waiting
    if (idle > 0) {
      const longest = this.leaks.length ? `${Math.max(1, Math.round((this.sim.now - this.leaks[0]!) / 60))} min` : '2.8 s'
      rows.push(['Nothing. Checkout is holding these open', String(idle), longest])
    }
    return { columns: ['Work', 'Connections', 'Longest'], rows, note: `${this.cores.inUse} of ${this.cores.size} database cores are busy.` }
  }

  node(id: string): NodeState {
    if (id === 'customers') return this.customersNode()
    if (id === 'app') return { busy: this.conns.inUse, size: this.conns.size, waiting: this.conns.waiting, caption: `${this.servers} servers` }
    return { busy: this.cores.inUse, size: this.cores.size, waiting: this.cores.waiting, caption: `${this.cores.size} cores` }
  }

  private restart(down: number) {
    this.closeDoor(down, 5)
    this.conns.reset()
    this.leaks = []
  }

  private resize() {
    this.conns.resize(Math.min(DATABASE_LIMIT, this.servers * this.perServer))
  }

  apply(action: string): string {
    switch (action) {
      case 'restart':
        this.restart(20)
        this.log('app', 'info', 'All servers restarted')
        return 'The checkout servers restarted and dropped every connection they held.'
      case 'servers':
        this.servers += 3
        this.resize()
        this.log('app', 'info', `${this.servers} servers running`)
        return `${this.servers} checkout servers are running, with ${this.conns.size} connections between them.`
      case 'rollback':
        this.restart(20)
        this.bad = false
        this.log('app', 'info', 'The previous release is live again')
        return 'The previous release is live again. The servers restarted as part of it.'
      default:
        this.restart(45)
        this.cores.reset()
        this.running.clear()
        this.log('db', 'warn', 'Database restarted, all connections closed')
        return 'The database restarted. Nobody could order while it was coming back.'
    }
  }
}
