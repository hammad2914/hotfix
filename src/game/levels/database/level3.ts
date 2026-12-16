import { sleep, type Process } from '../../../sim/engine'
import { World, type Change, type Look, type NodeState } from '../../world'

/** How many changes a copy can repeat each second. */
const REPLAY_SPEED = 12
const CLEANUP_CHANGES = 12.5
/** Share of reads that go to copy A, which is closer to the app. */
const TO_COPY_A = 0.75

interface Copy {
  name: 'A' | 'B'
  /** The last change it has repeated, counted from the start. */
  applied: number
  paused: boolean
}

/**
 * Orders are paid and saved, and then they seem to vanish. Saving works. Reading
 * happens on copies of the database, and that is where each of these goes wrong.
 *
 * backlog:  a huge clean-up writes changes faster than the copies can repeat them.
 * paused:   a long query on copy A stops it from repeating anything.
 * twomains: after an automatic switch, two app servers still write to the old main.
 */
export class Database3 extends World {
  /** Changes written to the main database so far. */
  private written = 0
  private copies: Copy[] = [
    { name: 'A', applied: 0, paused: false },
    { name: 'B', applied: 0, paused: false },
  ]
  private cleanup = false
  private dashboard: number | null = null
  private copyAInUse = true
  private thirdCopy = false
  private readMain = false
  /** The machine each app server saves to. The copies follow machine `main`. */
  private servers = [1, 1, 1]
  private main = 1
  private orderNumber = 48100

  looks: Look[]
  changes: Change[]
  protected voiceTexts = [
    'I paid and now my order doesn’t exist.',
    '“Order not found.” But I have the receipt!',
    'Ordered twice because the first one vanished.',
    'Money gone, no order. Great.',
    'My order shows up, then it’s gone again.',
    'Where is my pizza? The app says I never ordered.',
  ]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    const r = this.sim.random

    const broke = -(220 + r() * 40)
    const deleted = variant === 'backlog' ? broke : -(850 + r() * 200)
    const moved = variant === 'paused' ? broke : -(600 + r() * 200)
    const switched = variant === 'twomains' ? broke : -(5 * 3600)
    const released = -(290 + r() * 60)
    this.log('main', 'info', 'Machine 1 is the main database')
    this.sim.at(broke, () => {
      if (variant === 'backlog') {
        this.cleanup = true
        this.log('main', 'info', 'Clean-up started: deleting 40 million old orders in one go')
      }
      if (variant === 'paused') {
        this.dashboard = this.sim.now
        this.copies[0]!.paused = true
      }
      if (variant === 'twomains') {
        this.main = 2
        this.servers = [1, 1, 2]
        this.log('main', 'warn', 'Machine 1 did not answer for 20 s')
        this.log('main', 'info', 'Machine 2 is the main database now. The copies follow it')
      }
    })

    this.changes = [
      { t: deleted, who: 'Database team', text: variant === 'backlog' ? 'Started deleting all orders older than five years.' : 'Deleted 300 test orders.' },
      { t: moved, who: 'Sales team', text: variant === 'paused' ? 'The dashboard now reads a whole year from copy A in one query.' : 'The dashboard has new colours.' },
      {
        t: switched,
        who: 'Automatic',
        text: variant === 'twomains' ? 'The main database did not answer, so machine 2 took over from machine 1.' : 'Practice switch to machine 2 and back. All servers checked.',
      },
      { t: released, who: 'Web team', text: 'Release 90. The order page has a new progress bar.' },
    ].sort((a, b) => b.t - a.t)

    const orders = 1.9 + r() * 0.2
    this.arrivals(
      () => orders,
      () => this.checkout(),
      () => this.settleOrder(false),
    )
    this.sim.every(1, () => this.replay())
    this.sim.every(5, () => {
      for (const c of this.copies) this.m.sample(`behind.${c.name}`, this.behind(c))
      this.m.sample('cpu', 14 + r() * 4 + (this.cleanup ? 9 : 0))
    })

