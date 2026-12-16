import { useEffect, useReducer, useRef, useState } from 'react'
import { HINT_PRICE, type Incident, type Result } from '../game/incident'
import type { GuideStep } from '../game/levels'
import { parts } from '../game/parts'
import { clock, lookName, minutes, money, percent } from './format'
import { Steps } from './Steps'
import { Timeline } from './Timeline'
import { Traffic } from './Traffic'

/** Simulated seconds that pass in one real second while something is being done. */
const PACE = 110
const WATCH_PACE = 330
/** Where the main road runs: a little below the middle, so the words above it have room. */
const MIDDLE = 0.62

/** The one thing to do next, in a sentence. */
function advice(incident: Incident) {
  if (incident.stage === 1) return 'Orders are failing. Open a graph or a log below, and look for what changed just before the alarm.'
  if (incident.stage === 3)
    return incident.evidence.length
      ? 'Orders are going through. Close the incident: name the cause and the clue that proves it.'
      : 'Orders are going through, but you cannot prove why yet. Open a clue that shows what went wrong.'
  if (!incident.used.size) return 'Try a fix, or open more clues first. A good fix removes the cause, not only the errors.'
  if (incident.events.some((e) => e.kind === 'back')) return 'It broke again, so the cause is still there. Open more clues or try another fix.'
  return 'Not fixed yet. Open more clues, try another fix, or wait a minute and watch.'
}

/** A guided outage: the first thing on the list that has not been done. */
function guidance(incident: Incident): GuideStep {
  const todo = incident.level.guide!.steps.find((s) => !(s.open ? incident.opened.has(s.open) : incident.used.has(s.fix!)))
  if (todo) return todo
  return incident.calm
    ? { say: 'Orders are going through again. Now close the incident: say what the cause was, and pick the clue that showed it to you.' }
    : { fix: 'wait', say: 'That was the right fix, and it needs a moment to work. Wait and watch.' }
}

