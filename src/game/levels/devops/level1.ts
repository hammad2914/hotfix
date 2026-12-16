import { acquire, Pool, sleep, type Process } from '../../../sim/engine'
import { World, type Change, type Look, type NodeState } from '../../world'

const WORKERS = 3
const START_SECONDS = 25
const CHECK_ANSWER = 0.3

type Reason = 'memory' | 'disk' | 'check'

interface Server {
  name: string
  up: boolean
  /** Goes up with every stop, so an order can tell that its server is gone. */
  life: number
  since: number
  /** Gigabytes. */
  memory: number
  /** Percent. */
  disk: number
  workers: Pool
  badChecks: number
  stops: number
  why: string | null
}

/**
 * The servers stop and start all the time. Too few are running to take the orders.
 *
 * memory: the new release never gives memory back.
 * disk:   detailed logs fill the disks, and a server cannot run with a full disk.
 * check:  the health check became so strict that it stops healthy servers.
 */
export class Devops1 extends World {
  private servers: Server[] = []
  private readonly memoryLimit = 2
  /** Gigabytes a second that are never given back. */
  private leak = 0
  private detailedLogs = false
  private checkLimit = 5

  looks: Look[]
  changes: Change[]
  protected voiceTexts = [
    '“Service unavailable.” Since when?',
    'Worked for one second, then the same error.',
    'I refresh and refresh. Sometimes it opens.',
    'It threw me out while I was paying.',
    'Are you closed tonight?',
    'Error 503. What is a 503?',
  ]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    const r = this.sim.random
    for (let i = 0; i < 3; i++) this.addServer(0.6 + i * 0.05, 20 + i * 2)

    const broke = variant === 'memory' ? -(300 + r() * 50) : -(190 + r() * 50)
    const released = variant === 'memory' ? broke : -(47 * 60)
    const logging = variant === 'disk' ? -(880 + r() * 40) : -(29 * 3600)
    const checked = variant === 'check' ? broke : -(26 * 3600)
    this.sim.at(released, () => variant === 'memory' && (this.leak = 0.04))
    this.sim.at(logging, () => variant === 'disk' && (this.detailedLogs = true))
    this.sim.at(checked, () => variant === 'check' && (this.checkLimit = 0.2))

    this.changes = [
      { t: released, who: 'Menu team', text: variant === 'memory' ? 'Release 112. Menus are kept in memory, so they open faster.' : 'Release 112. New order of the menu categories.' },
      { t: logging, who: 'Support team', text: variant === 'disk' ? 'Turned on detailed logs, to look into a complaint.' : 'Detailed logs were on for five minutes, and are off again.' },
      {
        t: checked,
        who: 'Platform team',
        text: variant === 'check' ? 'Health check: a server now has 0.2 seconds to answer. It was 5 seconds.' : 'Health check: results are now kept for 30 days.',
      },
    ].sort((a, b) => b.t - a.t)

    const orders = 1.9 + r() * 0.2
    this.arrivals(
      () => orders,
      () => this.checkout(),
      () => this.settleOrder(false),
    )
    this.sim.every(5, () => this.tick())
    this.sim.every(10, () => this.healthCheck())

