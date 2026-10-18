import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import type { SessionUser } from '../lib/session'
import {
  approveAdminUser,
  listAdminUsers,
  revokeAdminUser,
  type AuthUser,
  type RachaSummary,
} from '../lib/api'

type Props = {
  user: SessionUser
  rachas: RachaSummary[]
  rachasLoading?: boolean
  creating?: boolean
  opening?: boolean
  error?: string | null
  onLogout: () => void
  onOpen: (code: string) => Promise<void>
  onCreate: (title: string) => Promise<void>
}

export function HomeScreen({
  user,
  rachas,
  rachasLoading = false,
  creating,
  opening,
  error,
  onLogout,
  onOpen,
  onCreate,
}: Props) {
  const [title, setTitle] = useState('Racha de hoje')
  const [localError, setLocalError] = useState<string | null>(null)
  const [openingCode, setOpeningCode] = useState<string | null>(null)
  const [adminUsers, setAdminUsers] = useState<AuthUser[]>([])
  const [adminBusy, setAdminBusy] = useState(false)
  const [adminError, setAdminError] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const initial = (user.name.trim()[0] ?? '?').toUpperCase()

  useEffect(() => {
    if (!menuOpen) return undefined
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  // Legacy sessions may omit `approved` until /api/me refreshes — treat as allowed.
  const approved = Boolean(user.isAppOwner) || user.approved !== false
  const isAppOwner = Boolean(user.isAppOwner)
  const ownedCount = rachas.filter((r) => r.role !== 'editor').length
  const showCreate = !rachasLoading && ownedCount === 0 && approved
  const pendingUsers = adminUsers.filter((u) => !u.approved && !u.isAppOwner)

  const refreshAdmin = useCallback(async () => {
    if (!isAppOwner) {
      setAdminUsers([])
      return
    }
    try {
      const data = await listAdminUsers()
      setAdminUsers(data.users)
      setAdminError(null)
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Falha ao carregar contas')
    }
  }, [isAppOwner])

  useEffect(() => {
    void refreshAdmin()
  }, [refreshAdmin])

  async function handleCreate(event: FormEvent) {
    event.preventDefault()
    setLocalError(null)
    try {
      await onCreate(title.trim() || 'Racha')
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Não deu pra criar')
    }
  }

  async function handleOpen(code: string) {
    setLocalError(null)
    setOpeningCode(code)
    try {
      await onOpen(code)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Não deu pra abrir')
    } finally {
      setOpeningCode(null)
    }
  }

  async function handleApprove(userId: string) {
    setAdminBusy(true)
    setAdminError(null)
    try {
      await approveAdminUser(userId)
      await refreshAdmin()
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Não deu pra aceitar')
    } finally {
      setAdminBusy(false)
    }
  }

  async function handleRevoke(userId: string) {
    setAdminBusy(true)
    setAdminError(null)
    try {
      await revokeAdminUser(userId)
      await refreshAdmin()
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Não deu pra revogar')
    } finally {
      setAdminBusy(false)
    }
  }

  return (
    <main className="screen home-screen">
      <header className="hero home-hero">
        <div className="home-topbar">
          <p className="brand brand-compact">Meu Racha</p>
          <div className="account-menu" ref={menuRef}>
            <button
              type="button"
              className="avatar-btn"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls="account-menu"
              aria-label={`Conta de ${user.name}`}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {initial}
            </button>
            {menuOpen ? (
              <div className="account-popover" id="account-menu" role="menu">
                <div className="account-popover-copy">
                  <strong>{user.name}</strong>
                  <span>{user.email}</span>
                </div>
                <button
                  type="button"
                  role="menuitem"
                  className="btn btn-ghost danger btn-sm"
                  onClick={onLogout}
                >
                  Sair
                </button>
              </div>
            ) : null}
          </div>
        </div>
        <h1>Olá, {user.name}.</h1>
        <p className="lede">
          {approved
            ? 'Abra um racha e comande times, cronômetro e fila ao vivo.'
            : 'Conta criada. Assim que o dono aceitar, você poderá criar um racha.'}
        </p>
      </header>

      {!approved ? (
        <section className="panel pending-panel">
          <div className="panel-head">
            <h2>Aguardando aceite</h2>
            <p>
              Você já pode entrar na conta. Criar racha só libera depois que o dono do
              app aceitar seu cadastro.
            </p>
          </div>
        </section>
      ) : null}

      {showCreate ? (
        <section className="panel">
          <div className="panel-head">
            <h2>Criar racha</h2>
            <p>
              Cada conta cria um racha. Você pode convidar outro usuário pra editar
              junto.
            </p>
          </div>
          <form className="auth-form" onSubmit={(e) => void handleCreate(e)}>
            <label>
              Nome do racha
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={60}
                required
              />
            </label>
            {(localError || error) && <p className="form-error">{localError || error}</p>}
            <button type="submit" className="btn btn-accent btn-lg" disabled={creating || opening}>
              {creating ? 'Abrindo…' : 'Criar racha'}
            </button>
          </form>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <h2>Rachas</h2>
          <p>
            {rachasLoading
              ? 'Buscando seus rachas…'
              : 'Os que você criou ou em que é co-organizador.'}
          </p>
        </div>
        {rachasLoading ? (
          <p className="empty">Carregando…</p>
        ) : rachas.length === 0 ? (
          <p className="empty">Você ainda não tem nenhum racha.</p>
        ) : (
          <ul className="racha-list">
            {rachas.map((racha) => {
              const isOpening = opening && openingCode === racha.code
              const roleLabel = racha.role === 'editor' ? 'Co-organizador' : 'Dono'
              return (
                <li key={racha.id}>
                  <button
                    type="button"
                    className="racha-list-item"
                    disabled={Boolean(creating || opening)}
                    onClick={() => void handleOpen(racha.code)}
                  >
                    <span className="racha-list-title">{racha.title}</span>
                    <span className="racha-list-chips">
                      {isOpening ? (
                        <span className="racha-chip">Abrindo…</span>
                      ) : (
                        <>
                          <span
                            className={`racha-chip ${racha.role === 'editor' ? 'is-editor' : 'is-owner'}`}
                          >
                            {roleLabel}
                          </span>
                          <span className="racha-chip">Código {racha.code}</span>
                          {racha.updatedAt ? (
                            <span className="racha-chip">
                              {new Date(racha.updatedAt).toLocaleString('pt-BR', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          ) : null}
                        </>
                      )}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {(localError || error) && !showCreate ? (
          <p className="form-error">{localError || error}</p>
        ) : null}
      </section>

      {isAppOwner ? (
        <section className="panel admin-panel">
          <div className="panel-head">
            <h2>Contas</h2>
            <p>
              Aceite quem pode criar racha. Pendentes: {pendingUsers.length}.
            </p>
          </div>
          {adminError ? <p className="form-error">{adminError}</p> : null}
          {adminUsers.length === 0 ? (
            <p className="empty">Nenhuma conta ainda.</p>
          ) : (
            <ul className="admin-user-list">
              {adminUsers.map((account) => (
                <li key={account.id} className="admin-user-item">
                  <div className="admin-user-copy">
                    <strong>{account.name}</strong>
                    <span>{account.email}</span>
                    <span className="admin-user-status">
                      {account.isAppOwner
                        ? 'Dono do app'
                        : account.approved
                          ? 'Aceito'
                          : 'Aguardando'}
                    </span>
                  </div>
                  <div className="admin-user-actions">
                    {!account.approved && !account.isAppOwner ? (
                      <button
                        type="button"
                        className="btn btn-accent"
                        disabled={adminBusy}
                        onClick={() => void handleApprove(account.id)}
                      >
                        Aceitar
                      </button>
                    ) : null}
                    {account.approved && !account.isAppOwner ? (
                      <button
                        type="button"
                        className="btn btn-ghost danger"
                        disabled={adminBusy}
                        onClick={() => void handleRevoke(account.id)}
                      >
                        Revogar
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </main>
  )
}
