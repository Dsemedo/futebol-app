import type { AuthUser } from '../lib/api'

type Props = {
  users: AuthUser[]
  loading: boolean
  busy: boolean
  error: string | null
  onApprove: (userId: string) => void
  onReject: (userId: string) => void
  onRevoke: (userId: string) => void
  onRefresh: () => void
  onBack: () => void
}

function formatDate(value?: number) {
  if (!value) return null
  return new Date(value).toLocaleString('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function ApprovalsScreen({
  users,
  loading,
  busy,
  error,
  onApprove,
  onReject,
  onRevoke,
  onRefresh,
  onBack,
}: Props) {
  const pending = users.filter((u) => !u.approved && !u.rejected && !u.isAppOwner)
  const approved = users.filter((u) => u.approved || u.isAppOwner)
  const rejected = users.filter((u) => u.rejected && !u.approved && !u.isAppOwner)

  return (
    <main className="screen home-screen approvals-screen">
      <header className="hero home-hero">
        <div className="home-topbar">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            ← Voltar
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onRefresh} disabled={loading}>
            {loading ? 'Atualizando…' : 'Atualizar'}
          </button>
        </div>
        <h1>Aprovações</h1>
        <p className="lede">Só quem você aceitar pode criar um racha.</p>
      </header>

      {error ? (
        <div className="toast toast-error" role="alert">
          {error}
        </div>
      ) : null}

      <section className="panel" aria-labelledby="pending-title">
        <div className="panel-head">
          <h2 id="pending-title">Aguardando · {pending.length}</h2>
        </div>
        {pending.length === 0 ? (
          <p className="empty">{loading ? 'Carregando…' : 'Nenhuma conta aguardando aprovação.'}</p>
        ) : (
          <ul className="admin-user-list">
            {pending.map((account) => (
              <li key={account.id} className="admin-user-item">
                <div className="admin-user-copy">
                  <strong>{account.name}</strong>
                  <span>{account.email}</span>
                  {formatDate(account.createdAt) ? (
                    <span>Criada em {formatDate(account.createdAt)}</span>
                  ) : null}
                </div>
                <div className="admin-user-actions">
                  <button
                    type="button"
                    className="btn btn-accent"
                    disabled={busy}
                    onClick={() => onApprove(account.id)}
                  >
                    Aceitar
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost danger"
                    disabled={busy}
                    onClick={() => onReject(account.id)}
                  >
                    Reprovar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel" aria-labelledby="approved-title">
        <div className="panel-head">
          <h2 id="approved-title">Aceitas · {approved.length}</h2>
        </div>
        {approved.length === 0 ? (
          <p className="empty">{loading ? 'Carregando…' : 'Nenhuma conta aceita ainda.'}</p>
        ) : (
          <ul className="admin-user-list">
            {approved.map((account) => (
              <li key={account.id} className="admin-user-item">
                <div className="admin-user-copy">
                  <strong>{account.name}</strong>
                  <span>{account.email}</span>
                  <span className="admin-user-status">
                    {account.isAppOwner ? 'Dono do app' : 'Aceita'}
                  </span>
                </div>
                {!account.isAppOwner ? (
                  <div className="admin-user-actions">
                    <button
                      type="button"
                      className="btn btn-ghost danger"
                      disabled={busy}
                      onClick={() => onRevoke(account.id)}
                    >
                      Revogar
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {rejected.length > 0 ? (
        <section className="panel" aria-labelledby="rejected-title">
          <div className="panel-head">
            <h2 id="rejected-title">Reprovadas · {rejected.length}</h2>
          </div>
          <ul className="admin-user-list">
            {rejected.map((account) => (
              <li key={account.id} className="admin-user-item">
                <div className="admin-user-copy">
                  <strong>{account.name}</strong>
                  <span>{account.email}</span>
                  <span className="admin-user-status">Reprovada</span>
                </div>
                <div className="admin-user-actions">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() => onApprove(account.id)}
                  >
                    Aceitar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  )
}
