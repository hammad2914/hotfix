import { useState } from 'react'
import { Incident } from '../game/incident'
import { pathName, paths, rungsOf, sources, type PathId, type Rung } from '../game/levels'
import { unlocked, type Progress } from '../game/progress'
import { money } from './format'
import { Traffic } from './Traffic'

interface Props {
  progress: Progress
  path: PathId
  onPath: (path: PathId) => void
  onPlay: (rung: Rung) => void
  onGuide: (rung: Rung) => void
}

export function Levels({ progress, path, onPath, onPlay, onGuide }: Props) {
  const rungs = rungsOf(path)
  // The picture shows the level you point at, and first the one to play next.
  const [pointed, setPointed] = useState<Rung | null>(null)
  const shown = pointed && rungs.includes(pointed) ? pointed : (rungs.find((r) => unlocked(progress, r) && !progress.passed.includes(r.id)) ?? rungs[0]!)
  const [ready] = useState(() => new Map<number, Incident>())
  const app = sources(shown)[0]!
  let incident = ready.get(app.id)
  if (!incident) ready.set(app.id, (incident = new Incident(app, Object.keys(app.stories)[0]!, 3)))
  const started = Object.keys(progress.causes).length > 0
  const stories = rungs.flatMap(sources).flatMap((l) => Object.entries(l.stories).map(([id, s]) => ({ id, title: s.title, met: progress.causes[id] })))
  const met = stories.filter((s) => s.met)

  return (
    <main className="levels">
      <div className="view" aria-hidden="true">
        <Traffic key={app.id} incident={incident} middle={0.5} labels={false} />
      </div>
      <h1>Choose a level</h1>
      <section className="paths" aria-label="Kind of work">
        <div>
          {paths.map((p) => (
            <button key={p.id} type="button" className="path" aria-pressed={p.id === path} onClick={() => onPath(p.id)}>
              {p.label ?? p.name}
            </button>
          ))}
        </div>
        <p className="quiet">{path === 'mix' ? 'Each outage comes from one of the other four. You find out which one at the end.' : 'Your choice is remembered, and you can change it at any time.'}</p>
      </section>

      <section className="ladder" aria-label={`${pathName(path)} levels`}>
        <ol>
          {rungs.map((l) => {
            const open = unlocked(progress, l)
            const best = progress.best[l.id]
            return (
              <li key={l.id} className={open ? undefined : 'locked'} data-on={l === shown || undefined} onMouseEnter={() => setPointed(l)} onFocus={() => setPointed(l)}>
                <span className="rank">{l.rank}</span>
                <span className="teaser">
                  <b>{l.headline}</b>
                  {l.teaser}
                </span>
                <span className="best">
                  <span className="dots" role="img" aria-label={`${best?.marks ?? 0} of 3 marks`}>
                    {[1, 2, 3].map((n) => (
                      <i key={n} className={n <= (best?.marks ?? 0) ? 'on' : undefined} />
                    ))}
                  </span>
                  {best ? `${best.minutes} min, ${money(best.lost)} lost` : open ? 'Not played yet' : 'Opens when you pass the level before'}
                </span>
                <button type="button" className={open && !progress.passed.includes(l.id) ? 'lead' : 'plain'} disabled={!open} onClick={() => onPlay(l)}>
                  {open ? 'Play' : 'Locked'}
                </button>
              </li>
            )
          })}
        </ol>
        {started ? (
          <button type="button" className="text" onClick={() => onGuide(rungs[0]!)}>
            Show me how to play again
          </button>
        ) : (
          <p className="quiet">Your first level shows you how to play, step by step.</p>
        )}
      </section>

      {met.length > 0 && (
        <section className="casebook">
          <h2>Outages you have met</h2>
          <p className="quiet">
            {met.length} of {stories.length}. The ones you got wrong come back sooner.
          </p>
          <ul>
            {met.map((s) => (
              <li key={s.id}>
                <b>{s.title}</b>
                <span className={s.met!.right ? 'knew' : 'missed'}>{s.met!.right ? 'Solved' : 'Not solved yet'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}
