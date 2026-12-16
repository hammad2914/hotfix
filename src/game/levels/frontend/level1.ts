import { sleep, type Process } from '../../../sim/engine'
import { World, type Change, type Look, type NodeState } from '../../world'

const AREAS = ['North', 'South', 'East', 'West', 'Centre'] as const
type Area = (typeof AREAS)[number]

interface Visit {
  area: Area
  blank: boolean
  t: number
}

/**
 * Customers see an empty white page while every server is healthy.
 *
 * stale: the copies of the start page still ask for files the release deleted.
 * crash: the new code stops when a restaurant has no photo.
 * chat:  the page waits for another company's chat button before it shows.
 */
export class Frontend1 extends World {
  protected patience = 20
  /** Which release each area's copy of the start page belongs to. */
  private copies: Record<Area, number>
  /** Releases whose script files still exist on the server. */
  private files: Set<number>
  private live = 87
  private chatSeconds = 0.2
  private chatButton = true
  private forgetful: boolean
  private servers = 3
  private visits: Visit[] = []

  looks: Look[]
  changes: Change[]
  protected voiceTexts = [
    'I only get a white page.',
    'App opens, then nothing. Just empty.',
    'Closed it and opened it again. Still white.',
    'Is the site gone? My screen is blank.',
    'Nothing loads. Ordering somewhere else.',
  ]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    if (variant === 'stale') this.voiceTexts.push('Works at my office in the North. At home it is blank.')
    if (variant === 'crash') this.voiceTexts.push('My sister can see the menu. I can’t.')
    const r = this.sim.random
    this.copies = { North: 87, South: 87, East: 87, West: 87, Centre: 87 }
    this.files = new Set([87])
    this.forgetful = variant === 'stale'

    const released = variant === 'chat' ? -(19 * 3600) : -(190 + r() * 50)
    const installed = variant === 'chat' ? -(26 * 3600) : -(50 * 3600)
    if (variant === 'chat') {
      const slow = -(190 + r() * 50)
      for (let i = 1; i <= 6; i++) this.sim.at(slow + i * 10, () => (this.chatSeconds = i * 6))
    } else {
      this.sim.at(released, () => this.release(88))
      // The North's copy happened to run out just then, so it fetched the new page.
      if (variant === 'stale') this.sim.at(released + 5, () => (this.copies.North = this.live))
    }

    this.changes = [
      {
        t: released,
        who: 'Web team',
        text:
          variant === 'stale'
            ? 'Release 88. Faster build. All script files got new names and the old ones were deleted.'
            : variant === 'crash'
              ? 'Release 88. Restaurant cards now show a photo.'
              : 'Release 87. Rounder buttons.',
      },
      { t: -(6 * 3600), who: 'Restaurant team', text: 'Added 12 new restaurants.' },
      { t: installed, who: 'Support team', text: 'Added a chat button from HelloChat to every page.' },
    ].sort((a, b) => b.t - a.t)

    const orders = 1.9 + r() * 0.2
    this.arrivals(
      () => orders,
      () => this.visit(),
      () => this.settleOrder(false),
    )

