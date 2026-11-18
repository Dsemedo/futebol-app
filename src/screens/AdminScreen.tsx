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

function formatShortDate(value?: number) {
  if (!value) return null
  return new Date(value).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  })
}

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
      <header className="hero home-hero admin-hero">
        <div className="home-topbar">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            ← Voltar
          </button>
          <span className="admin-hero-kicker">MEU RACHA · ADMIN</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? 'Atualizando…' : 'Atualizar'}
          </button>
        </div>
        <h1>Painel Executivo</h1>
      </header>

      {error ? (
        <div className="toast toast-error" role="alert">
          {error}
        </div>
      ) : null}

      <section className="panel admin-scoreboard" aria-label="Indicadores gerais">
        <div className="admin-kpi-primary">
          <div className="admin-kpi-hero">
            <span className="admin-kpi-num is-gold">{computedStats.totalUsers}</span>
            <span className="admin-kpi-cap">Contas cadastradas</span>
          </div>
          <div className="admin-kpi-hero">
            <span className="admin-kpi-num is-gold">{computedStats.totalRachas}</span>
            <span className="admin-kpi-cap">Rachas criados</span>
          </div>
          <div className="admin-kpi-hero">
            <span className="admin-kpi-num is-leaf">{computedStats.totalPlayersAcrossRachas}</span>
            <span className="admin-kpi-cap">Jogadores nas listas</span>
          </div>
        </div>

        <div className="admin-kpi-secondary">
          <div className="admin-kpi-sub">
            <strong>{computedStats.ownersCount}</strong>
            <span>Donos de racha</span>
          </div>
          <div className="admin-kpi-sub">
            <strong>{computedStats.collaboratorsCount}</strong>
            <span>Co-organizadores</span>
          </div>
          <div className="admin-kpi-sub">
            <strong>{computedStats.totalMatchesAcrossRachas}</strong>
            <span>Partidas jogadas</span>
          </div>
        </div>
      </section>

      <section className="panel admin-directory-panel" aria-labelledby="admin-users-title">
        <div className="admin-directory-head">
          <div className="admin-directory-title-row">
            <h2 id="admin-users-title">Contas e Rachas</h2>
            <span className="racha-chip is-owner">
              {filteredUsers.length} de {users.length}
            </span>
          </div>

          <div className="admin-search-box">
            <svg
              className="admin-search-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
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
              placeholder="Buscar pessoa, e-mail, nome ou código do racha…"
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

          <div className="admin-segmented" role="tablist" aria-label="Filtrar contas">
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'all'}
              className={`admin-seg-btn ${filter === 'all' ? 'is-active' : ''}`}
              onClick={() => setFilter('all')}
            >
              <span>Todos</span>
              <small>{users.length}</small>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'owners'}
              className={`admin-seg-btn ${filter === 'owners' ? 'is-active' : ''}`}
              onClick={() => setFilter('owners')}
            >
              <span>Donos</span>
              <small>{computedStats.ownersCount}</small>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'collaborators'}
              className={`admin-seg-btn ${filter === 'collaborators' ? 'is-active' : ''}`}
              onClick={() => setFilter('collaborators')}
            >
              <span>Co-org</span>
              <small>{computedStats.collaboratorsCount}</small>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filter === 'empty'}
              className={`admin-seg-btn ${filter === 'empty' ? 'is-active' : ''}`}
              onClick={() => setFilter('empty')}
            >
              <span>Sem racha</span>
              <small>{emptyCount}</small>
            </button>
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <p className="empty">
            {loading ? 'Carregando dados…' : 'Nenhuma conta encontrada para este filtro.'}
          </p>
        ) : (
          <ul className="admin-user-list">
            {filteredUsers.map((account) => {
              const ownedRachas = account.rachas?.filter((r) => r.role === 'owner') ?? []
              const collabRachas = account.rachas?.filter((r) => r.role === 'editor') ?? []
              const initial = (account.name.trim()[0] ?? '?').toUpperCase()
              const joined = formatShortDate(account.createdAt)

              return (
                <li key={account.id} className="admin-user-card">
                  <div className="admin-user-top">
                    <div className="admin-user-avatar" aria-hidden="true">
                      {initial}
                    </div>
                    <div className="admin-user-identity">
                      <div className="admin-user-name-line">
                        <strong>{account.name}</strong>
                        {account.isAppOwner ? (
                          <span className="admin-badge is-gold">Admin</span>
                        ) : null}
                        {account.ownedRachasCount > 0 ? (
                          <span className="admin-badge is-leaf">
                            Dono · {account.ownedRachasCount}
                          </span>
                        ) : null}
                        {account.collaboratorRachasCount > 0 ? (
                          <span className="admin-badge is-gold">
                            Co-org · {account.collaboratorRachasCount}
                          </span>
                        ) : null}
                        {account.ownedRachasCount === 0 &&
                        account.collaboratorRachasCount === 0 ? (
                          <span className="admin-badge">Sem racha</span>
                        ) : null}
                      </div>
                      <div className="admin-user-subline">
                        <span>{account.email}</span>
                        {joined ? <span>· desde {joined}</span> : null}
                      </div>
                    </div>

                    {!account.isAppOwner ? (
                      <button
                        type="button"
                        className="admin-delete-btn"
                        disabled={busy}
                        onClick={() => setDeleteTarget(account)}
                        title="Excluir conta"
                      >
                        Excluir
                      </button>
                    ) : null}
                  </div>

                  <div className="admin-user-statbar">
                    <div>
                      <b>{account.ownedRachasCount}</b>
                      <span>racha{account.ownedRachasCount === 1 ? '' : 's'} criado{account.ownedRachasCount === 1 ? '' : 's'}</span>
                    </div>
                    <div>
                      <b>{account.collaboratorRachasCount}</b>
                      <span>como co-org</span>
                    </div>
                    <div>
                      <b>{account.totalPlayersInOwnedRachas}</b>
                      <span>jogador{account.totalPlayersInOwnedRachas === 1 ? '' : 'es'} nas listas</span>
                    </div>
                  </div>

                  {ownedRachas.length > 0 || collabRachas.length > 0 ? (
                    <div className="admin-user-rachas">
                      {ownedRachas.map((r) => (
                        <button
                          key={`own-${r.id}`}
                          type="button"
                          className="admin-racha-row"
                          onClick={() => onOpenRacha(r.code)}
                        >
                          <div className="admin-racha-row-left">
                            <span className="admin-racha-row-title">{r.title}</span>
                            <span className="admin-racha-row-meta">
                              {r.playersCount} jogador{r.playersCount === 1 ? '' : 'es'} ·{' '}
                              {r.matchesCount} jogo{r.matchesCount === 1 ? '' : 's'}
                              {r.collaboratorsCount > 0
                                ? ` · ${r.collaboratorsCount} co-org`
                                : ''}
                            </span>
                          </div>
                          <div className="admin-racha-row-right">
                            <span className="admin-code-pill is-owner">Dono · {r.code}</span>
                            <span className="admin-racha-arrow" aria-hidden="true">
                              →
                            </span>
                          </div>
                        </button>
                      ))}
                      {collabRachas.map((r) => (
                        <button
                          key={`col-${r.id}`}
                          type="button"
                          className="admin-racha-row"
                          onClick={() => onOpenRacha(r.code)}
                        >
                          <div className="admin-racha-row-left">
                            <span className="admin-racha-row-title">{r.title}</span>
                            <span className="admin-racha-row-meta">
                              {r.playersCount} jogador{r.playersCount === 1 ? '' : 'es'} ·{' '}
                              {r.matchesCount} jogo{r.matchesCount === 1 ? '' : 's'}
                            </span>
                          </div>
                          <div className="admin-racha-row-right">
                            <span className="admin-code-pill is-editor">Co-org · {r.code}</span>
                            <span className="admin-racha-arrow" aria-hidden="true">
                              →
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : null}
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
