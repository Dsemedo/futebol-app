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

function formatDate(value?: number) {
  if (!value) return null
  return new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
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
    totalPlayersAcrossRachas: users.reduce((sum, u) => sum + (u.totalPlayersInOwnedRachas ?? 0), 0),
    totalMatchesAcrossRachas: 0,
  }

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
        <p className="hint">
          Visão geral de usuários cadastrados, donos de racha, colaboradores e jogadores nas listas.
        </p>
      </header>

      {error ? (
        <div className="toast toast-error" role="alert">
          {error}
        </div>
      ) : null}

      <section className="panel admin-kpi-panel" aria-label="Resumo geral">
        <div className="admin-kpi-grid">
          <div className="admin-kpi-card">
            <span className="admin-kpi-value">{computedStats.totalUsers}</span>
            <span className="admin-kpi-label">Contas cadastradas</span>
          </div>
          <div className="admin-kpi-card">
            <span className="admin-kpi-value">{computedStats.ownersCount}</span>
            <span className="admin-kpi-label">Donos de racha</span>
          </div>
          <div className="admin-kpi-card">
            <span className="admin-kpi-value">{computedStats.collaboratorsCount}</span>
            <span className="admin-kpi-label">Co-organizadores</span>
          </div>
          <div className="admin-kpi-card">
            <span className="admin-kpi-value">{computedStats.totalRachas}</span>
            <span className="admin-kpi-label">Rachas criados</span>
          </div>
          <div className="admin-kpi-card">
            <span className="admin-kpi-value">{computedStats.totalPlayersAcrossRachas}</span>
            <span className="admin-kpi-label">Pessoas nas listas</span>
          </div>
          <div className="admin-kpi-card">
            <span className="admin-kpi-value">{computedStats.totalMatchesAcrossRachas}</span>
            <span className="admin-kpi-label">Partidas no histórico</span>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="admin-users-title">
        <div className="panel-head">
          <h2 id="admin-users-title">Usuários · {filteredUsers.length}</h2>
        </div>

        <div className="admin-controls">
          <input
            type="search"
            className="admin-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, e-mail ou código do racha…"
          />
          <div className="admin-filter-pills" role="tablist" aria-label="Filtrar usuários">
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${filter === 'all' ? 'is-active' : ''}`}
              onClick={() => setFilter('all')}
            >
              Todos ({users.length})
            </button>
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${filter === 'owners' ? 'is-active' : ''}`}
              onClick={() => setFilter('owners')}
            >
              Donos ({computedStats.ownersCount})
            </button>
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${filter === 'collaborators' ? 'is-active' : ''}`}
              onClick={() => setFilter('collaborators')}
            >
              Colaboradores ({computedStats.collaboratorsCount})
            </button>
            <button
              type="button"
              className={`btn btn-ghost btn-sm ${filter === 'empty' ? 'is-active' : ''}`}
              onClick={() => setFilter('empty')}
            >
              Sem racha
            </button>
          </div>
        </div>

        {filteredUsers.length === 0 ? (
          <p className="empty">
            {loading ? 'Carregando dados do painel…' : 'Nenhum usuário encontrado para este filtro.'}
          </p>
        ) : (
          <ul className="admin-user-list">
            {filteredUsers.map((account) => {
              const ownedRachas = account.rachas?.filter((r) => r.role === 'owner') ?? []
              const collabRachas = account.rachas?.filter((r) => r.role === 'editor') ?? []

              return (
                <li key={account.id} className="admin-user-card">
                  <div className="admin-user-header">
                    <div className="admin-user-copy">
                      <div className="admin-user-title-row">
                        <strong>{account.name}</strong>
                        {account.isAppOwner ? (
                          <span className="racha-chip is-owner">Admin</span>
                        ) : null}
                        {account.ownedRachasCount > 0 ? (
                          <span className="racha-chip is-owner">
                            Dono ({account.ownedRachasCount})
                          </span>
                        ) : null}
                        {account.collaboratorRachasCount > 0 ? (
                          <span className="racha-chip is-editor">
                            Colaborador ({account.collaboratorRachasCount})
                          </span>
                        ) : null}
                        {account.ownedRachasCount === 0 && account.collaboratorRachasCount === 0 ? (
                          <span className="racha-chip">Sem racha</span>
                        ) : null}
                      </div>
                      <span>{account.email}</span>
                      {formatDate(account.createdAt) ? (
                        <span className="admin-user-date">
                          Cadastro em {formatDate(account.createdAt)}
                        </span>
                      ) : null}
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

                  <div className="admin-user-metrics">
                    <span>
                      <strong>{account.ownedRachasCount}</strong> racha(s) criado(s)
                    </span>
                    <span>
                      <strong>{account.collaboratorRachasCount}</strong> como colaborador
                    </span>
                    <span>
                      <strong>{account.totalPlayersInOwnedRachas}</strong> pessoa(s) nos rachas dele
                    </span>
                  </div>

                  {ownedRachas.length > 0 || collabRachas.length > 0 ? (
                    <div className="admin-user-rachas">
                      {ownedRachas.map((r) => (
                        <button
                          key={`own-${r.id}`}
                          type="button"
                          className="admin-racha-pill"
                          onClick={() => onOpenRacha(r.code)}
                          title="Abrir este racha"
                        >
                          <span className="admin-racha-pill-main">
                            <strong>{r.title}</strong>
                            <span className="racha-chip is-owner">Dono · {r.code}</span>
                          </span>
                          <span className="admin-racha-pill-sub">
                            {r.playersCount} pessoa(s) na lista · {r.matchesCount} partida(s) ·{' '}
                            {r.collaboratorsCount} co-org
                          </span>
                        </button>
                      ))}
                      {collabRachas.map((r) => (
                        <button
                          key={`col-${r.id}`}
                          type="button"
                          className="admin-racha-pill"
                          onClick={() => onOpenRacha(r.code)}
                          title="Abrir este racha"
                        >
                          <span className="admin-racha-pill-main">
                            <strong>{r.title}</strong>
                            <span className="racha-chip is-editor">Colaborador · {r.code}</span>
                          </span>
                          <span className="admin-racha-pill-sub">
                            {r.playersCount} pessoa(s) na lista · {r.matchesCount} partida(s)
                          </span>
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