    this.looks = [
      this.customerLook(),
      { id: 'customers.areas', node: 'customers', label: 'Where it fails', minutes: 2, view: () => ({ kind: 'table', table: this.areas() }) },
      { id: 'page.logs', node: 'page', label: 'Errors in the browser', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('page') }) },
      { id: 'page.steps', node: 'page', label: 'Watch one page load', minutes: 3, view: () => ({ kind: 'table', table: this.steps() }) },
      {
        id: 'copies.graphs',
        node: 'copies',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Files sent each minute', unit: '', points: this.m.perMinute('files.sent') },
            { title: 'Files not found each minute', unit: '', points: this.m.perMinute('files.missing') },
          ],
        }),
      },
      {
        id: 'server.graphs',
        node: 'server',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'How busy the servers are', unit: '%', max: 100, points: this.m.average('cpu') },
            { title: 'Time to answer', unit: ' s', points: this.m.average('answer') },
          ],
        }),
      },
      {
        id: 'chat.graphs',
        node: 'chat',
        label: 'Graphs',
        minutes: 2,
        view: () => ({ kind: 'charts', charts: [{ title: 'Time to load the chat button', unit: ' s', points: this.m.average('chat') }] }),
      },
      this.changesLook(),
    ]
    this.sim.every(5, () => this.m.sample('cpu', (33 + r() * 6) / this.servers))
  }

  /** Put a release live. A careful one also replaces the copies of the start page. */
  private release(version: number) {
    this.live = version
    this.files = new Set([version])
    if (!this.forgetful) this.refreshCopies()
    this.log('page', 'info', `Release ${version} is live`)
  }

  private refreshCopies() {
    for (const area of AREAS) this.copies[area] = this.live
  }

  private *visit(): Process {
    const done = this.order()
    const area = AREAS[Math.floor(this.sim.random() * AREAS.length)]!
    const began = this.sim.now
    const seen: Visit = { area, blank: true, t: began }
    this.visits.push(seen)
    if (this.visits.length > 1200) this.visits.splice(0, 600)

    const version = this.copies[area]
    this.m.count('files.sent')
    yield sleep(this.sim.vary(0.3))

    // The chat button sits at the top of the page, so nothing below it shows until it answers.
    if (this.chatButton) {
      const wait = this.sim.vary(this.chatSeconds)
      yield sleep(wait)
      this.m.sample('chat', wait)
      if (wait > 10) this.logOften('page', 'warn', 'chat', 30, `The page was held up for ${Math.round(wait)} s by hellochat.example/button.js`)
    }

    const answer = this.sim.vary(0.12)
    yield sleep(answer + 0.4)
    this.m.sample('answer', answer)
    if (!this.files.has(version)) {
      this.m.count('files.missing')
      this.logOften('page', 'error', 'missing', 25, `File not found: app-${version}.js. The start page asked for it`)
      return done(false)
    }
    this.m.count('files.sent')

    // Two in three customers have at least one restaurant without a photo nearby.
    if (version === 88 && this.variant === 'crash' && this.sim.random() < 0.67) {
      this.logOften('page', 'error', 'crash', 25, 'Cannot read “url” of nothing, in RestaurantCard (app-88.js). The page stopped')
      return done(false)
    }
    seen.blank = false
    yield sleep(this.sim.vary(4))
    done(true)
  }

  private areas() {
    const recent = this.visits.filter((v) => v.t > this.sim.now - 240 && v.t < this.sim.now - 20)
    return {
      columns: ['Part of the city', 'Customers', 'White page'],
      rows: AREAS.map((area) => {
        const here = recent.filter((v) => v.area === area)
        return [area, String(here.length), `${here.length ? Math.round((here.filter((v) => v.blank).length / here.length) * 100) : 0}%`]
      }),
      note: 'Each part of the city gets its pages from its own copy server.',
    }
  }

  private steps() {
    const version = this.copies.South
    const rows = [['1. Start page (copy)', `Release ${version}`, '0.3 s']]
    if (this.chatButton) rows.push(['2. Chat button from HelloChat', 'Loaded', `${this.chatSeconds.toFixed(1)} s`])
    const found = this.files.has(version)
    rows.push([`${rows.length + 1}. Script app-${version}.js`, found ? 'Loaded' : 'Not found', '0.5 s'])
    if (found) {
      const crashes = version === 88 && this.variant === 'crash'
      rows.push([`${rows.length + 1}. Show the restaurants`, crashes ? 'Stopped at “Bella Roma”, which has no photo' : 'Done', crashes ? '' : '0.1 s'])
    }
    return { columns: ['Step', 'Result', 'Time'], rows, note: 'The steps run one after another. This customer is in the South.' }
  }

  node(id: string): NodeState {
    const plain = (caption: string) => ({ busy: 0, size: 0, waiting: 0, caption })
    if (id === 'customers') return this.customersNode()
    if (id === 'page') return this.lastCustomers('On the customer’s phone')
    if (id === 'copies') return plain('One in each area')
    if (id === 'server') return plain(`${this.servers} servers, all healthy`)
    return plain(this.chatButton ? 'Outside company' : 'Removed')
  }

  apply(action: string): string {
    switch (action) {
      case 'rollback': {
        // In the chat case the release before this one was just as healthy.
        const before = this.live === 88 ? 87 : 86
        this.release(before)
        return `Release ${before} is live again, with only its own files.`
      }
      case 'copies':
        this.refreshCopies()
        return 'Every area fetched a new copy of the start page.'
      case 'chat':
        this.chatButton = false
        return 'The chat button is gone from every page.'
      default:
        return 'The web servers restarted one by one. No customer noticed.'
    }
  }
}