    this.looks = [
      this.customerLook(),
      { id: 'app.logs', node: 'app', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('app') }) },
      { id: 'app.servers', node: 'app', label: 'Where each server saves', minutes: 3, view: () => ({ kind: 'table', table: this.serverTable() }) },
      {
        id: 'main.graphs',
        node: 'main',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Orders saved here each minute', unit: '', points: this.m.perMinute('saved') },
            { title: 'All changes each minute', unit: '', points: this.m.perMinute('changes') },
          ],
        }),
      },
      { id: 'main.logs', node: 'main', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('main') }) },
      ...this.copies.map(
        (c): Look => ({
          id: `copy${c.name}.graphs`,
          node: `copy${c.name}`,
          label: 'Graphs',
          minutes: 2,
          view: () => ({ kind: 'charts', charts: [{ title: 'How far behind the main database', unit: ' s', points: this.m.average(`behind.${c.name}`) }] }),
        }),
      ),
      ...this.copies.map(
        (c): Look => ({
          id: `copy${c.name}.running`,
          node: `copy${c.name}`,
          label: 'What it is doing right now',
          minutes: 2,
          view: () => ({ kind: 'table', table: this.copyTable(c) }),
        }),
      ),
      this.changesLook(),
    ]
  }

  private write(changes: number) {
    this.written += changes
    this.m.count('changes', changes)
  }

  private replay() {
    this.write(1 + (this.cleanup ? CLEANUP_CHANGES : 0))
    for (const c of this.copies) if (!c.paused) c.applied = Math.min(this.written, c.applied + REPLAY_SPEED)
  }

  /** Seconds until this copy would have everything written up to now. */
  private behind(c: Copy) {
    if (c.paused && this.dashboard !== null) return this.sim.now - this.dashboard
    const left = this.written - c.applied
    return left < REPLAY_SPEED ? 0.1 : left / REPLAY_SPEED
  }

  private *checkout(): Process {
    const done = this.order()
    const number = ++this.orderNumber
    yield sleep(this.sim.vary(0.9))
    const machine = this.servers[Math.floor(this.sim.random() * 3)]!
    const here = machine === this.main
    if (here) {
      this.write(1)
      this.m.count('saved')
    }
    const position = this.written

    // The next page asks for the new order, again and again until it is there.
    const copy = this.pickCopy()
    const otherServer = this.servers[Math.floor(this.sim.random() * 3)]!
    for (let i = 0; i < 18; i++) {
      yield sleep(0.5)
      const found = this.readMain ? otherServer === machine : here && (copy === null || copy.applied >= position)
      if (found) return done(true)
    }
    const from = this.readMain ? 'the main database' : copy ? `copy ${copy.name}` : 'copy C'
    this.logOften('app', 'error', from, 25, `Order ${number} was saved, but ${from} does not have it 9 s later`)
    done(false)
  }

  /** Null is the third copy. It starts fresh, and suffers like copy B from a big clean-up. */
  private pickCopy(): Copy | null {
    const [a, b] = this.copies as [Copy, Copy]
    const n = this.sim.random()
    if (this.thirdCopy && n < 0.33) return this.cleanup || this.behind(b) > 5 ? b : null
    return this.copyAInUse && this.sim.random() < TO_COPY_A ? a : b
  }

  private serverTable() {
    return {
      columns: ['App server', 'Saves orders to', 'Reads orders from'],
      rows: this.servers.map((machine, i) => [`Server ${i + 1}`, `Machine ${machine}`, this.readMain ? `Machine ${machine}` : this.copyAInUse ? 'Copies A and B' : 'Copy B']),
      note: `The copies repeat every change from machine ${this.main}.`,
    }
  }

  private copyTable(c: Copy) {
    const rows: string[][] = []
    if (c.paused && this.dashboard !== null) {
      const minutes = `${Math.max(1, Math.round((this.sim.now - this.dashboard) / 60))} min`
      rows.push(['Sales dashboard: reading a whole year', 'Running', minutes])
      rows.push(['Repeating changes from the main database', 'Waiting until the dashboard is done', minutes])
    } else if (this.behind(c) > 3) rows.push(['Repeating changes from the main database', `Working flat out, ${Math.round(this.written - c.applied).toLocaleString('en-US')} changes to go`, ''])
    else rows.push(['Repeating changes from the main database', 'Up to date', ''])
    rows.push(['Finding orders for the app', c.name === 'A' && !this.copyAInUse ? 'Not in use' : 'Quick', '0.1 s'])
    return { columns: ['Work', 'State', 'For how long'], rows }
  }

  node(id: string): NodeState {
    const plain = (caption: string) => ({ busy: 0, size: 0, waiting: 0, caption })
    if (id === 'customers') return this.customersNode()
    if (id === 'app') return this.lastCustomers('3 servers')
    if (id === 'main') return plain(`Machine ${this.main}`)
    if (id === 'copyA') return plain(this.copyAInUse ? 'Answers reads' : 'Not in use')
    return plain('Answers reads')
  }

  apply(action: string): string {
    switch (action) {
      case 'rollback':
        return 'The order page has its old progress bar again.'
      case 'cleanup':
        if (!this.cleanup) return 'No clean-up is running, so nothing was stopped.'
        this.cleanup = false
        this.log('main', 'info', 'Clean-up stopped by hand')
        return 'The clean-up was stopped. The copies need a few minutes to work through what it already did.'
      case 'dashboard':
        if (this.dashboard === null) return 'The dashboard has no long query running.'
        this.dashboard = null
        this.copies[0]!.paused = false
        return 'The dashboard’s query was stopped. Copy A is repeating changes again, and needs a few minutes to catch up.'
      case 'copyA':
        this.copyAInUse = false
        return 'The app no longer reads from copy A.'
      case 'readmain':
        this.readMain = true
        return 'Each server now reads new orders from the same machine it saves to.'
      case 'restart':
        this.closeDoor(20, 10)
        this.servers = [this.main, this.main, this.main]
        return 'The app servers restarted and looked up the address of the main database again.'
      default:
        this.thirdCopy = true
        return 'A third copy answers reads too.'
    }
  }
}
