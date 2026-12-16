import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Incident } from '../game/incident'
import { levels, levelsOf, paths, type LevelDef, type PathId } from '../game/levels'
import { money, percent } from './format'
import { Play } from './Play'
import { Report } from './Report'
import { road, type Road, type Time } from './road'
import { Traffic } from './Traffic'

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const incidentOf = (variant: string, seed = 3) => new Incident(levels.find((l) => l.stories[variant])!, variant, seed)
/** Do things one after the other, at once. */
function played(incident: Incident, ...steps: ((i: Incident) => void)[]) {
  for (const step of steps) {
    step(incident)
    incident.skip()
  }
  return incident
}
const nothing = () => {}
const goTo = (top: number) => scrollTo({ top, behavior: still() ? 'auto' : 'smooth' })
const goToPart = (id: string) => goTo(document.getElementById(id)!.getBoundingClientRect().top + scrollY)

interface Props {
  /** The words on the button for somebody who has played before, or null. */
  next: string | null
  onPlay: () => void
  onLevels: (path?: PathId) => void
}

/** One night, from the alarm at dusk to the morning after. */
export function Landing({ next, onPlay, onLevels }: Props) {
  const play = (
    <button type="button" className="go" onClick={onPlay}>
      {next ?? 'Play the first level'}
    </button>
  )
  return (
    <div className="landing">
      <header className="bar">
        <b>Hotfix</b>
        <nav>
          <button type="button" onClick={() => goToPart('how')}>
            How it works
          </button>
          <button type="button" onClick={() => goToPart('outages')}>
            What can break
          </button>
          <button type="button" onClick={() => onLevels()}>
            All levels
          </button>
        </nav>
      </header>
      <main>
        <Opening play={play} />
        <How />
        <Outages onLevels={onLevels} />
        <WrongFix />
        <section className="morning">
          <Scene time="dawn" />
          <div className="words">
            <h2>Make it to the morning.</h2>
            <p>Your first alarm is an easy one, and the game shows you what to do. No sign-up, nothing to install.</p>
            <div className="act">{play}</div>
          </div>
        </section>
      </main>
      <footer>
        <b>Hotfix</b>
        <p>PizzaNow is a made-up company. Its problems are real ones.</p>
        <button type="button" onClick={() => onLevels()}>
          All levels
        </button>
      </footer>
    </div>
  )
}

function Scene({ time, failing = 0 }: { time: Time; failing?: number }) {
  const place = useRef<HTMLCanvasElement>(null)
  const lights = useRef<HTMLCanvasElement>(null)
  const scene = useRef<Road>(null)
  const first = useRef(failing)
  useLayoutEffect(() => {
    const s = road(place.current!, lights.current!, time, first.current)
    scene.current = s
    return s.stop
  }, [time])
  useEffect(() => {
    if (scene.current) scene.current.failing = failing
  }, [failing])
  return (
    <div className="scene3d" aria-hidden="true">
      <canvas ref={place} />
      <canvas ref={lights} />
    </div>
  )
}

/** A real outage fills the red lanes and drives both numbers, at the speed it happens. */
function Opening({ play }: { play: ReactNode }) {
  const incident = useMemo(() => incidentOf('certificate'), [])
  const [now, setNow] = useState({ failing: incident.world.failing(45), lost: 0 })
  useEffect(() => {
    if (still()) return
    const timer = setInterval(() => {
      // Nobody is watching, or the evening has been seen.
      if (document.hidden || scrollY > innerHeight || incident.now > 3600) return
      if (!incident.step) incident.wait()
      incident.advance(1)
      setNow({ failing: incident.world.failing(45), lost: incident.lost })
    }, 1000)
    return () => clearInterval(timer)
  }, [incident])
  return (
    <section className="opening">
      <Scene time="dusk" failing={now.failing} />
      <div className="words">
        <h1>
          <span>An app just broke.</span> <span>Find out why.</span>
        </h1>
        <p>A free browser game for developers. You are the engineer on duty: find the clues, fix the app, and prove what went wrong.</p>
        <div className="act">
          {play}
          <button type="button" className="more" onClick={() => goToPart('how')}>
            See how it works
          </button>
        </div>
      </div>
      <p className="live">
        <span>
          Orders failing <b className="bad">{percent(now.failing)}</b>
        </span>
        <span>
          Money lost <b>{money(now.lost)}</b>
        </span>
      </p>
    </section>
  )
}

/* ---------- How it works ---------- */

