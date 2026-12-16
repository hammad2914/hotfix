import { acquire, Pool, sleep, type Process } from '../../../sim/engine'
import { World, type Change, type Look, type NodeState } from '../../world'

/** The payment company allows 400 calls a minute, measured over two minutes. */
const CALL_WINDOW = 120
const CALL_LIMIT = 800
const WORKER_WAIT = 10
const LOCK_WAIT = 30

/**
 * The alarm says payments are failing. The payment company is fine in all three.
 *
 * email:   receipts are sent before the order is finished, and email is slow.
 * retries: our own repeated tries keep us over the payment company's limit.
 * export:  an accounting export has locked the orders table.
 */
export class Level3 extends World {
  private workers: Pool
  private servers = 3
  private emailSeconds = 0.4
  private receiptsLater = false
  private tries = 6
  private glitch = false
  private backup = false
  private locked = false
  private calls: number[] = []
  private lockWaiters = 0
  private exportStarted: number

  looks: Look[]
  changes: Change[]
  protected voiceTexts: string[]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    this.workers = new Pool(this.sim, 60)
    const r = this.sim.random

    this.voiceTexts =
      variant === 'retries'
        ? [
            '“Payment could not be completed.” My card is fine.',
            'It says payment failed straight away. Nothing on my bank app.',
            'Tried two cards, both refused in a second.',
            'Payment keeps failing. No money taken, at least.',
            'Can I pay cash on delivery instead?',
          ]
        : [
            'My bank says I paid but your app says payment failed.',
            'Charged twice and still no pizza.',
            'It hangs on “Paying” and then gives up.',
            'Money gone from my account. Where is my order?',
            'Paying has been stuck for a minute now.',
          ]

    const released = -(700 + r() * 80)
    const emailSlow = -(230 + r() * 30)
    const blip = variant === 'retries' ? -(330 + r() * 30) : -(4 * 3600 + r() * 900)
    const exported = variant === 'export' ? -(240 + r() * 30) : -(17 * 3600)
    this.exportStarted = exported

    this.log('pay', 'info', 'Status: all systems normal')
    this.sim.at(released, () => this.log('app', 'info', 'Release 412 is live on all 3 servers'))
    if (variant === 'email') {
      this.sim.at(emailSlow, () => {
        this.emailSeconds = 90
        this.log('email', 'warn', 'Email company: “Some messages are delayed. We are looking into it.”')
      })
    }
    if (variant === 'retries') {
      this.sim.at(blip, () => {
        this.glitch = true
        this.log('pay', 'error', 'Status: payments unavailable')
      })
      this.sim.at(blip + 100, () => {
        this.glitch = false
        this.log('pay', 'info', 'Status: fixed, all systems normal')
      })
    }
    if (variant === 'export') {
      this.sim.at(exported, () => {
        this.locked = true
        this.log('db', 'info', 'Accounting export started')
      })
    }

    this.changes = [
      { t: released, who: 'Orders team', text: 'Release 412. Receipts now include a map of the driver’s route.' },
      { t: blip, who: 'Payment company', text: 'Short problem with payments. Fixed after 100 seconds.' },
      {
        t: variant === 'export' ? exported - 900 : -(5 * 3600),
        who: 'Accounting',
        text: `Moved the nightly export from 02:00 to ${variant === 'export' ? 'early evening, so the numbers are ready sooner' : '04:00, so it is out of the way'}.`,
      },
    ].sort((a, b) => b.t - a.t)

