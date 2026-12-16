import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Incident } from '../game/incident'
import type { Chart, Look, LogLine, Table } from '../game/world'
import { clock, minutes } from './format'

const FROM = -25 * 60
const LONGEST = 70 * 60

interface Props {
  incident: Incident
  /** The part picked in the picture. */
  part: string | null
  /** The clue a guided outage asks for. */
  next?: string
  onLook: (id: string) => void
}

/** Everything the player has read, as tracks that share one clock. */
export function Timeline({ incident, part, next, onLook }: Props) {
  const { world, level, now } = incident
  const [cursor, setCursor] = useState<number | null>(null)
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set())
  const ticks = useRef<HTMLDivElement>(null)
  const rows = useRef<HTMLDivElement>(null)

  const from = Math.max(FROM, now - LONGEST)
  const until = Math.max(14 * 60, now + 120)
  const at = (t: number) => ((t - from) / (until - from)) * 100
  const place = (id: string | null) => level.nodes.find((n) => n.id === id)?.name ?? ''

  const opened = [...incident.opened].map((id) => world.looks.find((l) => l.id === id)!)
  const closed = world.looks.filter((l) => !incident.opened.has(l.id))
  const did = incident.events.filter((e) => e.kind !== 'alarm').reverse()

  // Bring what was just opened into view.
  const count = useRef(opened.length)
  useEffect(() => {
    if (opened.length > count.current) reveal(rows.current?.querySelector(`[data-look="${opened.at(-1)!.id}"]`))
    count.current = opened.length
  }, [opened.length])
  useEffect(() => {
    if (part) reveal(rows.current?.querySelector(`[data-part="${part}"]`))
  }, [part])

  const marks: { t: number; kind: string }[] = [{ t: 0, kind: 'alarm' }, ...incident.events.filter((e) => e.kind === 'fix').map((e) => ({ t: e.t, kind: 'fix' }))]
  if (incident.opened.has('changes')) marks.push(...world.changes.map((c) => ({ t: c.t, kind: 'change' })))
  if (cursor !== null) marks.push({ t: cursor, kind: 'cursor' })

  const gap = until - from > 4200 ? 1200 : 600
  const hours: number[] = []
  for (let t = -1620; t < until - 60; t += gap) if (t > from + 60) hours.push(t)

  return (
    <div
      className={opened.length || did.length ? 'tracks' : 'tracks fresh'}
      onPointerMove={(e) => {
        const r = ticks.current!.getBoundingClientRect()
        const share = (e.clientX - r.left) / r.width
        setCursor(share < 0 || share > 1 || !opened.length ? null : Math.min(now, from + share * (until - from)))
      }}
      onPointerLeave={() => setCursor(null)}
    >
      <div className="axis" aria-hidden="true">
        <span>{opened.length > 0 && 'One clock for every track'}</span>
        <div ref={ticks}>
          {hours.map((t) => (
            <span key={t} className={t === 180 ? 'near' : undefined} style={{ left: `${at(t)}%` }}>
              {clock(t)}
            </span>
          ))}
          {at(0) > 3 && (
            <span className="alarm" style={{ left: `${at(0)}%` }}>
              Alarm
            </span>
          )}
          {cursor !== null && (
            <span className="here" style={{ left: `${at(cursor)}%` }}>
              {clock(cursor)}
            </span>
          )}
        </div>
      </div>

      <div className="rows" ref={rows} tabIndex={0} role="region" aria-label="What you have read">
        <div>
          {opened.length > 0 && (
            <div className="marks-layer" aria-hidden="true">
              {marks
                .filter((m) => m.t > from)
                .map((m, i) => (
                  <i key={i} className={m.kind} style={{ left: `${at(m.t)}%` }} />
                ))}
            </div>
          )}
          {did.length > 0 && (
            <section className="track solid">
              <h3 className="name">So far</h3>
              <ol className="list">
                {did.map((e, i) => (
                  <li key={i} className={e.kind}>
                    <time>{clock(e.t)}</time>
                    <span>
                      <b>{e.title}</b> {e.text}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {opened.length === 0 && <p className="empty">Time stands still while you think. Every clue and every fix takes a few minutes, and orders keep failing meanwhile.</p>}
          {opened.map((l) => (
            <Tracks
              key={l.id}
              look={l}
              part={place(l.node)}
              folded={folded.has(l.id)}
              onFold={() => {
                const next = new Set(folded)
                if (!next.delete(l.id)) next.add(l.id)
                setFolded(next)
              }}
              time={cursor ?? now}
              at={at}
              from={from}
            />
          ))}
        </div>
      </div>

      {closed.length > 0 && (
        <div className="unread">
          <h2>{opened.length || did.length ? 'More clues' : 'Clues you can open'}</h2>
          {[...level.nodes.map((n) => n.id), null].map((id) => {
            const here = closed.filter((l) => l.node === id)
            return (
              here.length > 0 && (
                <div key={id} data-on={(id !== null && id === part) || undefined}>
                  <span>{id ? place(id) : 'The whole app'}</span>
                  {here.map((l) => (
                    <button key={l.id} type="button" data-next={l.id === next || undefined} disabled={!!incident.step} onClick={() => onLook(l.id)} aria-label={`${id ? `${place(id)}: ` : ''}${l.label}, ${minutes(l.minutes)}`}>
                      {l.label}
                      <small>{minutes(l.minutes)}</small>
                    </button>
                  ))}
                </div>
              )
            )
          })}
        </div>
      )}
    </div>
  )
}

const reveal = (el: Element | null | undefined) =>
  el?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })

interface TrackProps {
  look: Look
  part: string
  folded: boolean
  onFold: () => void
  /** The moment to read off: under the pointer, or now. */
  time: number
  at: (t: number) => number
  from: number
}

function Tracks({ look, part, folded, onFold, time, at, from }: TrackProps) {
  const view = look.view()
  const name = (title: string) => (
    <h3 className="name">
      <button type="button" aria-expanded={!folded} onClick={onFold} title={folded ? 'Unfold' : 'Fold'}>
        {title}
        {part && <small>{part}</small>}
      </button>
    </h3>
  )
  const row = (key: string, title: string, body: ReactNode, kind = '') => (
    <section key={key} className={`track ${kind} ${folded ? 'folded' : ''}`}>
      {name(title)}
      {!folded && body}
    </section>
  )
  return (
    <div data-look={look.id} data-part={look.node ?? 'changes'}>
      {view.kind === 'charts' && view.charts.map((c) => row(c.title, c.title, <Curve chart={c} time={time} at={at} from={from} />))}
      {view.kind === 'log' && row('log', look.label, <Log lines={view.lines} time={time} at={at} from={from} />, 'logs')}
      {view.kind === 'table' && row('table', look.label, <DataTable table={view.table} />, 'solid')}
      {view.kind === 'changes' &&
        row(
          'changes',
          look.label,
          <ol className="list">
            {view.changes.map((c) => (
              <li key={c.who} className={c.t > from ? 'recent' : undefined}>
                <time>{clock(c.t)}</time>
                <span>
                  <b>{c.who}</b> {c.text}
                </span>
              </li>
            ))}
          </ol>,
          'solid',
        )}
    </div>
  )
}

const short = (v: number) => (v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 || v === 0 ? String(Math.round(v)) : String(Number(v.toFixed(v < 1 ? 2 : 1))))

function niceTop(v: number) {
  const size = 10 ** Math.floor(Math.log10(Math.max(v, 0.1)))
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * size).find((k) => k >= v)!
}

/** One measure over time: one line, one scale. */
function Curve({ chart, time, at, from }: { chart: Chart; time: number; at: (t: number) => number; from: number }) {
  const points = chart.points.filter((p) => p.t >= from)
  const known = points.filter((p) => p.v !== null).map((p) => p.v!)
  const top = chart.max ?? niceTop(Math.max(...known, chart.limit?.value ?? 0, 0.1) * 1.08)
  const y = (v: number) => 94 - (Math.min(v, top) / top) * 82
  const show = (v: number) => `${short(v)}${chart.unit}`

  // Moments without data break the line.
  const runs: string[][] = [[]]
  for (const p of points) {
    if (p.v === null) runs.push([])
    else runs.at(-1)!.push(`${at(p.t).toFixed(2)} ${y(p.v).toFixed(1)}`)
  }
  const drawn = runs.filter((r) => r.length)
  const line = drawn.map((r) => `M${r.join('L')}`).join('')
  const area = drawn.map((r) => `M${r[0]!.split(' ')[0]} 94L${r.join('L')}L${r.at(-1)!.split(' ')[0]} 94Z`).join('')
  // Calm colours far from the limit, and red where it is reached.
  const id = useId().replace(/\W/g, '')
  const hot = chart.limit ? y(chart.limit.value) / 100 : -1
  const stops = (low: string, high: string) => (hot < 0 ? <stop stopColor={low} /> : [<stop key="a" offset={hot + 0.02} stopColor={high} />, <stop key="b" offset={Math.min(0.98, hot + 0.42)} stopColor={low} />])

  const here = points.findLast((p) => p.t <= time + 1 && p.v !== null)

  return (
    <>
      <div className="plot" role="img" aria-label={known.length ? `Between ${show(Math.min(...known))} and ${show(Math.max(...known))}, now ${show(known.at(-1)!)}.` : 'No data.'}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={`${id}line`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="100">
              {stops('#ffd9a0', '#ff6a55')}
            </linearGradient>
            <linearGradient id={`${id}area`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="100">
              {stops('#c98a55', '#ff5a45')}
            </linearGradient>
            <linearGradient id={`${id}fade`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="100">
              <stop stopColor="#fff" stopOpacity="0.62" />
              <stop offset="0.94" stopColor="#fff" stopOpacity="0.06" />
            </linearGradient>
            <mask id={`${id}mask`} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
              <rect width="100" height="100" fill={`url(#${id}fade)`} />
            </mask>
          </defs>
          <path d={area} fill={`url(#${id}area)`} mask={`url(#${id}mask)`} />
          {chart.limit && <line className="limit" x1="0" x2="100" y1={y(chart.limit.value)} y2={y(chart.limit.value)} />}
          <path className="curve" d={line} stroke={`url(#${id}line)`} />
        </svg>
        {chart.limit && (
          <span className={y(chart.limit.value) < 34 ? 'limit-name under' : 'limit-name'} style={{ top: `${y(chart.limit.value)}%` }}>
            {chart.limit.label} {show(chart.limit.value)}
          </span>
        )}
        <span className="scale">{show(top)}</span>
      </div>
      <b className="value">{here ? show(here.v!) : 'No data'}</b>
    </>
  )
}

/** Every line as a mark in time, and the words of the last ones before the pointer. */
function Log({ lines, time, at, from }: { lines: LogLine[]; time: number; at: (t: number) => number; from: number }) {
  const [all, setAll] = useState(false)
  const said = all ? lines : lines.filter((l) => l.t <= time + 1).slice(0, 3)
  return (
    <div className="log">
      <div className="ticks" aria-hidden="true">
        {lines
          .filter((l) => l.t > from)
          .map((l, i) => (
            <i key={i} className={l.level} style={{ left: `${at(l.t)}%` }} />
          ))}
      </div>
      <ol className={all ? 'all' : undefined} tabIndex={all ? 0 : undefined}>
        {said.map((l, i) => (
          <li key={i} className={l.level} title={l.text}>
            <time>{clock(l.t)}</time>
            <span>{l.text}</span>
          </li>
        ))}
        {!said.length && <li>{lines.length ? 'Nothing written before this.' : 'Nothing written here lately.'}</li>}
      </ol>
      {lines.length > 3 && (
        <button type="button" className="text" onClick={() => setAll(!all)}>
          {all ? 'Show less' : `Read all ${lines.length} lines`}
        </button>
      )}
    </div>
  )
}

function DataTable({ table }: { table: Table }) {
  return (
    <div className="table">
      <table>
        <thead>
          <tr>
            {table.columns.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r) => (
            <tr key={r[0]}>
              {r.map((cell, i) => (
                <td key={i}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.note && <p className="quiet">{table.note}</p>}
    </div>
  )
}
