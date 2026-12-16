import { sleep, type Process } from '../../../sim/engine'
import { World, type Change, type Look, type NodeState } from '../../world'

/** The server refuses a request when the part before its content is larger than this, in KB. */
const HEADER_LIMIT = 8
const COOKIE_PER_PAGE = 0.2
const SECONDS_PER_PAGE = 20
const DAY = 86400
const CALLS = ['your basket', 'your address', 'your saved cards', 'the delivery time']

interface Customer {
  /** When the current login ends. */
  loginEnds: number
  /** A key that can be traded once for a new login. */
  keyUsed: boolean
  signedOut: boolean
  renewing: boolean
}

interface Sample {
  ok: boolean
  header: number
  form: string
  login: string
  renewals: number
}

/**
 * Customers cannot pay, and the payment company and all servers look healthy.
 *
 * rules:   new security rules make the browser block the payment form.
 * cookie:  a marketing test grows a cookie until the server refuses the request.
 * renewal: short logins make four requests renew at once, which signs people out.
 */
export class Frontend3 extends World {
  protected patience = 15
  private formAllowed = true
  private backupForm = false
  private growingCookie = false
  private loginLasts = DAY
  private shareRenewal = false
  /** Nobody has older cookies or logins than this. */
  private cookiesSince = -7200
  private loginsSince = -7200
  private good: Sample | null = null
  private bad: Sample | null = null

  looks: Look[]
  changes: Change[]
  protected voiceTexts: string[]