const HOW = [
  { name: 'Find clues', text: 'Open graphs, error messages and recent changes. Here the memory climbs to its limit, and the servers stop.', spot: '[data-look="servers.graphs"]' },
  { name: 'Fix it', text: 'Pick a fix and watch the orders. Every minute costs money, and some fixes only hide the problem.', spot: '.fixes' },
  { name: 'Prove it', text: 'Name the cause and the clue that proves it. Then read how real teams stop it from happening again.', spot: '.report-result' },
]

/** The page moves as usual. Only the picture stays in place while its three steps go by. */
function How() {
  const [step, setStep] = useState(0)
  const track = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const follow = () => {
      const el = track.current!
      const room = el.offsetHeight - innerHeight
      // On small screens nothing stays in place, and the buttons change the step.
      if (room < innerHeight) return
      const gone = Math.min(1, Math.max(0, -el.getBoundingClientRect().top / room))
      el.style.setProperty('--gone', String(gone * HOW.length))
      setStep(Math.min(HOW.length - 1, Math.floor(gone * HOW.length)))
    }
    follow()
    addEventListener('scroll', follow, { passive: true })
    addEventListener('resize', follow)
    return () => {
      removeEventListener('scroll', follow)
      removeEventListener('resize', follow)
    }
  }, [])

  const choose = (i: number) => {
    const el = track.current!
    const room = el.offsetHeight - innerHeight
    if (room < innerHeight) setStep(i)
    else goTo(el.getBoundingClientRect().top + scrollY + (room * (i + 0.5)) / HOW.length)
  }

  const screen = useMemo(() => {
    const look = (id: string) => (i: Incident) => i.look(id)
    const graphs = look('servers.graphs')
    if (step < 2) {
      const incident = played(incidentOf('memory'), graphs, ...(step ? [look('changes')] : []))
      return <Play key={step} incident={incident} guided onDone={nothing} onLeave={nothing} />
    }
    const incident = played(incidentOf('memory'), graphs, look('changes'), (i) => i.act('rollback'), (i) => i.wait(), (i) => i.close('memory', 'servers.graphs'))
    return <Report rung={incident.level} incident={incident} result={incident.result!} opened={null} passed onNext={nothing} onLevels={nothing} />
  }, [step])

  return (
    <section className="how" id="how">
      <div className="wrap lead-in">
        <h2>One broken app. Three steps.</h2>
        <p>This is the real game, not a picture of it. A made-up pizza company is losing orders, and the phone that rings is yours.</p>
      </div>
      <div className="how-track" ref={track}>
        <div className="how-stage">
          <div className="how-steps" role="group" aria-label="The steps of a level">
            {HOW.map((h, i) => (
              <button key={h.name} type="button" aria-pressed={i === step} style={{ '--i': i } as CSSProperties} onClick={() => choose(i)}>
                <b>{h.name}</b>
                <span>{h.text}</span>
              </button>
            ))}
          </div>
          <Screen spot={HOW[step]!.spot}>{screen}</Screen>
        </div>
      </div>
    </section>
  )
}

/** The game at desktop size, made to fit, with a light on the part that matters. On a phone it is the phone version. */
function Screen({ spot, children }: { spot: string; children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null)
  const light = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = frame.current!
    const fit = () => {
      el.style.setProperty('--fit', String(el.clientWidth / 1280))
      const outer = el.getBoundingClientRect()
      const part = el.querySelector(spot)?.getBoundingClientRect()
      if (!part) return
      Object.assign(light.current!.style, {
        left: `${part.left - outer.left}px`,
        top: `${part.top - outer.top}px`,
        width: `${part.width}px`,
        height: `${Math.min(part.height, outer.bottom - part.top)}px`,
      })
    }
    fit()
    const resize = new ResizeObserver(fit)
    resize.observe(el)
    return () => resize.disconnect()
  }, [spot])
  return (
    <div className="screen" ref={frame} inert aria-hidden="true">
      <div>{children}</div>
      <div className="spot" ref={light} />
    </div>
  )
}

/* ---------- What can break ---------- */

