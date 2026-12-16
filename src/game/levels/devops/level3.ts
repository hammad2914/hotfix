import { Cores } from '../../../sim/cores'
import { sleep, type Process } from '../../../sim/engine'
import { World, type Change, type Look, type NodeState } from '../../world'

const CORES_EACH = 2
/** Seconds of processor work in one order. Four servers are about two thirds busy with it. */
const WORK = 2.7
const SERVER_START = 150
/** The hasty autoscaler removes servers this long after the last ones arrived. */
const HASTE = 75

interface Centre {
  name: 'A' | 'B'
  servers: number
  cores: Cores
  /** The balancer sends orders here. */
  inUse: boolean
}

/**
 * Orders fail for two or three minutes, recover by themselves, and fail again. In
 * the quiet minutes any fix looks like the right one.
 *
 * scaler: the autoscaler removes servers as soon as they help, then misses them.
 * job:    a nightly job runs every five minutes and takes the processors.
 * link:   the line to one data centre drops, and the other one is too small alone.
 */
export class Devops3 extends World {
  private centres: [Centre, Centre]
  private hasty = false
  private coming = false
  private arrived = -Infinity
  private atLeast = 4
  private jobEvery5 = false
  private jobStopped = false
  private jobRunning = false
  private faulty = false
  private linkUp = true
  private patientCheck = false
  private allInA = false
  private lastJob = -(17 * 3600 + 37 * 60)

  looks: Look[]
  changes: Change[]
  protected voiceTexts = [
    'Worked, broke, worked, broke. Make up your mind!',
    'It is back! No, gone again.',
    'Everything is slow and then it gives up.',
    'It loaded for ages and then failed.',
    'You said it was fixed.',
    'Try in two minutes, they said. I did. Nothing.',
  ]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    const r = this.sim.random
    const centre = (name: 'A' | 'B'): Centre => ({ name, servers: 2, cores: new Cores(this.sim, 2 * CORES_EACH), inUse: true })
    this.centres = [centre('A'), centre('B')]

    const scaled = variant === 'scaler' ? -(370 + r() * 20) : -(28 * 3600)
    const planned = variant === 'job' ? -(560 + r() * 60) : -(9 * 3600)
    const released = -(700 + r() * 300)
    if (variant === 'scaler') {
      this.sim.at(scaled, () => {
        this.hasty = true
        this.atLeast = 1
        this.remove()
        this.sim.every(30, () => this.scale())
      })
    }
    if (variant === 'job') {
      this.jobEvery5 = true
      // 19:35, 19:40 and so on: the alarm rings at 19:42.
      for (let t = -420; t < 4 * 3600; t += 300) this.sim.at(t, () => this.startJob())
    }
    if (variant === 'link') {
      this.faulty = true
      const first = -(420 + r() * 20)
      this.sim.at(first, () => this.dropLink(150))
      this.sim.at(-(120 + r() * 15), () => this.dropLink(170 + r() * 20, true))
    }

    this.changes = [
      {
        t: scaled,
        who: 'Platform team',
        text: variant === 'scaler' ? 'To save money, the autoscaler now waits 1 minute before it removes idle servers. It was 15 minutes.' : 'The autoscaler now writes a longer log.',
      },
      { t: planned, who: 'Data team', text: variant === 'job' ? 'New schedule for the job that packs old photos.' : 'The job that packs old photos has a new name.' },
      { t: released, who: 'Web team', text: 'Release 45. New colours for the order button.' },
    ].sort((a, b) => b.t - a.t)

    const orders = 1.9 + r() * 0.2
    this.arrivals(
      () => orders,
      () => this.checkout(),
      () => this.settleOrder(false),
    )
    this.sim.every(5, () => {
      this.m.sample('servers', this.count())
      for (const c of this.centres) {
        this.m.sample(`cpu.${c.name}`, this.jobRunning ? 100 : c.cores.size ? (c.cores.busy / c.cores.size) * 100 : 0)
        this.m.count(`sent.${c.name}`, 0)
      }
    })
    this.sim.every(60, () => {
      if (!this.hasty && this.atLeast === 4 && this.overloaded()) this.log('scaler', 'warn', 'Wanted more servers, but 4 is the most it may use')
    })

