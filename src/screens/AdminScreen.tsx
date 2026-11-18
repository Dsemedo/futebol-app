import { useState } from 'react'
import { ConfirmSheet } from '../components/ConfirmSheet'
import type { AdminOverviewStats, AdminUserOverview } from '../lib/api'

type Props = {
  stats: AdminOverviewStats | null
  users: AdminUserOverview[]
  loading: boolean
  busy: boolean
  error: string | null
  onOpenRacha: (code: string) => void
  onDeleteUser: (userId: string) => void
  onRefresh: () => void
  onBack: () => void
}

type FilterMode = 'all' | 'owners' | 'collaborators' | 'empty'

export function AdminScreen({
  stats,
  users,
  loading,
  busy,
  error,
  onOpenRacha,
  onDeleteUser,
  onRefresh,
  onBack,
}: Props) {
  const [filter, setFilter] = useState<FilterMode>('all')
  const [search, setSearch] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<AdminUserOverview | null>(null)

  const computedStats: AdminOverviewStats = stats ?? {
    totalUsers: users.length,
    ownersCount: users.filter((u) => (u.ownedRachasCount ?? 0) > 0).length,
    collaboratorsCount: users.filter((u) => (u.collaboratorRachasCount ?? 0) > 0).length,
    totalRachas: users.reduce((sum, u) => sum + (u.ownedRachasCount ?? 0), 0),
    totalPlayersAcrossRachas: users.reduce(
      (sum, u) => sum + (u.totalPlayersInOwnedRachas ?? 0),
      0,
    ),
    totalMatchesAcrossRachas: 0,
  }

  const emptyCount = users.filter(
    (u) => (u.ownedRachasCount ?? 0) === 0 && (u.collaboratorRachasCount ?? 0) === 0,
  ).length

  const query = search.trim().toLowerCase()
  const filteredUsers = users.filter((u) => {
    if (filter === 'owners' && u.ownedRachasCount === 0) return false
    if (filter === 'collaborators' && u.collaboratorRachasCount === 0) return false
    if (filter === 'empty' && (u.ownedRachasCount > 0 || u.collaboratorRachasCount > 0)) return false
    if (!query) return true
    return (
      u.name.toLowerCase().includes(query) ||
      u.email.toLowerCase().includes(query) ||
      u.rachas.some(
        (r) => r.title.toLowerCase().includes(query) || r.code.toLowerCase().includes(query),
      )
    )
  })

  return (
    <main className="screen home-screen admin-screen">
      <header className="hero home-hero">
        <div className="home-topbar">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            ← Voltar
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? 'Atualizando…' : 'Atualizar'}
          </button>
        </div>
        <h1>Painel do Admin</h1>
      </header>

      {error ? (
        <div className="toast toast-error" role="alert">
          {error}
        </div>
      ) : null}

      <section className="panel" aria-label="Resumo da plataforma">
        <div className="panel-head compact">
          <h2>Resumo</h2>
        </div>
        <div className="admin-stats-grid">
          <div className="admin-stat-box">
            <strong>{computedStats.totalUsers}</strong>
            <span>Contas</span>
          </div>
          <div className="admin-stat-box">
            <strong>{computedStats.ownersCount}</strong>
            <span>Donos de racha</span>
          </div>
          <div className="admin-stat-box">
            <strong>{computedStats.collaboratorsCount}</strong>
            <span>Co-organizadores</span>
          </div>
          <div className="admin-stat-box">
            <strong>{computedStats.totalRachas}</strong>
            <span>Rachas criados</span>
          </div>
          <div className="admin-stat-box">
            <strong>{computedStats.totalPlayersAcrossRachas}</strong>
            <span>Jogadores</span>
          </div>
          <div className="admin-stat-box">
            <strong>{computedStats.totalMatchesAcrossRachas}</strong>
            <span>Partidas</span>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="admin-users-title">
        <div className="admin-directory-head">
          <div className="admin-directory-title-row">
            <div className="panel-head">
              <h2 id="admin-users-title">Usuários ({filteredUsers.length})</h2>
            </div>
          </div>

          <div className="admin-search-box">
            <svg
              className="admin-search-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <line x1="20" y1="20" x2="16.2" y2="16.2" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar nome, e-mail ou código do racha…"
              aria-label="Buscar usuário ou racha"
            />
            {search ? (
              <button
                type="button"
                className="admin-search-clear"
                onClick={() => setSearch('')}
                aria-label="Limpar busca"
              >
                ×
              </button>
            ) : null}
          </div>

          <div className="chips" role="tablist" aria-label="Filtrar usuários">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`chip ${filter === 'all' ? 'is-on' : 'is-muted'}`}
              onClick={() => setFilter('all')}
            >
              Todos ({users.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'owners'}
              className={`chip ${filter === 'owners' ? 'is-on' : 'is-muted'}`}
              onClick={() => setFilter('owners')}
            >
              Donos ({computedStats.ownersCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'collaborators'}
              className={`chip ${filter === 'collaborators' ? 'is-on' : 'is-muted'}`}
              onClick={() => setFilter('collaborators')}
            >
              Co-org ({computedStats.collaboratorsCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'empty'}
              className={`chip ${filter === 'empty' ? 'is-on' : 'is-muted'}`}
              onClick={() => setFilter('empty')}
            >
              Sem racha ({emptyCount})
            </button>
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <p className="empty">
            {loading ? 'Carregando…' : 'Nenhum usuário encontrado.'}
          </p>
        ) : (
          <ul className="admin-user-list">
            {filteredUsers.map((account) => {
              const userRachas = account.rachas ?? []

              return (
                <li key={account.id} className="admin-user-card">
                  <div className="admin-user-head">
                    <div className="admin-user-copy">
                      <div className="admin-user-name-line">
                        <strong>{account.name}</strong>
                        {account.isAppOwner ? (
                          <span className="racha-chip is-editor">Admin</span>
                        ) : null}
                      </div>
                      <span>{account.email}</span>
                    </div>

                    {!account.isAppOwner ? (
                      <button
                        type="button"
                        className="btn btn-ghost danger btn-sm"
                        disabled={busy}
                        onClick={() => setDeleteTarget(account)}
                      >
                        Excluir
                      </button>
                    ) : null}
                  </div>

                  {userRachas.length > 0 ? (
                    <ul className="racha-list admin-racha-sublist">
                      {userRachas.map((r) => {
                        const isEditor = r.role === 'editor'
                        return (
                          <li key={`${r.role}-${r.id}`}>
                            <button
                              type="button"
                              className="racha-list-item"
                              onClick={() => onOpenRacha(r.code)}
                            >
                              <span className="racha-list-title">{r.title}</span>
                              <span className="racha-list-chips">
                                <span
                                  className={`racha-chip ${isEditor ? 'is-editor' : 'is-owner'}`}
                                >
                                  {isEditor ? 'Co-organizador' : 'Dono'}
                                </span>
                                <span className="racha-chip">Código {r.code}</span>
                                <span className="racha-chip">
                                  {r.playersCount} jogador{r.playersCount === 1 ? '' : 'es'} ·{' '}
                                  {r.matchesCount} jogo{r.matchesCount === 1 ? '' : 's'}
                                </span>
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <p className="admin-user-empty">Sem racha vinculado</p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {deleteTarget ? (
        <ConfirmSheet
          title={`Excluir conta de ${deleteTarget.name}?`}
          description={`Isso apaga a conta (${deleteTarget.email}) e os ${deleteTarget.ownedRachasCount} racha(s) criados por ela.`}
          confirmLabel="Excluir conta"
          busy={busy}
          onConfirm={() => {
            const id = deleteTarget.id
            setDeleteTarget(null)
            onDeleteUser(id)
          }}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </main>
  )
}
