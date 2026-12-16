import '@fontsource/barlow/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import './styles.css'
import { StrictMode, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Incident, type Result } from './game/incident'
import { pathName, rungsOf, type PathId, type Rung } from './game/levels'
import { chooseOutage, guidedOutage, load, nextLevel, record, save, unlocked, type Outage } from './game/progress'
import { Landing } from './ui/Landing'
import { Levels } from './ui/Levels'
import { Play } from './ui/Play'
import { Report } from './ui/Report'

type Screen =
  | { name: 'landing' }
  | { name: 'levels' }
  | { name: 'play'; rung: Rung; incident: Incident; guided: boolean }
  | { name: 'report'; rung: Rung; incident: Incident; result: Result; opened: Rung | null }

/** Only these two pages have an address of their own. A game cannot be reloaded, so its address leads to the levels. */
const fromAddress = (): Screen => ({ name: location.hash === '#levels' || location.hash === '#play' ? 'levels' : 'landing' })

function App() {
  const [progress, setProgress] = useState(load)
  const [screen, setScreen] = useState<Screen>(fromAddress)
  const [last, setLast] = useState<Outage | null>(null)

  const show = (s: Screen) => {
    setScreen(s)
    const hash = s.name === 'landing' ? '' : `#${s.name}`
    if (location.hash !== hash) history.pushState(null, '', hash || location.pathname + location.search)
    scrollTo(0, 0)
  }
  useEffect(() => {
    const back = () => setScreen(fromAddress())
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [])

  const choosePath = (path: PathId) => {
    if (progress.path === path) return
    const chosen = { ...progress, path }
    save(chosen)
    setProgress(chosen)
  }

  const start = (rung: Rung, outage: Outage, guided: boolean) => {
    setLast(outage)
    choosePath(rung.path)
    show({ name: 'play', rung, incident: new Incident(outage.level, outage.variant, Math.floor(Math.random() * 1e9)), guided })
  }
  const guide = (rung: Rung) => start(rungsOf(rung.path)[0]!, guidedOutage(rung), true)
  // Nobody's first outage comes without help, whichever button starts it.
  const started = Object.keys(progress.causes).length > 0
  const play = (rung: Rung) => (started ? start(rung, chooseOutage(progress, rung, last), false) : guide(rung))

  const now = screen.name === 'play' ? screen : null
  const done = useCallback(
    (result: Result) => {
      if (!now) return
      const { rung, incident } = now
      const after = record(progress, rung, incident.variant, result)
      save(after)
      setProgress(after)
      const opened = rungsOf(rung.path).find((r) => unlocked(after, r) && !unlocked(progress, r)) ?? null
      setScreen({ name: 'report', rung, incident, result, opened })
      scrollTo(0, 0)
    },
    [now, progress],
  )

  const path = progress.path ?? 'backend'
  const next = nextLevel(progress, path)
  const toLevels = () => show({ name: 'levels' })

  return (
    <>
      {(screen.name === 'levels' || screen.name === 'report') && (
        <header className="top">
          <button type="button" className="brand" onClick={() => show({ name: 'landing' })} aria-label="Hotfix, to the first page">
            Hotfix
          </button>
          {screen.name !== 'levels' && (
            <button type="button" className="to-levels" onClick={toLevels}>
              All levels
            </button>
          )}
        </header>
      )}
      {screen.name === 'landing' && (
        <Landing
          next={started ? `Continue: ${pathName(path)}, ${next.rank}` : null}
          onPlay={() => play(next)}
          onLevels={(p) => {
            if (p) choosePath(p)
            toLevels()
          }}
        />
      )}
      {screen.name === 'levels' && <Levels progress={progress} path={path} onPath={choosePath} onPlay={play} onGuide={guide} />}
      {screen.name === 'play' && <Play key={screen.incident.seed} incident={screen.incident} guided={screen.guided} onDone={done} onLeave={toLevels} />}
      {screen.name === 'report' && <Report rung={screen.rung} incident={screen.incident} result={screen.result} opened={screen.opened} passed={progress.passed.includes(screen.rung.id)} onNext={play} onLevels={toLevels} />}
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
