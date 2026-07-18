import { useEffect, useState, type FormEvent } from 'react'
import {
  clearSession,
  getUser,
  saveSession,
  type SessionUser,
} from '../lib/session'
import { fetchMe, loginAccount, registerAccount } from '../lib/api'
import type { useRachaSync } from '../hooks/useRachaSync'

type SyncApi = ReturnType<typeof useRachaSync>

type Props = {
  sync: SyncApi
  onAuthChange?: (loggedIn: boolean) => void
}

export function AccountShare({ sync, onAuthChange }: Props) {
  const [user, setUser] = useState<SessionUser | null>(() => getUser())
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [title, setTitle] = useState('Racha de hoje')
  const [joinCode, setJoinCode] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [authBusy, setAuthBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!getUser()) return
    void fetchMe()
      .then((data) => setUser(data.user))
      .catch(() => {
        clearSession()
        setUser(null)
      })
  }, [])

  async function handleAuth(event: FormEvent) {
    event.preventDefault()
    setAuthBusy(true)
    setAuthError(null)
    try {
      const data =
        mode === 'register'
          ? await registerAccount({ name, email, password })
          : await loginAccount({ email, password })
      saveSession(data.token, data.user)
      setUser(data.user)
      onAuthChange?.(true)
      setPassword('')
      await sync.refreshMine()
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Falha na autenticação')
    } finally {
      setAuthBusy(false)
    }
  }

  function logout() {
    clearSession()
    setUser(null)
    onAuthChange?.(false)
  }

  async function copyShare() {
    if (!sync.shareUrl) return
    try {
      await navigator.clipboard.writeText(sync.shareUrl)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('Copie o link:', sync.shareUrl)
    }
  }

  return (
    <section className="panel account-panel" aria-labelledby="account-title">
      <div className="panel-head">
        <h2 id="account-title">Conta & compartilhar</h2>
        <p>Crie conta, registre o racha e mande o link pra galera organizar junto.</p>
      </div>

      {!user ? (
        <form className="auth-form" onSubmit={handleAuth}>
          <div className="auth-tabs">
            <button
              type="button"
              className={`btn btn-ghost ${mode === 'login' ? 'is-active' : ''}`}
              onClick={() => setMode('login')}
            >
              Entrar
            </button>
            <button
              type="button"
              className={`btn btn-ghost ${mode === 'register' ? 'is-active' : ''}`}
              onClick={() => setMode('register')}
            >
              Criar conta
            </button>
          </div>

          {mode === 'register' ? (
            <label>
              Nome
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={40}
                autoComplete="name"
              />
            </label>
          ) : null}

          <label>
            E-mail
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </label>

          <label>
            Senha
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            />
          </label>

          {authError ? <p className="form-error">{authError}</p> : null}

          <button type="submit" className="btn btn-primary" disabled={authBusy}>
            {authBusy ? 'Aguarde…' : mode === 'register' ? 'Criar conta' : 'Entrar'}
          </button>
        </form>
      ) : (
        <div className="account-user">
          <p>
            Logado como <strong>{user.name}</strong>
          </p>
          <button type="button" className="btn btn-ghost" onClick={logout}>
            Sair
          </button>
        </div>
      )}

      <div className="share-block">
        <h3>Racha compartilhado</h3>
        {sync.code ? (
          <>
            <p className="share-code">
              Código: <strong>{sync.code}</strong>
              {sync.peers > 0 ? ` · ${sync.peers} online` : null}
            </p>
            <p className="hint">
              Status: {sync.status === 'live' ? 'ao vivo' : sync.status}
              {sync.title ? ` · ${sync.title}` : ''}
            </p>
            <div className="secondary-actions">
              <button type="button" className="btn btn-accent" onClick={() => void copyShare()}>
                {copied ? 'Link copiado!' : 'Copiar link'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={sync.leaveRacha}>
                Sair do racha
              </button>
            </div>
            {sync.shareUrl ? <p className="share-url">{sync.shareUrl}</p> : null}
          </>
        ) : (
          <>
            <p className="hint">
              Com o link, qualquer um organiza times, tempo e resultados juntos em tempo real.
            </p>
            {user ? (
              <div className="create-racha">
                <label>
                  Nome do racha
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={60}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={sync.busy}
                  onClick={() => void sync.createShared(title)}
                >
                  Criar racha e compartilhar
                </button>
              </div>
            ) : (
              <p className="hint">Entre na conta pra criar um racha compartilhado.</p>
            )}

            <div className="join-racha">
              <label>
                Já tem código?
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Ex: K7M2QX"
                  maxLength={8}
                />
              </label>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={sync.busy || joinCode.trim().length < 4}
                onClick={() => void sync.joinShared(joinCode.trim())}
              >
                Entrar no racha
              </button>
            </div>
          </>
        )}

        {sync.error ? <p className="form-error">{sync.error}</p> : null}

        {user && sync.myRachas.length > 0 ? (
          <div className="my-rachas">
            <h4>Meus rachas</h4>
            <ul>
              {sync.myRachas.map((racha) => (
                <li key={racha.id}>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => sync.openRacha(racha.code, racha.title, racha.rev)}
                  >
                    {racha.title} · {racha.code}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  )
}
