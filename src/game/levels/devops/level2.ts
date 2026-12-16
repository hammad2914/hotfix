import { sleep, type Process } from '../../../sim/engine'
import { World, type Change, type Look, type NodeState } from '../../world'

type Password = 'old' | 'new'

interface Server {
  name: string
  release: number
  started: number
  /** Read once, when the server starts. */
  password: Password
}

interface Gateway {
  name: string
  /** When its certificate ends. */
  ends: number
}

interface Seen {
  t: number
  server: Server
  ok: boolean
}

/**
 * Two in three orders fail, and the rest go through. All machines are healthy and quiet.
 *
 * certificate: two gateways show a certificate that ended a few minutes ago.
 * password:    servers that started before a password change still use the old one.
 * setting:     a release stopped halfway, and it needs a setting nobody added.
 */
export class Devops2 extends World {
  private servers: Server[]
  private gateways: Gateway[]
  private databasePassword: Password = 'old'
  private hasSetting = false
  private needsSetting: boolean
  private seen: Seen[] = []
  private clock: (t: number) => string

  looks: Look[]
  changes: Change[]
  protected voiceTexts = [
    'Third try and it worked. Why?',
    'It failed twice, then went through.',
    'My friend next to me can order. I can’t.',
    'Error, error, error, pizza. Finally.',
    'Sometimes it works. Mostly it doesn’t.',
    'Is it a lottery tonight?',
  ]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    const r = this.sim.random
    this.clock = (t) => {
      const minutes = 19 * 60 + 42 + Math.floor(t / 60)
      const day = Math.floor(minutes / 1440)
      const m = ((minutes % 1440) + 1440) % 1440
      return `${day < 0 ? 'Yesterday ' : ''}${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
    }
    this.needsSetting = variant === 'setting'

    const broke = -(190 + r() * 50)
    const released = variant === 'setting' ? broke : -(6 * 3600 + r() * 1800)
    const rotated = variant === 'password' ? broke : -(25 * 3600)
    const added = variant === 'password' ? broke + 70 : -(3 * 3600)

    const release = variant === 'setting' ? 63 : 64
    this.servers = Array.from({ length: 6 }, (_, i) => ({ name: `Server ${i + 1}`, release, started: i < 4 ? Math.min(released, -(6 * 3600)) + i * 60 : added, password: 'old' }))
    this.gateways = [1, 2, 3].map((n) => ({ name: `Gateway ${n}`, ends: n === 3 ? 61 * 86400 : 19 * 86400 }))

    if (variant === 'certificate') for (const g of this.gateways.slice(0, 2)) g.ends = broke
    if (variant === 'password') {
      const late = this.servers.splice(4)
      this.sim.at(broke, () => {
        this.databasePassword = 'new'
        this.log('db', 'info', 'The password of the user “app” was changed')
      })
      this.sim.at(added, () => {
        for (const s of late) this.servers.push({ ...s, password: this.databasePassword, started: this.sim.now })
      })
    }
    if (variant === 'setting') {
      for (let i = 0; i < 4; i++) {
        this.sim.at(broke + i * 15, () => {
          Object.assign(this.servers[i]!, { release: 64, started: this.sim.now })
          this.log('app', 'info', `${this.servers[i]!.name}: started with release 64`)
        })
      }
    }

    this.changes = [
      { t: released, who: 'Orders team', text: variant === 'setting' ? 'Release 64. Tax comes from a new tax service. Paused after 4 of 6 servers.' : 'Release 64. The receipt shows the driver’s name.' },
      { t: rotated, who: 'Security team', text: variant === 'password' ? 'Changed the database password, as we do every 90 days.' : 'Changed the password of the test database.' },
      { t: added, who: 'Automatic', text: 'Added servers 5 and 6 for the evening.' },
    ].sort((a, b) => b.t - a.t)

    const orders = 1.9 + r() * 0.2
    this.arrivals(
      () => orders,
      () => this.checkout(),
      () => this.settleOrder(false),
    )
    this.sim.every(5, () => {
      this.m.sample('cpu.app', 24 + r() * 6)
      this.m.sample('cpu.db', 17 + r() * 5)
    })

    this.looks = [
      this.customerLook(),
      {
        id: 'gateway.graphs',
        node: 'gateway',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Customers who connect each minute', unit: '', points: this.m.perMinute('connects') },
            { title: 'Orders passed on each minute', unit: '', points: this.m.perMinute('passed') },
          ],
        }),
      },
      { id: 'gateway.logs', node: 'gateway', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('gateway') }) },
      { id: 'gateway.certificates', node: 'gateway', label: 'Certificates', minutes: 2, view: () => ({ kind: 'table', table: this.certificates() }) },
      { id: 'app.compare', node: 'app', label: 'Compare the servers', minutes: 3, view: () => ({ kind: 'table', table: this.compare() }) },
      { id: 'app.logs', node: 'app', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('app') }) },
      { id: 'app.settings', node: 'app', label: 'Settings the release needs', minutes: 3, view: () => ({ kind: 'table', table: this.settings() }) },
      {
        id: 'db.graphs',
        node: 'db',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'How busy the database is', unit: '%', max: 100, points: this.m.average('cpu.db') },
            { title: 'Orders saved each minute', unit: '', points: this.m.perMinute('orders.ok') },
          ],
        }),
      },
      { id: 'db.logs', node: 'db', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('db') }) },
      this.changesLook(),
    ]
  }

  private *checkout(): Process {
    const done = this.order()
    const gateway = this.gateways[Math.floor(this.sim.random() * this.gateways.length)]!
    this.m.count('connects')
    yield sleep(this.sim.vary(0.1))
    if (gateway.ends <= this.sim.now) {
      // The customer's own device refuses, so all the gateway sees is somebody leaving.
      this.logOften('gateway', 'warn', gateway.name, 30, `${gateway.name}: a customer hung up before sending anything`)
      return done(false)
    }
    this.m.count('passed')

    const server = this.servers[Math.floor(this.sim.random() * this.servers.length)]!
    yield sleep(this.sim.vary(0.4))
    let ok = true
    if (server.release === 64 && this.needsSetting && !this.hasSetting) {
      ok = false
      this.logOften('app', 'error', 'address', 25, `${server.name}: order failed, no address to send the request to`)
    } else if (server.password !== this.databasePassword) {
      ok = false
      this.logOften('app', 'error', 'connect', 25, `${server.name}: order failed, could not connect to the database`)
      this.logOften('db', 'warn', 'refused', 25, `Refused ${server.name.toLowerCase()}: wrong password for the user “app”`)
    }
    this.seen.push({ t: this.sim.now, server, ok })
    if (this.seen.length > 1500) this.seen.splice(0, 700)
    if (ok) yield sleep(this.sim.vary(0.8))
    done(ok)
  }

  private certificates() {
    return {
      columns: ['Gateway', 'Certificate ends'],
      rows: this.gateways.map((g) => {
        const days = Math.round((g.ends - this.sim.now) / 86400)
        return [g.name, g.ends < 86400 ? `Today at ${this.clock(g.ends)}` : `In ${days} days`]
      }),
      note: 'Certificates last 90 days. A job renews them by itself 30 days before they end.',
    }
  }

  private compare() {
    const recent = this.seen.filter((s) => s.t > this.sim.now - 240)
    return {
      columns: ['Server', 'Release', 'Started', 'Orders', 'Failed'],
      rows: this.servers.map((server) => {
        const mine = recent.filter((s) => s.server === server)
        const failed = mine.length ? Math.round((mine.filter((s) => !s.ok).length / mine.length) * 100) : 0
        return [server.name.replace(' ', '\u00a0'), String(server.release), this.clock(server.started), String(mine.length), `${failed}%`]
      }),
      note: 'Orders that reached a server in the last four minutes.',
    }
  }

  private settings() {
    const tax = !this.needsSetting ? 'Not used by this release' : this.hasSetting ? 'Set' : 'Only set on the test system'
    return {
      columns: ['Setting', 'On the live system'],
      rows: [
        ['Database address', 'Set'],
        ['Database password', 'Set. Read when a server starts'],
        ['Payment company address', 'Set'],
        ['Tax service address', tax],
      ],
    }
  }

  private restartServers() {
    for (const s of this.servers) {
      s.password = this.databasePassword
      s.started = this.sim.now
    }
  }

  node(id: string): NodeState {
    const plain = (caption: string) => ({ busy: 0, size: 0, waiting: 0, caption })
    if (id === 'customers') return this.customersNode()
    if (id === 'gateway') return this.lastCustomers('3 front doors')
    if (id === 'app') return plain(`${this.servers.length} servers, all healthy`)
    return plain('Healthy')
  }

  apply(action: string): string {
    switch (action) {
      case 'rollback':
        for (const s of this.servers) s.release = 63
        this.restartServers()
        return 'Release 63 is live on all servers. They restarted for it.'
      case 'finish':
        if (this.servers.every((s) => s.release === 64)) return 'All servers already run release 64, so nothing changed.'
        for (const s of this.servers) if (s.release !== 64) Object.assign(s, { release: 64, started: this.sim.now, password: this.databasePassword })
        return 'Release 64 is now on all servers.'
      case 'setting':
        if (!this.needsSetting) return 'No setting was missing, so nothing was added.'
        this.hasSetting = true
        return 'The address of the tax service is now set on the live system.'
      case 'password':
        this.databasePassword = 'old'
        this.log('db', 'info', 'The password of the user “app” was changed')
        return this.variant === 'password' ? 'The database accepts the old password again, and no longer the new one.' : 'The database password was already the one in use.'
      case 'certificates':
        for (const g of this.gateways) {
          const ended = g.ends <= this.sim.now ? `. The old one ended today at ${this.clock(g.ends)}` : ''
          this.log('gateway', 'info', `${g.name}: new certificate${ended}`)
          g.ends = this.sim.now + 90 * 86400
        }
        return 'All three gateways have a new certificate.'
      case 'gateways':
        this.closeDoor(15, 10)
        return 'The gateways restarted.'
      case 'servers':
        for (let i = 0; i < 3; i++) this.servers.push({ name: `Server ${this.servers.length + 1}`, release: 64, started: this.sim.now, password: this.databasePassword })
        return 'Three more servers are running, with the newest release.'
      default:
        this.closeDoor(20, 10)
        this.restartServers()
        return 'All app servers restarted and read their settings again.'
    }
  }
}