    const orders = 1.9 + r() * 0.2
    this.arrivals(
      () => orders,
      () => this.checkout(),
      () => this.settleOrder(false),
    )
    this.arrivals(
      () => 10,
      () => this.browse(),
    )
    this.sim.every(5, () => {
      this.m.sample('workers', this.workers.inUse)
      this.m.sample('cpu', 9 + r() * 4 + (this.locked ? 6 : 0))
      this.m.sample('lock', this.lockWaiters)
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
            { title: 'Workers busy', unit: '', points: this.m.average('workers'), limit: { value: this.workers.size, label: 'limit' } },
            { title: 'Time to finish an order', unit: ' s', points: this.m.average('orders.seconds') },
          ],
        }),
      },
      { id: 'app.logs', node: 'app', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('app') }) },
      { id: 'app.steps', node: 'app', label: 'Follow one order', minutes: 4, view: () => ({ kind: 'table', table: this.steps() }) },
      {
        id: 'pay.graphs',
        node: 'pay',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Calls we send them each minute', unit: '', points: this.m.perMinute('pay.calls'), limit: { value: (CALL_LIMIT * 60) / CALL_WINDOW, label: 'their limit' } },
            { title: 'Calls they accepted', unit: '%', max: 100, points: this.m.share('pay.ok', 'pay.no') },
          ],
        }),
      },
      { id: 'pay.logs', node: 'pay', label: 'Status and replies', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('pay') }) },
      {
        id: 'db.graphs',
        node: 'db',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'How busy the database is', unit: '%', max: 100, points: this.m.average('cpu') },
            { title: 'Queries waiting for a lock', unit: '', points: this.m.average('lock') },
          ],
        }),
      },
      { id: 'db.running', node: 'db', label: 'What it is doing right now', minutes: 2, view: () => ({ kind: 'table', table: this.runningTable() }) },
      {
        id: 'email.graphs',
        node: 'email',
        label: 'Graphs',
        minutes: 2,
        view: () => ({ kind: 'charts', charts: [{ title: 'Time to send one receipt', unit: ' s', points: this.m.average('step.receipt') }] }),
      },
      { id: 'email.logs', node: 'email', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('email') }) },
      this.changesLook(),
    ]
  }

  private overLimit() {
    while (this.calls.length && this.calls[0]! < this.sim.now - CALL_WINDOW) this.calls.shift()
    return this.calls.length > CALL_LIMIT
  }

  private *payment(finished: () => void): Process {
    const began = this.sim.now
    for (let i = 1; i <= this.tries; i++) {
      this.m.count('pay.calls')
      let ok = true
      if (!this.backup) {
        this.calls.push(this.sim.now)
        if (this.glitch) ok = false
        else if (this.overLimit()) {
          ok = false
          this.logOften('pay', 'error', 'limit', 30, 'Reply: “Too many calls. You are blocked until you are under 400 a minute.”')
        }
      }
      yield sleep(ok ? this.sim.vary(0.8) : 0.1)
      this.m.count(ok ? 'pay.ok' : 'pay.no')
      if (ok) {
        this.m.sample('step.payment', this.sim.now - began)
        return finished()
      }
      if (i < this.tries) this.logOften('app', 'warn', 'retry', 40, `Payment refused, trying again at once (try ${i + 1} of ${this.tries})`)
    }
    this.m.sample('step.payment', this.sim.now - began)
  }

  private *checkout(): Process {
    const done = this.order()
    const worker = yield acquire(this.workers, WORKER_WAIT)
    if (!worker) {
      this.logOften('app', 'error', 'worker', 25, `Payment failed: no free worker for ${WORKER_WAIT} s, all ${this.workers.size} are busy`)
      return done(false)
    }
    const finish = (ok: boolean) => {
      worker.pool.release(worker)
      done(ok)
    }
    let paid = false
    yield* this.payment(() => (paid = true))
    if (!paid) {
      this.logOften('app', 'error', 'paid', 25, 'Payment failed: refused by the payment company')
      return finish(false)
    }

    const saving = this.sim.now
    if (this.locked) {
      this.lockWaiters++
      while (this.locked && this.sim.now - saving < LOCK_WAIT) yield sleep(1)
      this.lockWaiters--
    }
    yield sleep(this.sim.vary(0.1))
    this.m.sample('step.save', this.sim.now - saving)
    if (this.sim.now - saving >= LOCK_WAIT) {
      this.logOften('app', 'error', 'save', 25, `Payment failed: the card was charged, but saving the order took over ${LOCK_WAIT} s`)
      return finish(false)
    }

    if (this.receiptsLater) this.sim.start(this.receipt())
    else yield* this.receipt()
    finish(true)
  }

  private *receipt(): Process {
    const began = this.sim.now
    yield sleep(this.sim.vary(this.emailSeconds))
    const took = this.sim.now - began
    this.m.sample('step.receipt', took)
    if (took > 5) this.logOften('email', 'warn', 'slow', 35, `Receipt accepted after ${Math.round(took)} s`)
    else this.logOften('email', 'info', 'fine', 120, `Receipt accepted after ${took.toFixed(1)} s`)
  }

  private *browse(): Process {
    const worker = yield acquire(this.workers, WORKER_WAIT)
    if (!worker) return
    yield sleep(this.sim.vary(0.15))
    worker.pool.release(worker)
  }

  private steps() {
    const latest = (key: string) => {
      const points = this.m.average(key).slice(-6).filter((p) => p.v !== null)
      return points.length ? `${points.at(-1)!.v!.toFixed(1)} s` : 'Not reached lately'
    }
    const receipt = latest('step.receipt')
    return {
      columns: ['Step', 'Time it takes'],
      rows: this.receiptsLater
        ? [
            ['1. Take the payment', latest('step.payment')],
            ['2. Save the order', latest('step.save')],
            ['3. Tell the customer it worked', '0.0 s'],
            ['4. Send the receipt, in the background', receipt],
          ]
        : [
            ['1. Take the payment', latest('step.payment')],
            ['2. Save the order', latest('step.save')],
            ['3. Send the receipt', receipt],
            ['4. Tell the customer it worked', '0.0 s'],
          ],
      note: 'Customers give up after 10 seconds.',
    }
  }

  private runningTable() {
    const rows: string[][] = []
    if (this.locked) rows.push(['Accounting export. It has locked the orders table', '1', `${Math.round((this.sim.now - this.exportStarted) / 60)} min`])
    if (this.lockWaiters) rows.push(['Save an order. Waiting for the orders table', String(this.lockWaiters), `${LOCK_WAIT} s`])
    rows.push(['Load a menu', '2', '0.1 s'])
    return { columns: ['Work', 'How many', 'Longest'], rows }
  }

  node(id: string): NodeState {
    if (id === 'customers') return this.customersNode()
    const plain = (caption: string) => ({ busy: 0, size: 0, waiting: 0, caption })
    if (id === 'app') return { busy: this.workers.inUse, size: this.workers.size, waiting: this.workers.waiting, caption: `${this.servers} servers` }
    if (id === 'pay') return plain(this.backup ? 'Backup company' : 'Outside company')
    if (id === 'email') return plain('Outside company')
    return plain('Keeps the orders')
  }

  private restart() {
    this.closeDoor(20, 10)
    this.workers.reset()
  }

  apply(action: string): string {
    switch (action) {
      case 'restart':
        this.restart()
        this.log('app', 'info', 'All servers restarted')
        return 'The checkout servers restarted with every worker free.'
      case 'servers':
        this.servers += 3
        this.workers.resize(this.servers * 20)
        return `${this.servers} checkout servers are running, with ${this.workers.size} workers between them.`
      case 'rollback':
        this.restart()
        this.log('app', 'info', 'The previous release is live again')
        return 'The previous release is live again. Receipts no longer include the map.'
      case 'receipts':
        this.receiptsLater = true
        this.restart()
        return 'Orders now finish first, and receipts are sent afterwards.'
      case 'retries':
        this.tries = 1
        return 'Each payment is now tried once. If it fails, the customer can try again.'
      case 'export':
        this.locked = false
        if (this.variant !== 'export') return 'No export was running. The next one is cancelled.'
        this.log('db', 'info', 'Accounting export stopped by hand')
        return 'The accounting export was stopped and let go of the orders table.'
      default:
        this.backup = true
        this.restart()
        this.log('pay', 'info', 'Payments now go to the backup company')
        return 'Payments now go through the backup company, which charges more for each order.'
    }
  }
}
