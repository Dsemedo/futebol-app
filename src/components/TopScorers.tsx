import type { ScorerTally } from '../types'

type Props = {
  scorers: ScorerTally[]
}

const VISIBLE = 10

export function TopScorers({ scorers }: Props) {
  if (scorers.length === 0) return null
  const ranked = [...scorers].sort((x, y) => y.goals - x.goals).slice(0, VISIBLE)

  return (
    <section className="history top-scorers" aria-labelledby="top-scorers-title">
      <h2 id="top-scorers-title">Artilharia da noite</h2>
      <ol className="scorer-rank">
        {ranked.map((entry, index) => (
          <li key={entry.playerId}>
            <span className="scorer-pos">{index + 1}º</span>
            <span className="scorer-name">{entry.name}</span>
            <span className="scorer-goals">
              {entry.goals} <small>gol{entry.goals === 1 ? '' : 's'}</small>
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