function Outages({ onLevels }: { onLevels: (path: PathId) => void }) {
  const [level, setLevel] = useState<LevelDef>(levels[0]!)
  const [ready] = useState(() => new Map<LevelDef, Incident>())
  let incident = ready.get(level)
  if (!incident) ready.set(level, (incident = new Incident(level, Object.keys(level.stories)[0]!, 3)))
  return (
    <section className="outages" id="outages">
      <div className="wrap lead-in">
        <h2>36 ways an app can break.</h2>
        <p>Twelve alarms, and three possible causes behind each one. Play the kind of work you do, or the kind you want to learn.</p>
      </div>
      <div className="wrap outages-body">
        <div>
          {paths
            .filter((p) => p.id !== 'mix')
            .map((p) => (
              <section key={p.id}>
                <h3>{p.name}</h3>
                <ul>
                  {levelsOf(p.id).map((l) => (
                    <li key={l.id}>
                      <button type="button" data-on={l === level || undefined} onMouseEnter={() => setLevel(l)} onFocus={() => setLevel(l)} onClick={() => onLevels(p.id)}>
                        {l.headline}
                        <small>{l.rank}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </div>
        <figure aria-hidden="true">
          <div>
            <Traffic key={level.id} incident={incident} middle={0.5} />
          </div>
          <figcaption>{level.alarm}</figcaption>
        </figure>
      </div>
    </section>
  )
}

/* ---------- A wrong fix ---------- */

/** Really played: the checkout servers are restarted, and the same line climbs back to its limit. */
function WrongFix() {
  const { line, limit, at, y, fixed, full, minutes } = useMemo(() => {
    const incident = played(incidentOf('leak', 1), (i) => i.wait(), (i) => i.wait(), (i) => i.wait())
    // A fix takes effect a little before its last minute is over, so that its result can be seen.
    const fixed = incident.now + 20
    incident.act('restart')
    for (let i = 0; i < 9; i++) played(incident, (x) => x.wait())
    const view = incident.world.looks.find((l) => l.id === 'app.graphs')!.view()
    const chart = (view.kind === 'charts' ? view.charts : []).find((c) => c.limit)!
    const limit = chart.limit!.value
    const from = -13 * 60
    const points = chart.points.filter((p) => p.t >= from && p.v !== null)
    const until = points.at(-1)!.t
    const at = (t: number) => ((t - from) / (until - from)) * 100
    const y = (v: number) => 100 - (v / (limit * 1.12)) * 100
    const line = points.map((p) => `${at(p.t).toFixed(2)} ${y(p.v!).toFixed(2)}`).join('L')
    const full = points.find((p) => p.t > fixed + 60 && p.v! >= limit * 0.97)!.t
    return { line, limit, at, y, fixed, full, minutes: Math.round((full - fixed) / 60) }
  }, [])

  const moments = [
    [0, 'The alarm rings', `All ${limit} are taken.`],
    [fixed, 'You restart the servers', 'Orders go through again.'],
    [full, 'It breaks again', 'The cause is still there.'],
  ] as const

  const chart = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(still)
  useEffect(() => {
    const view = new IntersectionObserver(([e]) => e!.isIntersecting && setSeen(true), { threshold: 0.45 })
    view.observe(chart.current!)
    return () => view.disconnect()
  }, [])

  return (
    <section className="wrong">
      <div className="wrap lead-in">
        <h2>
          <span>The wrong fix works.</span> <span>For {minutes} minutes.</span>
        </h2>
        <p>Nothing here is scripted. Behind the game runs a simulated app, where every order waits its turn and uses up a connection to the database. Hide the problem, and it grows back.</p>
      </div>
      <figure>
        <figcaption>Database connections in use, out of {limit}</figcaption>
        <div className="curve3" ref={chart} data-seen={seen || undefined}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`All ${limit} connections are in use when the alarm rings. A restart frees them, and ${minutes} minutes later all are in use again.`}>
            <defs>
              <linearGradient id="heat" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0.08" stopColor="#ff5a45" stopOpacity="0.6" />
                <stop offset="0.5" stopColor="#f09a5c" stopOpacity="0.2" />
                <stop offset="1" stopColor="#f09a5c" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="stroke" gradientUnits="userSpaceOnUse" x1="0" y1="8" x2="0" y2="90">
                <stop offset="0" stopColor="#ff6a55" />
                <stop offset="0.6" stopColor="#ffd9a0" />
              </linearGradient>
            </defs>
            <path d={`M0 100L${line}L100 100Z`} fill="url(#heat)" />
            <path d={`M${line}`} fill="none" stroke="url(#stroke)" vectorEffect="non-scaling-stroke" />
          </svg>
          {moments.map(([t, title, text]) => (
            <p key={title} style={{ left: `${at(t)}%`, top: `${y(limit)}%` }}>
              <b>{title}</b>
              {text}
            </p>
          ))}
        </div>
        {/* Too narrow for words inside the graph: numbers there, and the words here. */}
        <ol className="moments">
          {moments.map(([, title, text]) => (
            <li key={title}>
              <b>{title}</b> {text}
            </li>
          ))}
        </ol>
      </figure>
    </section>
  )
}
