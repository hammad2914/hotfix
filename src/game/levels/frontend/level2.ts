import { sleep, type Process } from '../../../sim/engine'
import { World, type Change, type Look, type NodeState } from '../../world'

interface Device {
  name: 'Phone' | 'Laptop'
  /** Megabytes a second. */
  network: number
  /** How fast it works, where 1 is a normal phone. */
  speed: number
}

const PHONE: Device = { name: 'Phone', network: 0.4, speed: 1 }
const LAPTOP: Device = { name: 'Laptop', network: 4, speed: 4 }
const SMALL = 0.6
const LARGE = 9
/** Seconds of phone work to read one megabyte of script. */
const READ_SCRIPT = 0.9
const TAPS = 5
/** Share of customers on a phone. */
const ON_PHONES = 0.8
/** Nobody taps a button and waits longer than this. */
const TAP_LIMIT = 4
const AGES = [
  { label: 'Under 2 minutes', upTo: 120 },
  { label: '2 to 5 minutes', upTo: 300 },
  { label: '5 to 10 minutes', upTo: 600 },
  { label: 'Over 10 minutes', upTo: Infinity },
]

interface Visit {
  t: number
  device: Device['name']
  age: number
  tap: number | null
  ok: boolean
}

/**
 * People tap and nothing happens, while the servers answer at once.
 *
 * heavy:    a huge map library has to be downloaded before anything works.
 * rerender: a countdown draws the whole menu again ten times a second.
 * pileup:   live driver updates pile up, so a page gets slower the longer it is open.
 */
export class Frontend2 extends World {
  protected patience = 30
  private size = SMALL
  private countdown = false
  private pileUp = false
  /** No page can have been open since before this moment. */
  private pagesSince = -7200
  private servers = 3
  private visits: Visit[] = []

  looks: Look[]
  changes: Change[]
  protected voiceTexts = [
    'I tap “Add to basket” and nothing happens.',
    'Your app froze my phone.',
    'Buttons do nothing. Tapped ten times.',
    'So slow tonight. It was fine yesterday.',
    'Works on my laptop, not on my phone.',
    'It ignores me, then does everything at once.',
  ]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    const r = this.sim.random

    const mapped = variant === 'heavy' ? -(230 + r() * 40) : -(420 + r() * 200)
    const banner = variant === 'rerender' ? -(230 + r() * 40) : -(700 + r() * 200)
    const drivers = variant === 'pileup' ? -(930 + r() * 40) : -(1100 + r() * 150)
    if (variant === 'heavy') this.sim.at(mapped, () => (this.size = LARGE))
    if (variant === 'rerender') this.sim.at(banner, () => (this.countdown = true))
    if (variant === 'pileup') {
      this.sim.at(drivers, () => {
        this.pileUp = true
        this.pagesSince = this.sim.now
      })
    }

    this.changes = [
      { t: mapped, who: 'Map team', text: `Release 140. ${variant === 'heavy' ? 'A street map of the whole country on the menu page.' : 'A new map icon on the menu page.'}` },
      { t: banner, who: 'Marketing', text: `Offer banner with a countdown, ${variant === 'rerender' ? 'exact to a tenth of a second' : 'in whole minutes'}.` },
      { t: drivers, who: 'Delivery team', text: `Settings: driver positions now update every ${variant === 'pileup' ? 'second' : '30 seconds'} on open pages. It was every minute.` },
    ].sort((a, b) => b.t - a.t)

    const orders = 1.9 + r() * 0.2
    this.arrivals(
      () => orders,
      () => this.visit(),
      () => this.settleOrder(false),
    )
    this.sim.every(5, () => {
      this.m.sample('size', this.size)
      this.m.sample('api', 0.1 + r() * 0.03)
      this.m.sample('apicpu', (60 + r() * 15) / this.servers)
    })

