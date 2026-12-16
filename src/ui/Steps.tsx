const STEPS = ['Find clues', 'Fix it', 'Prove it']

/** The three steps of every outage. Stage 0 means that none has begun. */
export function Steps({ stage }: { stage: number }) {
  return (
    <ol className="steps">
      {STEPS.map((name, i) => (
        <li key={name} aria-current={stage === i + 1 ? 'step' : undefined} className={stage > i + 1 ? 'past' : undefined}>
          {name}
        </li>
      ))}
    </ol>
  )
}
