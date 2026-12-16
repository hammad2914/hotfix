import { useId, useState } from 'react'
import { glossary } from '../game/glossary'

/** A paragraph with [[terms]] that are explained below it when tapped. [[shown|term]] also works. */
export function Rich({ text }: { text: string }) {
  const [open, setOpen] = useState<string | null>(null)
  const id = useId()
  return (
    <>
      <p>
        {text.split(/(\[\[.+?\]\])/).map((part, i) => {
          if (!part.startsWith('[[')) return part
          const [shown, term = shown] = part.slice(2, -2).split('|')
          return (
            <button key={i} type="button" className="term" aria-expanded={open === term} aria-controls={id} onClick={() => setOpen(open === term ? null : term!)}>
              {shown}
            </button>
          )
        })}
      </p>
      <div id={id} role="status">
        {open && (
          <p className="meaning">
            <b>{open[0]!.toUpperCase() + open.slice(1)}.</b> {glossary[open]}
          </p>
        )}
      </div>
    </>
  )
}