    this.looks = [
      this.customerLook(),
      { id: 'customers.devices', node: 'customers', label: 'Phones and laptops', minutes: 2, view: () => ({ kind: 'table', table: this.devices() }) },
      {
        id: 'page.graphs',
        node: 'page',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'From tap to answer, on phones', unit: ' s', points: this.m.average('tap') },
            { title: 'How busy the phone is', unit: '%', max: 100, points: this.m.average('busy') },
          ],
        }),
      },
      { id: 'page.profile', node: 'page', label: 'What a phone spends its time on', minutes: 4, view: () => ({ kind: 'table', table: this.profile() }) },
      { id: 'page.ages', node: 'page', label: 'New pages and old pages', minutes: 2, view: () => ({ kind: 'table', table: this.ages() }) },
      {
        id: 'files.graphs',
        node: 'files',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Size of the page’s script', unit: ' MB', points: this.m.average('size') },
            { title: 'Time to download it on a phone', unit: ' s', points: this.m.average('download') },
          ],
        }),
      },
      {
        id: 'api.graphs',
        node: 'api',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Time to answer', unit: ' s', points: this.m.average('api') },
            { title: 'How busy the servers are', unit: '%', max: 100, points: this.m.average('apicpu') },
          ],
        }),
      },
      this.changesLook(),
    ]
  }

  /** Share of the device's time already taken by work nobody asked for. */
  private background(device: Device, age: number) {
    let work = 0.08
    if (this.countdown) work += 10 * 0.11 // ten redraws a second, 0.11 s each on a phone
    if (this.pileUp) work += age / 700 // one more listener every second, and none removed
    return Math.min(0.99, work / device.speed)
  }

  private openFor() {
    const longest = Math.max(0, this.sim.now - this.pagesSince)
    return Math.min(longest, this.sim.exp(2400))
  }

  private *visit(): Process {
    const done = this.order()
    const device = this.sim.random() < ON_PHONES ? PHONE : LAPTOP
    const phone = device === PHONE
    const age = this.openFor()
    const seen: Visit = { t: this.sim.now, device: device.name, age, tap: null, ok: false }
    this.visits.push(seen)
    if (this.visits.length > 1200) this.visits.splice(0, 600)

    // The menu page loads its script first. Nothing can be tapped before that.
    const size = this.size
    const download = this.sim.vary(size / device.network)
    yield sleep(download)
    if (phone) this.m.sample('download', download)
    yield sleep((size * READ_SCRIPT) / device.speed)

    for (let i = 0; i < TAPS; i++) {
      yield sleep(this.sim.vary(0.9))
      const busy = this.background(device, age)
      const took = this.sim.vary(0.14 / device.speed) / (1 - busy)
      yield sleep(Math.min(took, TAP_LIMIT))
      seen.tap = Math.max(seen.tap ?? 0, took)
      if (phone) {
        this.m.sample('tap', Math.min(took, 10))
        this.m.sample('busy', busy * 100)
      }
      if (took > TAP_LIMIT) return done(false)
    }
    seen.ok = this.sim.now - seen.t < this.patience
    done(true)
  }

  private recent() {
    return this.visits.filter((v) => v.t > this.sim.now - 300 && v.t < this.sim.now - this.patience)
  }

  private devices() {
    const recent = this.recent()
    return {
      columns: ['Device', 'Customers', 'Gave up'],
      rows: (['Phone', 'Laptop'] as const).map((name) => {
        const own = recent.filter((v) => v.device === name)
        return [name, String(own.length), `${own.length ? Math.round((own.filter((v) => !v.ok).length / own.length) * 100) : 0}%`]
      }),
      note: 'A laptop is about four times faster than a phone, and its network is too.',
    }
  }

  private ages() {
    const recent = this.recent().filter((v) => v.device === 'Phone')
    let from = 0
    return {
      columns: ['Page open for', 'Phones', 'Slowest tap'],
      rows: AGES.map(({ label, upTo }) => {
        const own = recent.filter((v) => v.age >= from && v.age < upTo && v.tap !== null)
        from = upTo
        const slowest = own.reduce((sum, v) => sum + Math.min(10, v.tap!), 0) / own.length
        return [label, String(own.length), own.length ? `${slowest.toFixed(1)} s` : 'No data']
      }),
      note: 'Average of each customer’s slowest tap, in the last few minutes. Ten seconds means frozen.',
    }
  }

  private profile() {
    const age = Math.min(900, this.sim.now - this.pagesSince)
    const parts: [string, number][] = [
      ['Reading the page’s script, when it opens', (this.size * READ_SCRIPT) / 60],
      ['Drawing the menu again', this.countdown ? 1.1 : 0.01],
      ['Handling driver updates', this.pileUp ? age / 700 : 0.01],
      ['Everything else', 0.06],
    ]
    const total = parts.reduce((sum, [, p]) => sum + p, 0)
    const scale = total > 1 ? 1 / total : 1
    return {
      columns: ['Work', 'Share of its time'],
      rows: parts.map(([name, p]) => [name, `${Math.round(p * scale * 100)}%`]),
      note: 'One phone, watched for a minute after opening the menu page it had in the background.',
    }
  }

  node(id: string): NodeState {
    const plain = (caption: string) => ({ busy: 0, size: 0, waiting: 0, caption })
    if (id === 'customers') return this.customersNode()
    if (id === 'page') return this.lastCustomers('On the customer’s device')
    if (id === 'files') return plain('Scripts and pictures')
    return plain(`${this.servers} servers, all healthy`)
  }

  private reload() {
    this.pagesSince = this.sim.now
  }

  apply(action: string): string {
    switch (action) {
      case 'rollback':
        this.size = SMALL
        this.reload()
        return 'Release 139 is live again, and open pages reloaded.'
      case 'lazy':
        this.size = SMALL
        this.reload()
        return 'The map is now downloaded only when someone opens it. Open pages reloaded.'
      case 'banner':
        this.countdown = false
        this.reload()
        return 'The offer banner is gone, and open pages reloaded.'
      case 'drivers':
        this.pileUp = false
        this.reload()
        return 'Driver positions update every minute again, and open pages reloaded.'
      case 'reload':
        this.reload()
        return 'Every open page reloaded itself.'
      case 'copies':
        return 'The file copies were replaced with fresh ones.'
      default:
        this.servers += 3
        return `${this.servers} API servers are running.`
    }
  }
}
