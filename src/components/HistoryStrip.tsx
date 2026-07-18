import type { HistoryEntry } from '../types'

type Props = {
  history: HistoryEntry[]
}

export function HistoryStrip({ history }: Props) {
  if (history.length === 0) return null

  return (
    <section className="history" aria-labelledby="history-title">
      <h2 id="history-title">Últimos resultados</h2>
      <ul>
        {history.map((entry) => (
          <li key={entry.id}>
            {entry.isDraw ? (
              <>
                <strong>Empate</strong> — {entry.loserName}
              </>
            ) : (
              <>
                <strong>{entry.winnerName}</strong> venceu {entry.loserName}
              </>
            )}
            {entry.nextName ? <> · {entry.nextName} subiu</> : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
