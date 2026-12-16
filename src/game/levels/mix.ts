import type { Rung } from './types'

/** Every call comes from one of the other paths, and the player is not told which. */
export const mix: Rung[] = [
  {
    id: 41,
    path: 'mix',
    step: 1,
    rank: 'Intern',
    headline: 'One thing is broken, somewhere',
    teaser: 'It could be the page, the code, the database or the servers.',
  },
  {
    id: 42,
    path: 'mix',
    step: 2,
    rank: 'Junior',
    headline: 'Nobody knows whose problem it is',
    teaser: 'Several things changed lately, and most of them are innocent.',
  },
  {
    id: 43,
    path: 'mix',
    step: 3,
    rank: 'Engineer',
    headline: 'Every team says it is not them',
    teaser: 'The hardest outages of all four paths, in no order.',
  },
]
