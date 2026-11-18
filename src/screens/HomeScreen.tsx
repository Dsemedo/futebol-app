import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import type { SessionUser } from '../lib/session'
import {
  approveAdminUser,
  deleteMyAccount,
  rejectAdminUser,
  listAdminUsers,
  revokeAdminUser,
  type AuthUser,
  type RachaSummary,
} from '../lib/api'
import { ConfirmSheet } from '../components/ConfirmSheet'
import { PrivacySheet } from '../components/PrivacySheet'
import { ApprovalsScreen } from './ApprovalsScreen'

const ADMIN_REFRESH_MS = 60_000
/** Same cap as MAX_OWNED_RACHAS in server/app.ts; the server is what enforces it. */
const MAX_OWNED_RACHAS = 5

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
  onOpenLocal: () => void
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
  onOpenLocal,
}: Props) {
  const [title, setTitle] = useState('Racha de hoje')
  const [localError, setLocalError] = useState<string | null>(null)
  const [openingCode, setOpeningCode] = useState<string | null>(null)
  const [adminUsers, setAdminUsers] = useState<AuthUser[]>([])
  const [adminBusy, setAdminBusy] = useState(false)
  const [adminError, setAdminError] = useState<string | null>(null)
  const [adminLoading, setAdminLoading] = useState(false)
  const [view, setView] = useState<'home' | 'approvals'>('home')
  const [menuOpen, setMenuOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null)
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
  const canCreate = !rachasLoading && approved && ownedCount < MAX_OWNED_RACHAS
  const showCreate = canCreate && (ownedCount === 0 || createOpen)
  const atLimit = !rachasLoading && approved && ownedCount >= MAX_OWNED_RACHAS
  const pendingUsers = adminUsers.filter((u) => !u.approved && !u.rejected && !u.isAppOwner)
  const rejected = !approved && Boolean(user.rejected)

  const refreshAdmin = useCallback(async () => {
    if (!isAppOwner) {
      setAdminUsers([])
      return
    }
    setAdminLoading(true)
    try {
      const data = await listAdminUsers()
      setAdminUsers(data.users)
      setAdminError(null)
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Falha ao carregar contas')
    } finally {
      setAdminLoading(false)
    }
  }, [isAppOwner])

  useEffect(() => {
    void refreshAdmin()
    if (!isAppOwner) return undefined
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshAdmin()
    }
    const interval = window.setInterval(onVisible, ADMIN_REFRESH_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [isAppOwner, refreshAdmin])

  function openApprovals() {
    setMenuOpen(false)
    setView('approvals')
    void refreshAdmin()
  }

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

  async function handleReject(userId: string) {
    setAdminBusy(true)
    setAdminError(null)
    try {
      await rejectAdminUser(userId)
      await refreshAdmin()
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Não deu pra reprovar')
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

  async function handleDeleteAccount() {
    setDeletingAccount(true)
    setDeleteAccountError(null)
    try {
      await deleteMyAccount()
      setDeleteOpen(false)
      onLogout()
    } catch (err) {
      setDeleteAccountError(err instanceof Error ? err.message : 'Não deu pra excluir a conta')
      setDeletingAccount(false)
    }
  }

  if (isAppOwner && view === 'approvals') {
    return (
      <ApprovalsScreen
        users={adminUsers}
        loading={adminLoading}
        busy={adminBusy}
        error={adminError}
        onApprove={(id) => void handleApprove(id)}
        onReject={(id) => void handleReject(id)}
        onRevoke={(id) => void handleRevoke(id)}
        onRefresh={() => void refreshAdmin()}
        onBack={() => setView('home')}
      />
    )
  }

  const pendingCount = isAppOwner ? pendingUsers.length : 0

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
              aria-label={
                pendingCount > 0
                  ? `Conta de ${user.name}, ${pendingCount} aprovação(ões) pendente(s)`
                  : `Conta de ${user.name}`
              }
              onClick={() => setMenuOpen((open) => !open)}
            >
              {initial}
              {pendingCount > 0 ? (
                <span className="avatar-badge" aria-hidden="true">
                  {pendingCount}
                </span>
              ) : null}
            </button>
            {menuOpen ? (
              <div className="account-popover" id="account-menu" role="menu">
                <div className="account-popover-copy">
                  <strong>{user.name}</strong>
                  <span>{user.email}</span>
                </div>
                {isAppOwner ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="btn btn-ghost btn-sm menu-approvals"
                    onClick={openApprovals}
                  >
                    <span>Aprovações</span>
                    {pendingCount > 0 ? <span className="menu-count">{pendingCount}</span> : null}
                  </button>
                ) : null}
                <button
                  type="button"
                  role="menuitem"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setMenuOpen(false)
                    setPrivacyOpen(true)
                  }}
                >
                  Privacidade
                </button>
                {!isAppOwner ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="btn btn-ghost danger btn-sm"
                    onClick={() => {
                      setMenuOpen(false)
                      setDeleteAccountError(null)
                      setDeleteOpen(true)
                    }}
                  >
                    Excluir minha conta
                  </button>
                ) : null}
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
      </header>

      {pendingCount > 0 ? (
        <button type="button" className="approval-banner" onClick={openApprovals}>
          <span>
            {pendingCount === 1
              ? '1 conta aguardando aprovação'
              : `${pendingCount} contas aguardando aprovação`}
          </span>
          <span className="approval-banner-cta">Revisar</span>
        </button>
      ) : null}

      {!approved ? (
        <section className="panel pending-panel">
          <div className="panel-head">
            {rejected ? (
              <>
                <h2>Cadastro não aprovado</h2>
                <p>
                  Você ainda pode acompanhar rachas pelo link, entrar como co-organizador ou
                  organizar um racha local neste aparelho.
                </p>
              </>
            ) : (
              <>
                <h2>Aguardando aceite pra link ao vivo</h2>
                <p>
                  Criar link compartilhado libera após aprovação, mas você já pode organizar seu
                  racha completo neste aparelho agora mesmo.
                </p>
              </>
            )}
          </div>
          <div className="secondary-actions">
            <button type="button" className="btn btn-cta btn-lg" onClick={onOpenLocal}>
              Organizar racha neste celular
            </button>
          </div>
        </section>
      ) : null}

      {showCreate ? (
        <section className="panel">
          <div className="panel-head">
            <h2>Criar racha</h2>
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
            {ownedCount > 0 ? (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setCreateOpen(false)
                  setLocalError(null)
                }}
              >
                Cancelar
              </button>
            ) : null}
          </form>
        </section>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <h2>Rachas</h2>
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
        {canCreate && ownedCount > 0 && !createOpen ? (
          <div className="secondary-actions">
            <button
              type="button"
              className="btn btn-accent"
              onClick={() => {
                setCreateOpen(true)
                setLocalError(null)
              }}
            >
              + Novo racha
            </button>
          </div>
        ) : null}
        {atLimit ? (
          <p className="hint">
            Limite de {MAX_OWNED_RACHAS} rachas por conta. Exclua um para criar outro.
          </p>
        ) : null}
      </section>
      {privacyOpen ? <PrivacySheet onClose={() => setPrivacyOpen(false)} /> : null}

      {deleteOpen ? (
        <ConfirmSheet
          title="Excluir minha conta?"
          description="Sua conta, seus rachas e todo o histórico serão apagados para sempre. Não dá pra desfazer."
          confirmLabel="Excluir conta"
          busy={deletingAccount}
          error={deleteAccountError}
          onConfirm={() => void handleDeleteAccount()}
          onCancel={() => setDeleteOpen(false)}
        />
      ) : null}
    </main>
  )
}
