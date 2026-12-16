import { useState } from 'react'
import type { Incident, Result } from '../game/incident'
import { pathName, type Rung } from '../game/levels'
import { lookName, money, shareText } from './format'
import { Rich } from './Rich'
import { Traffic } from './Traffic'

interface Props {
  /** What the player chose. On the Mix path the outage itself comes from another path. */
  rung: Rung
  incident: Incident
  result: Result
  /** The level this result just opened, if any. */
  opened: Rung | null
  /** Whether this level has been passed, now or earlier. */
  passed: boolean
  onNext: (rung: Rung) => void
  onLevels: () => void
}

export function Report({ rung, incident, result, opened, passed, onNext, onLevels }: Props) {
  const { story, level } = incident
  const [copied, setCopied] = useState(false)
  const share = shareText(pathName(rung.path), rung.rank, rung.step, result)
  const named = (id: string | undefined) => lookName(level, incident.world.looks.find((l) => l.id === id)!)
  const answer = level.causes.find((c) => c.id === incident.variant)!.label

  return (
    <main className="report">
      <div className="band">
        <Traffic incident={incident} middle={0.54} labels={false} />
      </div>
      <div className="report-story">
        <h1>{story.title}</h1>
        <p className="answer">{answer}.</p>
        {rung.path === 'mix' && <p className="quiet">This one came from the {pathName(level.path)} path.</p>}
        <h2>What happened</h2>
        <Rich text={story.happened} />
        <h2>What gave it away</h2>
        <Rich text={story.clue} />
        <p className="quiet">You can see it under {story.proof.map((id) => `“${named(id)}”`).join(' or ')}.</p>
        <h2>How to stop it happening again</h2>
        <Rich text={story.prevent} />
      </div>

      <div className="report-result">
        {result.handedOver ? (
          <p className="handed">You handed this one over, so it has no marks. It will come up again with different details.</p>
        ) : (
          <>
            <p className="tally">
              {result.minutes} min, {money(result.lost)} lost
            </p>
            <ul className="marks">
              <Mark on={result.stayedFixed} yes="It stayed fixed" no="It broke again after you closed it" />
              <Mark on={result.rightCause} yes="You named the right cause and proved it" no={result.named ? `The cause was right, but “${named(incident.firstProof)}” does not prove it` : 'The first cause you named was wrong'} />
              <Mark on={result.underPar} yes={`You lost less than ${money(story.par)}`} no={`You lost more than ${money(story.par)}`} />
            </ul>
            <pre className="share">{share}</pre>
            <button
              type="button"
              className="plain"
              onClick={() =>
                navigator.clipboard.writeText(share).then(
                  () => setCopied(true),
                  () => setCopied(false),
                )
              }
            >
              {copied ? 'Copied' : 'Copy my result'}
            </button>
          </>
        )}
        {!passed && !result.handedOver && <p>To pass this level you need 2 marks, and one must be for naming the right cause and proving it.</p>}
        {opened && <p className="opened-level">You have opened the {opened.rank} level.</p>}
        <div className="row">
          <button type="button" className="lead" onClick={() => onNext(opened ?? rung)}>
            {opened ? `Play the ${opened.rank} level` : `Play another ${rung.rank} outage`}
          </button>
          <button type="button" className="text" onClick={onLevels}>
            All levels
          </button>
        </div>
      </div>
    </main>
  )
}

function Mark({ on, yes, no }: { on: boolean; yes: string; no: string }) {
  return (
    <li className={on ? 'on' : undefined}>
      <i aria-hidden="true" />
      {on ? yes : no}
    </li>
  )
}