    this.looks = [
      this.customerLook(),
      { id: 'balancer.logs', node: 'balancer', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('balancer') }) },
      {
        id: 'balancer.graphs',
        node: 'balancer',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Orders sent to data centre A each minute', unit: '', points: this.m.perMinute('sent.A') },
            { title: 'Orders sent to data centre B each minute', unit: '', points: this.m.perMinute('sent.B') },
          ],
        }),
      },
      ...this.centres.map(
        (c): Look => ({
          id: `centre${c.name}.graphs`,
          node: `centre${c.name}`,
          label: 'Graphs',
          minutes: 2,
          view: () => ({ kind: 'charts', charts: [{ title: 'How busy the servers are', unit: '%', max: 100, points: this.m.average(`cpu.${c.name}`) }] }),
        }),
      ),
      ...this.centres.map(
        (c): Look => ({
          id: `centre${c.name}.work`,
          node: `centre${c.name}`,
          label: 'What runs on the servers',
          minutes: 3,
          view: () => ({ kind: 'table', table: this.work() }),
        }),
      ),
      {
        id: 'scaler.graphs',
        node: 'scaler',
        label: 'Graphs',
        minutes: 2,
        view: () => ({ kind: 'charts', charts: [{ title: 'Servers running', unit: '', points: this.m.average('servers') }] }),
      },
      { id: 'scaler.logs', node: 'scaler', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('scaler') }) },
      this.changesLook(),
    ]
    this.log('scaler', 'info', '4 servers are running')
    this.log('balancer', 'info', 'Data centres A and B both answer')
  }

  private count() {
    return this.centres[0].servers + this.centres[1].servers
  }

  private overloaded() {
    return this.jobRunning || this.centres.some((c) => c.inUse && c.cores.active > c.cores.size * 3)
  }

  /** Spread `servers` over the data centres and give each its processors. */
  private place(servers = this.count()) {
    const [a, b] = this.centres
    a.servers = this.allInA ? servers : Math.ceil(servers / 2)
    b.servers = servers - a.servers
    for (const c of this.centres) c.cores.size = c.servers * CORES_EACH * (this.jobRunning ? 0.2 : 1)
  }

  private scale() {
    if (!this.hasty || this.coming || this.sim.now < this.arrived + 20) return
    if (this.overloaded()) {
      this.coming = true
      this.log('scaler', 'warn', 'Servers are too busy. Starting 3 more, ready in 2 to 3 minutes')
      this.sim.after(SERVER_START, () => {
        this.coming = false
        if (!this.hasty) return
        this.arrived = this.sim.now
        this.place(this.count() + 3)
        this.log('scaler', 'info', `${this.count()} servers are running`)
      })
    } else if (this.count() > this.atLeast && this.sim.now >= this.arrived + HASTE) this.remove()
  }

  private remove() {
    const extra = this.count() - this.atLeast
    this.place(this.atLeast)
    this.log('scaler', 'info', `Servers have time to spare. Removed ${extra}, ${this.atLeast} is running`)
  }

  private startJob() {
    if (!this.jobEvery5) return
    this.jobRunning = true
    this.lastJob = this.sim.now
    this.place()
    this.sim.after(150, () => this.endJob())
  }

  private endJob() {
    if (!this.jobRunning) return
    this.jobRunning = false
    this.place()
  }

  private dropLink(seconds: number, goOn = false) {
    if (!this.faulty) return
    this.linkUp = false
    const [, b] = this.centres
    this.sim.after(10, () => {
      if (this.linkUp || this.patientCheck) return
      b.inUse = false
      if (b.servers) this.log('balancer', 'warn', 'Data centre B does not answer. Sending everything to A')
    })
    this.sim.after(seconds, () => {
      this.linkUp = true
      if (!b.inUse && b.servers) this.log('balancer', 'info', 'Data centre B answers again. Sharing the orders between A and B')
      b.inUse = true
    })
    if (goOn) this.sim.after(seconds + 70 + this.sim.random() * 80, () => this.dropLink(120 + this.sim.random() * 60, true))
  }

  private *checkout(): Process {
    const done = this.order()
    const [a, b] = this.centres
    const toB = b.inUse ? b.servers / (a.servers + b.servers) : 0
    const centre = this.sim.random() < toB ? b : a
    this.m.count(`sent.${centre.name}`)
    yield sleep(this.sim.vary(0.2))
    if (centre === b && !this.linkUp) {
      this.logOften('balancer', 'error', 'lost', 30, 'No answer from data centre B for an order')
      return done(false)
    }
    let ok = false
    yield* centre.cores.run(this.sim.vary(WORK), 9.5, (finished) => (ok = finished))
    if (!ok) this.logOften('balancer', 'error', centre.name, 30, `Order failed: data centre ${centre.name} took longer than 9 s`)
    done(ok)
  }

  private work() {
    const ago = this.sim.now - this.lastJob
    const last = ago < 60 ? 'Just now' : ago < 3600 ? `${Math.round(ago / 60)} min ago` : 'Last night'
    return {
      columns: ['Work', 'When it runs', 'Last started', 'Takes'],
      rows: [
        ['The app', 'Always', '', ''],
        ['Pack old photos', this.jobStopped ? `Switched off. It was ${this.variant === 'job' ? 'every 5 minutes' : 'every night at 2:05'}` : this.jobEvery5 ? 'Every 5 minutes' : 'Every night at 2:05', last, '2.5 min, all processors'],
        ['Delete old log files', 'Every night at 3:00', 'Last night', '5 s'],
      ],
    }
  }

  node(id: string): NodeState {
    if (id === 'customers') return this.customersNode()
    if (id === 'balancer') return this.lastCustomers('Shares out the orders')
    if (id === 'scaler') return { busy: 0, size: 0, waiting: 0, caption: this.count() === 1 ? '1 server running' : `${this.count()} servers running` }
    const c = this.centres[id === 'centreA' ? 0 : 1]
    return { busy: 0, size: 0, waiting: 0, caption: c.servers === 1 ? '1 server' : `${c.servers || 'No'} servers`, down: c.servers === 0 }
  }

  apply(action: string): string {
    switch (action) {
      case 'rollback':
        return 'The order button has its old colours again.'
      case 'scaler':
        this.hasty = false
        this.atLeast = 4
        this.place(Math.max(4, this.count()))
        this.log('scaler', 'info', `Old settings are back. ${this.count()} servers are running`)
        return 'The autoscaler waits 15 minutes again before it removes a server.'
      case 'fixed':
        this.hasty = false
        this.atLeast = 8
        this.place(8)
        this.log('scaler', 'info', 'Switched off by hand. 8 servers are running')
        return 'The autoscaler is off, and 8 servers are running.'
      case 'job':
        this.jobEvery5 = false
        this.jobStopped = true
        this.endJob()
        return 'The job that packs old photos was stopped and taken off the schedule.'
      case 'move':
        this.allInA = true
        this.place()
        return 'All servers are in data centre A now.'
      case 'patient':
        this.patientCheck = true
        this.centres[1].inUse = true
        return 'The balancer now waits 5 minutes before it gives up on a data centre.'
      default:
        this.closeDoor(20, 10)
        for (const c of this.centres) c.cores.reset()
        return 'All servers restarted.'
    }
  }
}
