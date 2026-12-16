import { Cores } from '../../../sim/cores'
import { acquire, Pool, sleep, type Process } from '../../../sim/engine'
import { World, type Change, type Look, type NodeState } from '../../world'

const MENUS = 40
/** Seconds a menu stays in the cache. */
const KEEP_MENU = 600
const PRICE_UPDATES = 15 * 60
/** Database work needed to build one menu. */
const REBUILD = 1.5
const QUERY_LIMIT = 8
const WORKER_WAIT = 10

interface Entry {
  expires: number
  loyalty: boolean
}

/**
 * The menus live in a cache. When it stops helping, the database drowns.
 *
 * stampede: every menu was removed at once and everyone rebuilds them together.
 * full:     a settings change fills the memory, so menus get thrown out.
 * key:      a release stores a separate copy of each menu for every customer.
 */
export class Level2 extends World {
  private workers: Pool
  private cores: Cores
  private cache = new Map<string, Entry>()
  private capacity = 1100
  private oneRebuild = false
  private rebuilding = new Map<string, number>()
  private perCustomer = false
  private loyaltyFor = 60
  private servers = 3
  private customer = 48000

  looks: Look[]
  changes: Change[]
  protected voiceTexts = [
    'The menu just spins. Nothing loads.',
    'Got the menu after a minute, then checkout timed out.',
    'Everything in your app is slow tonight.',
    'Page won’t open. Is the site down?',
    'My basket is fine but paying takes forever.',
    'Third try. Giving up.',
  ]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    this.workers = new Pool(this.sim, 60)
    this.cores = new Cores(this.sim, 8)
    const r = this.sim.random

    const priced = variant === 'stampede' ? -(250 + r() * 40) : -(95 * 60 + r() * 600)
    const settings = variant === 'full' ? -(1290 + r() * 30) : -(1080 + r() * 200)
    const released = variant === 'key' ? -(230 + r() * 40) : -(300 + r() * 50)

    for (let i = 1; i <= MENUS; i++) this.cache.set(`menu-${i}`, { expires: this.sim.now + r() * KEEP_MENU, loyalty: false })
    this.sim.at(settings, () => {
      this.loyaltyFor = variant === 'full' ? 86400 : 120
      this.log('cache', 'info', 'New settings loaded')
    })
    if (variant === 'stampede') {
      const update = () => {
        this.remove((e) => !e.loyalty)
        this.log('cache', 'info', 'Price update: removed 40 menus')
      }
      for (let i = 0; i < 12; i++) this.sim.at(priced + i * PRICE_UPDATES, update)
    }
    this.sim.at(released, () => {
      if (variant === 'key') this.perCustomer = true
      this.log('app', 'info', 'Release 301 is live on all 3 servers')
    })