    this.looks = [
      this.customerLook(),
      {
        id: 'balancer.graphs',
        node: 'balancer',
        label: 'Graphs',
        minutes: 1,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Servers ready for orders', unit: '', points: this.m.average('ready') },
            { title: 'Orders refused each minute', unit: '', points: this.m.perMinute('refused') },
          ],
        }),
      },
      { id: 'balancer.logs', node: 'balancer', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('balancer') }) },
      {
        id: 'servers.graphs',
        node: 'servers',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Memory used on one server', unit: ' GB', points: this.m.average('memory'), limit: { value: this.memoryLimit, label: 'limit' } },
            { title: 'Disk used on one server', unit: '%', max: 100, points: this.m.average('disk') },
          ],
        }),
      },
      { id: 'servers.logs', node: 'servers', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('servers') }) },
      { id: 'servers.why', node: 'servers', label: 'How each server stopped', minutes: 3, view: () => ({ kind: 'table', table: this.stops() }) },
      this.changesLook(),
    ]
  }

  private addServer(memory: number, disk: number) {
    this.servers.push({
      name: `Server ${this.servers.length + 1}`,
      up: true,
      life: 0,
      since: this.sim.now,
      memory,
      disk,
      workers: new Pool(this.sim, WORKERS),
      badChecks: 0,
      stops: 0,
      why: null,
    })
  }

  private tick() {
    const up = this.servers.filter((s) => s.up)
    this.m.sample('ready', up.length)
    for (const s of up) {
      s.memory += this.leak * 5
      if (this.detailedLogs) s.disk = Math.min(100, s.disk + 0.11 * 5)
      this.m.sample('memory', Math.min(s.memory, this.memoryLimit))
      this.m.sample('disk', s.disk)
      if (s.disk >= 100) {
        this.logOften('servers', 'error', 'disk', 20, `${s.name}: could not write to the log file, no space left. Stopping`)
        this.stop(s, 'disk')
      } else if (s.memory > this.memoryLimit) this.stop(s, 'memory')
    }
  }

  private healthCheck() {
    for (const s of this.servers) {
      if (!s.up) continue
      if (CHECK_ANSWER <= this.checkLimit) s.badChecks = 0
      else if (++s.badChecks >= 3) {
        this.log('servers', 'info', `${s.name}: was told to stop. Stopping`)
        this.stop(s, 'check')
      }
    }
  }

  private stop(s: Server, why: Reason) {
    this.log('balancer', 'warn', `${s.name} is gone. Not sending it any orders`)
    s.why = this.explain(why)
    // Each stop in a row makes the platform wait longer before it tries again.
    const wait = Math.min(90, 15 * 2 ** s.stops)
    s.stops++
    this.halt(s, START_SECONDS + wait)
  }

  private halt(s: Server, seconds: number) {
    s.up = false
    s.life++
    s.workers.reset()
    const life = s.life
    this.sim.after(seconds, () => {
      if (life !== s.life) return
      s.up = true
      s.since = this.sim.now
      s.memory = 0.5 + this.sim.random() * 0.5
      s.badChecks = 0
      this.log('servers', 'info', `${s.name}: started`)
      this.log('balancer', 'info', `${s.name} is back`)
    })
  }

  private restartAll() {
    for (const s of this.servers) {
      s.stops = 0
      this.halt(s, START_SECONDS)
    }
  }

  private *checkout(): Process {
    const done = this.order()
    const ready = this.servers.filter((s) => s.up)
    const server = ready[Math.floor(this.sim.random() * ready.length)]
    if (!server) {
      this.m.count('refused')
      this.logOften('balancer', 'error', 'none', 25, 'Order refused: no server is ready')
      return done(false)
    }
    const life = server.life
    const worker = yield acquire(server.workers, 8)
    if (!worker) {
      if (life === server.life) this.logOften('balancer', 'error', 'slow', 25, `Order failed: ${server.name} had no free worker for 8 s`)
      return done(false)
    }
    yield sleep(this.sim.vary(2.5))
    worker.pool.release(worker)
    if (life !== server.life) this.logOften('balancer', 'error', 'cut', 25, `Order failed: ${server.name} stopped in the middle of it`)
    done(life === server.life)
  }

  private explain(why: Reason) {
    const words: Record<Reason, string> = {
      memory: `The system stopped it: it used more than ${this.memoryLimit} GB of memory`,
      disk: 'It stopped by itself with an error',
      check: `The health check stopped it: answered in ${CHECK_ANSWER} s, allowed ${this.checkLimit} s`,
    }
    return words[why]
  }

  private stops() {
    return {
      columns: ['Server', 'Now', 'Stops tonight', 'Last stop'],
      rows: this.servers.map((s) => [s.name, s.up ? `Running for ${Math.round(this.sim.now - s.since)} s` : 'Starting', String(s.stops), s.why ?? 'None']),
      note: 'After each stop the platform waits a little longer before it starts the server again.',
    }
  }

  node(id: string): NodeState {
    if (id === 'customers') return this.customersNode()
    if (id === 'balancer') return this.lastCustomers('Shares out the orders')
    const down = this.servers.filter((s) => !s.up).length
    const size = this.servers.length
    return { busy: down, size, waiting: 0, caption: 'Run the app', text: down ? `${down} of ${size} are down` : `All ${size} running`, hot: down > 0, down: down === size, units: this.servers }
  }

  apply(action: string): string {
    switch (action) {
      case 'rollback':
        this.leak = 0
        this.restartAll()
        return 'Release 111 is live again. All servers restarted with it.'
      case 'logging':
        if (!this.detailedLogs) return 'Detailed logs were already off, so nothing changed.'
        this.detailedLogs = false
        for (const s of this.servers) s.disk = 20
        this.restartAll()
        return 'Detailed logs are off, and the files they wrote are gone.'
      case 'check':
        this.checkLimit = 5
        for (const s of this.servers) s.badChecks = 0
        this.restartAll()
        return 'The health check has its old settings again.'
      default:
        this.restartAll()
        return 'All servers restarted.'
    }
  }
}