  constructor(variant: string, seed: number) {
    super(variant, seed)
    const r = this.sim.random

    this.voiceTexts = [
      'I get to checkout and then I can’t pay.',
      'Checkout is broken. Tried three times.',
      'It says “Something went wrong” when I try to pay.',
      ...(variant === 'rules'
        ? ['There is an empty box where my card number should go.', 'Same problem on my phone and my laptop.']
        : variant === 'cookie'
          ? ['My friend can pay. I can’t, on the same wifi.', 'I looked at every menu in town and now I can’t pay.']
          : ['It keeps asking me to sign in again.', 'I was choosing for a while, then it threw me out.']),
    ]

    const rules = variant === 'rules' ? -(200 + r() * 50) : -(500 + r() * 200)
    const test = variant === 'cookie' ? -(930 + r() * 40) : -(900 + r() * 200)
    const logins = variant === 'renewal' ? -(330 + r() * 40) : -(1200 + r() * 150)
    const released = -(290 + r() * 30)
    if (variant === 'rules') this.sim.at(rules, () => (this.formAllowed = false))
    if (variant === 'cookie') {
      this.sim.at(test, () => {
        this.growingCookie = true
        this.cookiesSince = this.sim.now
      })
    }
    if (variant === 'renewal') this.sim.at(logins, () => (this.loginLasts = 120))

    this.changes = [
      { t: rules, who: 'Security team', text: variant === 'rules' ? 'Stricter rules for web pages. Only addresses on our list may load.' : 'Stricter rules for passwords. New ones need 12 letters.' },
      {
        t: test,
        who: 'Marketing',
        text: variant === 'cookie' ? 'New test: a cookie remembers every menu a customer looks at.' : 'New test: a cookie remembers if a customer sees large photos.',
      },
      { t: logins, who: 'Login team', text: `Logins now last ${variant === 'renewal' ? '2 minutes' : '12 hours'} and then renew themselves. It was 24 hours.` },
      { t: released, who: 'Web team', text: 'Release 231. A bigger “Pay now” button.' },
    ].sort((a, b) => b.t - a.t)

    const orders = 1.9 + r() * 0.2
    this.arrivals(
      () => orders,
      () => this.checkout(),
      () => this.settleOrder(false),
    )
    this.sim.every(5, () => this.m.sample('cpu', 20 + r() * 5))

    this.looks = [
      this.customerLook(),
      { id: 'page.logs', node: 'page', label: 'Errors in the browser', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('page') }) },
      { id: 'page.compare', node: 'page', label: 'Compare two customers', minutes: 4, view: () => ({ kind: 'table', table: this.compare() }) },
      {
        id: 'form.graphs',
        node: 'form',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Forms they sent us each minute', unit: '', points: this.m.perMinute('form.opened') },
            { title: 'Payments they accepted', unit: '%', max: 100, points: this.m.share('form.paid', 'form.refused') },
          ],
        }),
      },
      {
        id: 'login.graphs',
        node: 'login',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'Logins renewed each minute', unit: '', points: this.m.perMinute('login.ok') },
            { title: 'Renewals refused each minute', unit: '', points: this.m.perMinute('login.refused') },
          ],
        }),
      },
      { id: 'login.logs', node: 'login', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('login') }) },
      {
        id: 'api.graphs',
        node: 'api',
        label: 'Graphs',
        minutes: 2,
        view: () => ({
          kind: 'charts',
          charts: [
            { title: 'How busy the servers are', unit: '%', max: 100, points: this.m.average('cpu') },
            { title: 'Requests refused each minute', unit: '', points: this.m.perMinute('api.refused') },
          ],
        }),
      },
      { id: 'api.logs', node: 'api', label: 'Logs', minutes: 2, view: () => ({ kind: 'log', lines: this.lines('api') }) },
      this.changesLook(),
    ]
    this.log('api', 'info', 'All servers healthy')
    this.log('login', 'info', 'Login service healthy')
  }

  private *checkout(): Process {
    const done = this.order()
    const now = this.sim.now
    // People arrive here after looking around for a while.
    const browsing = this.sim.exp(1500)
    const pages = this.growingCookie ? Math.floor(Math.min(browsing, now - this.cookiesSince) / SECONDS_PER_PAGE) : 0
    const header = 0.9 + pages * COOKIE_PER_PAGE
    const signedInFor = Math.min(this.sim.exp(420), now - this.loginsSince)
    const customer: Customer = { loginEnds: now - signedInFor + this.loginLasts, keyUsed: false, signedOut: false, renewing: false }
    const sample: Sample = { ok: false, header, form: 'Not reached', login: signedInFor > this.loginLasts ? 'Had just ended' : 'Valid', renewals: 0 }
    const finish = (ok: boolean) => {
      sample.ok = ok
      if (ok) this.good = sample
      else this.bad = sample
      done(ok)
    }

    // The page asks for four things at the same moment.
    let answered = 0
    let failed = false
    for (const what of CALLS) {
      this.sim.start(
        this.call(customer, sample, header, what, (ok) => {
          answered++
          if (!ok) failed = true
        }),
      )
    }
    while (answered < CALLS.length) yield sleep(0.1)
    if (failed || customer.signedOut) return finish(false)

    const allowed = this.formAllowed
    yield sleep(this.sim.vary(0.6))
    if (!allowed) {
      sample.form = 'Blocked by the browser'
      const host = this.backupForm ? 'forms.sparepay.example' : 'forms.paywell.example'
      this.logOften('page', 'error', 'blocked', 25, `Blocked ${host}: this address is not on the page’s allowed list`)
      return finish(false)
    }
    sample.form = 'Shown'
    this.m.count('form.opened')
    yield sleep(this.sim.vary(5))
    this.m.count('form.paid')
    finish(true)
  }

  /** One request to our API, with a login renewal first when the login has ended. */
  private *call(customer: Customer, sample: Sample, header: number, what: string, answer: (ok: boolean) => void): Process {
    yield sleep(this.sim.random() * 0.15)
    if (this.sim.now > customer.loginEnds) {
      if (this.shareRenewal && customer.renewing) {
        while (customer.renewing) yield sleep(0.05)
      } else {
        customer.renewing = true
        sample.renewals++
        yield sleep(this.sim.vary(0.3))
        if (customer.keyUsed) {
          // A key used twice looks stolen, so the service ends every login of that customer.
          customer.signedOut = true
          this.m.count('login.refused')
          this.logOften('login', 'warn', 'reuse', 25, 'A renewal key was used twice. It may be stolen, so the customer was signed out')
        } else {
          customer.keyUsed = true
          customer.loginEnds = this.sim.now + this.loginLasts
          this.m.count('login.ok')
        }
        customer.renewing = false
      }
    }
    yield sleep(this.sim.vary(0.15))
    if (customer.signedOut) {
      this.logOften('page', 'error', 'signedout', 25, `Could not load ${what}: not signed in (401)`)
      return answer(false)
    }
    if (header > HEADER_LIMIT) {
      this.m.count('api.refused')
      this.logOften('page', 'error', 'large', 25, `Could not load ${what}: request refused (431)`)
      this.logOften('api', 'warn', 'large', 25, `Refused a request before reading it (431): ${header.toFixed(1)} KB of headers, the limit is ${HEADER_LIMIT} KB`)
      return answer(false)
    }
    answer(true)
  }

  private compare() {
    const show = (s: Sample | null, pick: (s: Sample) => string) => (s ? pick(s) : 'Nobody lately')
    const row = (name: string, pick: (s: Sample) => string) => [name, show(this.good, pick), show(this.bad, pick)]
    return {
      columns: ['', 'Last one who paid', 'Last one who could not'],
      rows: [
        row('Login on arrival', (s) => s.login),
        row('Times the login was renewed', (s) => String(s.renewals)),
        row('Size of what the browser sends', (s) => `${s.header.toFixed(1)} KB`),
        row('Payment form', (s) => s.form),
      ],
      note: 'If nobody can pay now, the first customer is from before it broke.',
    }
  }

  node(id: string): NodeState {
    const plain = (caption: string) => ({ busy: 0, size: 0, waiting: 0, caption })
    if (id === 'customers') return this.customersNode()
    if (id === 'page') return this.lastCustomers('In the browser')
    if (id === 'form') return plain(this.backupForm ? 'Backup company' : 'Outside company')
    if (id === 'login') return plain('Healthy')
    return plain('3 servers, all healthy')
  }

  apply(action: string): string {
    switch (action) {
      case 'rules':
        this.formAllowed = true
        return 'The security rules from before tonight are back.'
      case 'test':
        this.growingCookie = false
        return 'The marketing test is off and its cookie is deleted.'
      case 'logins':
        this.loginLasts = DAY
        this.loginsSince = this.sim.now
        return 'Logins last 24 hours again. Everyone got a new one.'
      case 'share':
        this.shareRenewal = true
        return 'When a login has ended, the page renews it once and the other requests wait for it.'
      case 'signout':
        this.cookiesSince = this.sim.now
        this.loginsSince = this.sim.now
        return 'Everyone was signed out and their cookies cleared. Most signed in again at once.'
      case 'backup':
        this.backupForm = true
        return 'Checkout now shows the form of the backup payment company.'
      case 'restart':
        return 'The API servers restarted one by one.'
      default:
        return 'Release 230 is live again, with the smaller button.'
    }
  }
}