    this.changes = [
      { t: priced, who: 'Restaurant team', text: variant === 'stampede' ? 'Prices now update every 15 minutes, for all 40 restaurants at once.' : 'Updated prices for 40 restaurants, one by one.' },
      { t: settings, who: 'Loyalty team', text: `Settings: loyalty points are now remembered for ${variant === 'full' ? '24 hours' : '2 minutes'}. It was 1 minute.` },
      {
        t: released,
        who: 'Menu team',
        text: variant === 'key' ? 'Release 301. Menus now show each customer’s favourites first.' : 'Release 301. Menu photos use a smaller image format.',
      },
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
    this.arrivals(
      () => 1,
      () => this.loyalty(),
    )
    this.sim.every(5, () => {
      this.m.sample('workers', this.workers.inUse)
      this.m.sample('cpu', (this.cores.busy / this.cores.size) * 100)
      this.m.sample('memory', (this.cache.size / this.capacity) * 100)
    })
    this.sim.every(20, () => this.remove((e) => e.expires <= this.sim.now))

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
            { title: 'Workers busy', unit: '', points: this.m.average('workers'), limit: { value: this.workers.size, label: 'limit' } },
            { title: 'Time to load a menu', unit: ' s', points: this.m.average('menu') },
          ],
        }),
      },
      { id: 'app.logs', node: 'app', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('app') }) },
      {
        id: 'cache.graphs',
        node: 'cache',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Menus found in the cache', unit: '%', max: 100, points: this.m.share('hit', 'miss') },
            { title: 'Memory used', unit: '%', max: 100, points: this.m.average('memory') },
          ],
        }),
      },
      { id: 'cache.logs', node: 'cache', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('cache') }) },
      {
        id: 'db.graphs',
        node: 'db',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'How busy the database is', unit: '%', max: 100, points: this.m.average('cpu') },
            { title: 'Queries cancelled each minute', unit: '', points: this.m.perMinute('cancelled') },
          ],
        }),
      },
      this.changesLook(),
    ]
  }

  private remove(which: (e: Entry) => boolean) {
    for (const [k, e] of this.cache) if (which(e)) this.cache.delete(k)
  }

  private store(key: string, entry: Entry) {
    if (!this.cache.has(key) && this.cache.size >= this.capacity) {
      // Redis calls this rule volatile-ttl: throw out whatever would expire soonest.
      let victim = ''
      let soonest = Infinity
      for (const [k, e] of this.cache) {
        if (e.expires < soonest) {
          victim = k
          soonest = e.expires
        }
      }
      this.cache.delete(victim)
      if (victim.startsWith('menu')) this.logOften('cache', 'warn', 'full', 30, `Memory is full. Removed ${victim} to make room for ${key}`)
    }
    this.cache.set(key, entry)
  }

  /** A query is cancelled after 8 s in total, even if it was nearly finished. */
  private *query(seconds: number, finished: () => void): Process {
    yield* this.cores.run(this.sim.vary(seconds), QUERY_LIMIT, (ok) => {
      if (ok) finished()
      else this.m.count('cancelled')
    })
  }

  private *menu(): Process {
    const began = this.sim.now
    const worker = yield acquire(this.workers, WORKER_WAIT)
    if (!worker) return this.noWorker('Menu')
    const name = `menu-${1 + Math.floor(this.sim.random() * MENUS)}`
    const key = this.perCustomer ? `${name}-customer-${48000 + Math.floor(this.sim.random() * 90000)}` : name
    const found = this.cache.get(key)
    if (found && found.expires > this.sim.now) {
      this.m.count('hit')
      yield sleep(0.03)
    } else {
      this.m.count('miss')
      const already = this.rebuilding.get(key) ?? 0
      if (this.oneRebuild && already) yield sleep(0.5)
      else yield* this.rebuild(key, already)
    }
    worker.pool.release(worker)
    this.m.sample('menu', this.sim.now - began)
  }

  private *rebuild(key: string, already: number): Process {
    const generation = this.generation
    this.rebuilding.set(key, already + 1)
    if (already > 1) this.logOften('cache', 'warn', 'together', 30, `Not found: ${key}. ${already + 1} requests are building it at the same time`)
    else this.logOften('cache', 'info', 'miss', 45, `Not found: ${key}`)
    let ok = false
    yield* this.query(REBUILD, () => (ok = true))
    if (ok) this.store(key, { expires: this.sim.now + KEEP_MENU * (0.6 + this.sim.random() * 0.8), loyalty: false })
    else this.logOften('app', 'error', 'rebuild', 25, `Could not build ${key}: the database cancelled the query after ${QUERY_LIMIT} s`)
    if (generation !== this.generation) return
    const others = this.rebuilding.get(key)! - 1
    if (others) this.rebuilding.set(key, others)
    else this.rebuilding.delete(key)
  }

  private *checkout(): Process {
    const done = this.order()
    const worker = yield acquire(this.workers, WORKER_WAIT)
    if (!worker) {
      this.noWorker('Order')
      return done(false)
    }
    let steps = 0
    yield* this.query(0.2, () => steps++)
    if (steps === 1) {
      yield sleep(this.sim.vary(1.5))
      yield* this.query(0.1, () => steps++)
    }
    if (steps < 2) this.logOften('app', 'error', 'order', 25, `Order failed: the database cancelled the query after ${QUERY_LIMIT} s`)
    worker.pool.release(worker)
    done(steps === 2)
  }

  private *loyalty(): Process {
    this.store(`loyalty-${++this.customer}`, { expires: this.sim.now + this.loyaltyFor, loyalty: true })
  }

  private noWorker(what: string) {
    this.logOften('app', 'error', `worker${what}`, 25, `${what} failed: no free worker for ${WORKER_WAIT} s, all ${this.workers.size} are busy`)
  }

  node(id: string): NodeState {
    if (id === 'customers') return this.customersNode()
    if (id === 'app') return { busy: this.workers.inUse, size: this.workers.size, waiting: this.workers.waiting, caption: `${this.servers} servers` }
    if (id === 'cache') return { busy: 0, size: 0, waiting: 0, caption: 'Keeps copies of menus' }
    return { busy: this.cores.busy, size: this.cores.size, waiting: this.cores.waiting, caption: `${this.cores.size} cores` }
  }

  private restart() {
    this.closeDoor(15, 75)
    this.workers.reset()
    this.cores.reset()
    this.rebuilding.clear()
  }

  apply(action: string): string {
    switch (action) {
      case 'restart':
        this.restart()
        this.log('app', 'info', 'All servers restarted')
        return 'The app servers restarted. Customers are let back in gradually.'
      case 'empty':
        this.cache.clear()
        this.log('cache', 'warn', 'Emptied by hand')
        return 'The cache is empty. Every menu has to be built again from the database.'
      case 'memory':
        this.capacity *= 4
        this.cache.clear()
        this.restart()
        this.log('cache', 'info', 'Moved to a machine with four times the memory, starting empty')
        return 'The cache has four times the memory. It started empty, so customers are let back in gradually.'
      case 'rollback':
        this.perCustomer = false
        this.restart()
        this.log('app', 'info', 'The previous release is live again')
        return 'The previous release is live again. Customers are let back in gradually.'
      case 'settings':
        this.loyaltyFor = 60
        this.remove((e) => e.loyalty)
        this.restart()
        this.log('cache', 'info', 'Old settings loaded')
        return 'Loyalty points are remembered for 1 minute again, and the old ones were cleared out.'
      case 'single':
        this.oneRebuild = true
        return 'When a menu is missing, one request builds it and the others wait for that copy.'
      default:
        this.servers += 3
        this.workers.resize(this.servers * 20)
        return `${this.servers} app servers are running, all using the same database.`
    }
  }
}
