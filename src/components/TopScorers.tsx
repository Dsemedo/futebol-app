import { useState } from 'react'
import type { ScorerTally } from '../types'

type Props = {
  scorers: ScorerTally[]
}

type RankTab = 'goals' | 'assists' | 'participation'

const VISIBLE = 10

export function TopScorers({ scorers }: Props) {
  const [tab, setTab] = useState<RankTab>('goals')

  const goalsRanked = [...scorers]
    .filter((entry) => entry.goals > 0)
    .sort((x, y) => y.goals - x.goals || (y.assists ?? 0) - (x.assists ?? 0))
    .slice(0, VISIBLE)

  const assistsRanked = [...scorers]
    .filter((entry) => (entry.assists ?? 0) > 0)
    .sort((x, y) => (y.assists ?? 0) - (x.assists ?? 0) || y.goals - x.goals)
    .slice(0, VISIBLE)

  const participationRanked = [...scorers]
    .filter((entry) => entry.goals + (entry.assists ?? 0) > 0)
    .sort(
      (x, y) =>
        y.goals + (y.assists ?? 0) - (x.goals + (x.assists ?? 0)) ||
        y.goals - x.goals,
    )
    .slice(0, VISIBLE)

  if (participationRanked.length === 0) return null

  const activeList =
    tab === 'goals'
      ? goalsRanked
      : tab === 'assists'
        ? assistsRanked
        : participationRanked

  const title =
    tab === 'goals'
      ? 'Artilharia da noite'
      : tab === 'assists'
        ? 'Assistências da noite'
        : 'Participações em gols'

  return (
    <section className="history top-scorers" aria-labelledby="top-scorers-title">
      <h2 id="top-scorers-title">{title}</h2>

      <div className="rank-tabs" role="tablist" aria-label="Rankings da noite">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'goals'}
          className={`rank-tab ${tab === 'goals' ? 'is-active' : ''}`}
          onClick={() => setTab('goals')}
        >
          Gols
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'assists'}
          className={`rank-tab ${tab === 'assists' ? 'is-active' : ''}`}
          onClick={() => setTab('assists')}
        >
          Assistências
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'participation'}
          className={`rank-tab ${tab === 'participation' ? 'is-active' : ''}`}
          onClick={() => setTab('participation')}
        >
          Participação
        </button>
      </div>

      {activeList.length === 0 ? (
        <p className="empty">
          {tab === 'assists'
            ? 'Nenhuma assistência anotada ainda.'
            : 'Nenhum gol anotado ainda.'}
        </p>
      ) : (
        <ol className="scorer-rank">
          {activeList.map((entry, index) => {
            const assists = entry.assists ?? 0
            const total = entry.goals + assists
            return (
              <li key={entry.playerId}>
                <span className="scorer-pos">{index + 1}º</span>
                <span className="scorer-name">{entry.name}</span>
                {tab === 'goals' ? (
                  <span className="scorer-goals">
                    {entry.goals} <small>gol{entry.goals === 1 ? '' : 's'}</small>
                  </span>
                ) : tab === 'assists' ? (
                  <span className="scorer-goals">
                    {assists} <small>assist.</small>
                  </span>
                ) : (
                  <span className="scorer-stat-group">
                    <span className="scorer-breakdown">
                      {entry.goals}G · {assists}A
                    </span>
                    <span className="scorer-goals">
                      {total} <small>part.</small>
                    </span>
                  </span>
                )}
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
