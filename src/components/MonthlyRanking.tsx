import { useState } from 'react'
import type { MonthlyTally, ScorerTally } from '../types'
import { formatMonthKey, monthKeyOf } from '../lib/goals'

type Props = {
  monthlyScorers: MonthlyTally
  nightScorers: ScorerTally[]
}

type PeriodScope = 'night' | 'month'
type RankTab = 'goals' | 'assists' | 'participation'

const VISIBLE_NIGHT = 15
const VISIBLE_MONTHLY = 25

export function MonthlyRanking({ monthlyScorers, nightScorers }: Props) {
  const currentMonth = monthKeyOf()
  const monthKeys = Array.from(
    new Set([currentMonth, ...Object.keys(monthlyScorers)]),
  ).sort((a, b) => b.localeCompare(a))

  const hasNightData = nightScorers.some(
    (entry) => entry.goals > 0 || (entry.assists ?? 0) > 0,
  )

  const [period, setPeriod] = useState<PeriodScope>(() =>
    hasNightData ? 'night' : 'month',
  )
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonth)
  const [tab, setTab] = useState<RankTab>('goals')

  const activeMonth = monthKeys.includes(selectedMonth) ? selectedMonth : currentMonth
  const monthlyRawEntries =
    monthlyScorers[activeMonth] && monthlyScorers[activeMonth].length > 0
      ? monthlyScorers[activeMonth]
      : activeMonth === currentMonth
        ? nightScorers
        : []

  const rawEntries = period === 'night' ? nightScorers : monthlyRawEntries
  const maxVisible = period === 'night' ? VISIBLE_NIGHT : VISIBLE_MONTHLY

  const goalsRanked = [...rawEntries]
    .filter((entry) => entry.goals > 0)
    .sort((x, y) => y.goals - x.goals || (y.assists ?? 0) - (x.assists ?? 0))
    .slice(0, maxVisible)

  const assistsRanked = [...rawEntries]
    .filter((entry) => (entry.assists ?? 0) > 0)
    .sort((x, y) => (y.assists ?? 0) - (x.assists ?? 0) || y.goals - x.goals)
    .slice(0, maxVisible)

  const participationRanked = [...rawEntries]
    .filter((entry) => entry.goals + (entry.assists ?? 0) > 0)
    .sort(
      (x, y) =>
        y.goals + (y.assists ?? 0) - (x.goals + (x.assists ?? 0)) ||
        y.goals - x.goals,
    )
    .slice(0, maxVisible)

  const activeList =
    tab === 'goals'
      ? goalsRanked
      : tab === 'assists'
        ? assistsRanked
        : participationRanked

  const podium = activeList.slice(0, 3)

  function statLabel(entry: ScorerTally) {
    const assists = entry.assists ?? 0
    if (tab === 'goals') {
      return `${entry.goals} gol${entry.goals === 1 ? '' : 's'}`
    }
    if (tab === 'assists') {
      return `${assists} assist.`
    }
    return `${entry.goals + assists} part. (${entry.goals}G · ${assists}A)`
  }

  return (
    <section className="panel monthly-panel" aria-labelledby="monthly-ranking-title">
      <div className="ranking-period-switch" role="tablist" aria-label="Período do ranking">
        <button
          type="button"
          role="tab"
          aria-selected={period === 'night'}
          className={`ranking-period-btn ${period === 'night' ? 'is-active' : ''}`}
          onClick={() => setPeriod('night')}
        >
          <span>Hoje (Noite)</span>
          {hasNightData ? <small>{nightScorers.length}</small> : null}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={period === 'month'}
          className={`ranking-period-btn ${period === 'month' ? 'is-active' : ''}`}
          onClick={() => setPeriod('month')}
        >
          <span>Mês ({formatMonthKey(activeMonth).split(' ')[0]})</span>
        </button>
      </div>

      <div className="panel-head">
        <div className="monthly-head-row">
          <h2 id="monthly-ranking-title">
            {period === 'night' ? 'Artilharia da noite' : 'Ranking mensal'}
          </h2>
          <span className={`racha-chip ${period === 'night' ? 'is-owner' : 'is-editor'}`}>
            {period === 'night' ? 'Hoje' : formatMonthKey(activeMonth)}
          </span>
        </div>
        <p>
          {period === 'night'
            ? 'Quem está decidindo a pelada de hoje.'
            : 'Acumulado das peladas do mês. Mantido mesmo ao zerar o racha da noite.'}
        </p>
      </div>

      {period === 'month' && monthKeys.length > 1 ? (
        <div className="chips month-picker" role="group" aria-label="Escolher mês">
          {monthKeys.map((key) => (
            <button
              key={key}
              type="button"
              className={`chip ${key === activeMonth ? 'is-on' : ''}`}
              aria-pressed={key === activeMonth}
              onClick={() => setSelectedMonth(key)}
            >
              {formatMonthKey(key)}
            </button>
          ))}
        </div>
      ) : null}

      <div className="rank-tabs" role="tablist" aria-label="Categoria do ranking">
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
          {period === 'night'
            ? tab === 'assists'
              ? 'Nenhuma assistência anotada hoje ainda.'
              : 'Nenhum gol anotado na pelada de hoje ainda.'
            : tab === 'assists'
              ? 'Nenhuma assistência registrada neste mês ainda.'
              : tab === 'goals'
                ? 'Nenhum gol registrado neste mês ainda.'
                : 'Nenhuma participação em gol registrada neste mês ainda.'}
        </p>
      ) : (
        <>
          <div className="monthly-podium" aria-label="Pódio">
            {podium.map((entry, idx) => (
              <div
                key={`${entry.playerId}-${entry.name}`}
                className={`podium-card pos-${idx + 1}`}
              >
                <span className="podium-rank">{idx + 1}º</span>
                <strong className="podium-name">{entry.name}</strong>
                <span className="podium-stat">{statLabel(entry)}</span>
              </div>
            ))}
          </div>

          <ol className="scorer-rank monthly-rank-list">
            {activeList.map((entry, index) => {
              const assists = entry.assists ?? 0
              const total = entry.goals + assists
              return (
                <li key={`${entry.playerId}-${entry.name}`}>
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
        </>
      )}
    </section>
  )
}