export function Play({ incident, guided, onDone, onLeave }: { incident: Incident; guided: boolean; onDone: (r: Result) => void; onLeave: () => void }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [part, setPart] = useState<string | null>(null)
  const [cause, setCause] = useState('')
  const [proof, setProof] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const { world, level, step } = incident
  const busy = !!step

  useEffect(() => {
    if (!busy) return
    let last = performance.now()
    // A timer instead of animation frames, so time keeps moving in a hidden tab.
    const timer = setInterval(() => {
      const now = performance.now()
      const real = Math.min(1, (now - last) / 1000)
      last = now
      const watching = incident.step && incident.step.until - incident.step.from > 1200
      incident.advance(real * (watching ? WATCH_PACE : PACE))
      redraw()
      if (incident.result) onDone(incident.result)
    }, 60)
    return () => clearInterval(timer)
  }, [busy, incident, onDone])

  const go = (what: () => void) => {
    what()
    redraw()
    if (incident.result) onDone(incident.result)
  }

  const failing = world.failing(45)
  const last = incident.events[0]!
  const customers = level.nodes[0]!
  const guide = guided ? guidance(incident) : null
  // A guided outage shows only what its current sentence is about.
  const stage = guide ? (guide.open ? 1 : guide.fix ? 2 : 3) : incident.stage
  const choosePart = (id: string) => setPart(part === id ? null : id)

  return (
    <main className="play">
      <div className="scene">
        <header className="status">
          <div>
            <h1>{incident.calm ? 'Orders are going through' : level.headline}</h1>
            <p role="status">{step ? `${step.label}…` : last.kind === 'alarm' ? level.alarm : last.kind === 'hint' ? last.text : `${last.title}. ${last.text}`}</p>
          </div>
          <dl>
            <div>
              <dt>Time</dt>
              <dd>{clock(incident.now)}</dd>
            </div>
            <div>
              <dt>Orders failing</dt>
              <dd className={failing > 0.05 ? 'bad' : undefined}>{percent(failing)}</dd>
            </div>
            <div>
              <dt>Money lost</dt>
              <dd>{money(incident.lost)}</dd>
            </div>
          </dl>
        </header>
        <div className="stage">
          <Traffic incident={incident} middle={MIDDLE} part={part} onPart={choosePart} />
        </div>
        <div className="voices">
          <button type="button" aria-pressed={part === customers.id} onClick={() => choosePart(customers.id)}>
            {customers.name}
          </button>
          {part ? (
            <span className="about" role="status">
              {part !== customers.id && <b>{level.nodes.find((n) => n.id === part)!.name}</b>} {parts[level.nodes.find((n) => n.id === part)!.name]}
            </span>
          ) : (
            world.voices
              .slice(-2)
              .reverse()
              .map((v) => (
                <span key={v.t}>
                  <b>{v.name}</b> {v.text}
                </span>
              ))
          )}
        </div>
        <div className="passing" style={{ width: `${incident.progress * 100}%` }} />
      </div>

      <section className="next" aria-label="What to do next">
        <Steps stage={stage} />
        <p role="status">{guide ? guide.say : advice(incident)}</p>
        {stage === 3 && (
          <button type="button" className="lead" disabled={busy || !incident.evidence.length} onClick={() => dialog.current!.showModal()}>
            Close the incident
          </button>
        )}
      </section>

      <div className={stage === 1 ? 'desk alone' : 'desk'}>
        <Timeline incident={incident} part={part} next={guide?.open} onLook={(id) => go(() => incident.look(id))} />

        {stage > 1 && (
          <aside className="fixes">
            <h2>Try a fix</h2>
            <div className="fix-list">
              {level.actions.map((a) => {
                const done = incident.used.has(a.id) && !a.again
                return (
                  <button key={a.id} type="button" disabled={busy || done} data-done={done || undefined} data-next={guide?.fix === a.id || undefined} onClick={() => go(() => incident.act(a.id))}>
                    {a.label}
                    <small>{done ? 'Done' : minutes(a.minutes)}</small>
                  </button>
                )
              })}
              <button type="button" disabled={busy} data-next={guide?.fix === 'wait' || undefined} onClick={() => go(() => incident.wait())}>
                Wait and watch
                <small>{minutes(1)}</small>
              </button>
            </div>
          </aside>
        )}
      </div>

      <div className="help">
        {incident.hints.length < 3 && (
          <button type="button" className="text" disabled={busy} onClick={() => go(() => incident.hint())}>
            Ask a senior, {money(HINT_PRICE)}
          </button>
        )}
        <button type="button" className="text" disabled={busy} onClick={() => go(() => incident.handOver())}>
          Give up and see the answer
        </button>
        <button type="button" className="text" onClick={onLeave}>
          Leave
        </button>
      </div>

      <dialog ref={dialog} aria-labelledby="cause-title">
        <form
          method="dialog"
          onSubmit={() => {
            go(() => incident.close(cause, proof))
            setCause('')
            setProof('')
          }}
        >
          <section>
            <h2 id="cause-title">What was the real cause?</h2>
            <p>{guided ? 'Think of what the first clue showed, and of the change that fits it.' : 'After this we watch the next 30 minutes. If you only hid the problem, it will come back.'}</p>
            <div className="causes">
              {level.causes.map((c) => (
                <label key={c.id}>
                  <input type="radio" name="cause" value={c.id} checked={cause === c.id} onChange={() => setCause(c.id)} />
                  {c.label}
                </label>
              ))}
            </div>
          </section>
          <section>
            <h2>What proves it?</h2>
            <p>{guided ? 'Pick the clue that showed you the problem itself. Recent changes only told you who to suspect.' : 'Choose from the clues you have opened. Recent changes are suspects, not proof.'}</p>
            <div className="causes">
              {incident.evidence.map((l) => (
                <label key={l.id}>
                  <input type="radio" name="proof" value={l.id} checked={proof === l.id} onChange={() => setProof(l.id)} />
                  {lookName(level, l)}
                </label>
              ))}
            </div>
          </section>
          <div className="row">
            <button type="submit" className="lead" disabled={!cause || !proof}>
              Close the incident
            </button>
            <button type="button" className="text" onClick={() => dialog.current!.close()}>
              Keep looking
            </button>
          </div>
        </form>
      </dialog>
    </main>
  )
}
