import { useState, type FormEvent } from 'react'
import { PrivacySheet } from '../components/PrivacySheet'
import { loginAccount, registerAccount } from '../lib/api'
import { saveSession } from '../lib/session'

type Props = {
  onLoggedIn: () => void
  onJoinCode: (code: string) => Promise<void>
  onStartLocal: () => void
  hasSavedLocal?: boolean
  busy?: boolean
  error?: string | null
}

type AuthTab = 'login' | 'register' | 'code'

export function LandingScreen({
  onLoggedIn,
  onJoinCode,
  onStartLocal,
  hasSavedLocal = false,
  busy,
  error,
}: Props) {
  const [tab, setTab] = useState<AuthTab>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [authBusy, setAuthBusy] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)

  async function handleAuth(event: FormEvent) {
    event.preventDefault()
    setAuthBusy(true)
    setAuthError(null)
    try {
      const data =
        tab === 'register'
          ? await registerAccount({ name, email, password })
          : await loginAccount({ email, password })
      saveSession(data.token, data.user)
      onLoggedIn()
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Falha na autenticação')
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleCode(event: FormEvent) {
    event.preventDefault()
    setAuthError(null)
    try {
      await onJoinCode(code.trim().toUpperCase())
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Código inválido')
    }
  }

  return (
    <main className="screen landing-screen">
      <header className="landing-head">
        <p className="brand landing-brand">Meu Racha</p>
        <p className="lede">
          Cronômetro, times e fila ao vivo — a galera acompanha no celular.
        </p>
      </header>

      <section className="panel landing-card landing-quick" aria-label="Começar rápido">
        <button
          type="button"
          className="btn btn-cta btn-lg"
          disabled={busy || authBusy}
          onClick={onStartLocal}
        >
          {hasSavedLocal ? 'Continuar racha no celular' : 'Começar racha agora (sem conta)'}
        </button>
        <p className="hint landing-quick-hint">
          Sorteie os times e solte o cronômetro na hora. Crie conta só se quiser compartilhar o link ao vivo.
        </p>
      </section>

      <section className="panel landing-card" aria-label="Entrar">
        <div className="auth-tabs three">
          <button
            type="button"
            className={`btn btn-ghost ${tab === 'login' ? 'is-active' : ''}`}
            onClick={() => {
              setTab('login')
              setAuthError(null)
            }}
          >
            Entrar
          </button>
          <button
            type="button"
            className={`btn btn-ghost ${tab === 'register' ? 'is-active' : ''}`}
            onClick={() => {
              setTab('register')
              setAuthError(null)
            }}
          >
            Criar conta
          </button>
          <button
            type="button"
            className={`btn btn-ghost ${tab === 'code' ? 'is-active' : ''}`}
            onClick={() => {
              setTab('code')
              setAuthError(null)
            }}
          >
            Código
          </button>
        </div>

        {tab === 'code' ? (
          <form className="auth-form" onSubmit={(e) => void handleCode(e)}>
            <p className="hint">Só visualiza o racha — sem editar.</p>
            <label>
              Código do racha
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="Ex: K7M2QX"
                maxLength={8}
                required
              />
            </label>
            {(authError || error) && <p className="form-error">{authError || error}</p>}
            <button
              type="submit"
              className="btn btn-primary btn-lg"
              disabled={busy || authBusy || code.trim().length < 4}
            >
              Ver racha
            </button>
          </form>
        ) : (
          <form className="auth-form" onSubmit={(e) => void handleAuth(e)}>
            {tab === 'register' ? (
              <>
                <p className="hint">
                  Novas contas passam por aprovação antes de criar um racha.
                </p>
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
              </>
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
                autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
              />
            </label>
            {authError ? <p className="form-error">{authError}</p> : null}
            <button type="submit" className="btn btn-primary btn-lg" disabled={authBusy}>
              {authBusy ? 'Aguarde…' : tab === 'register' ? 'Criar conta' : 'Entrar'}
            </button>
          </form>
        )}
      </section>

      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => setPrivacyOpen(true)}
      >
        Política de Privacidade
      </button>

      {privacyOpen ? <PrivacySheet onClose={() => setPrivacyOpen(false)} /> : null}
    </main>
  )
}
