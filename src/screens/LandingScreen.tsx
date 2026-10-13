import { useRef, useState, type FormEvent } from 'react'
import { loginAccount, registerAccount } from '../lib/api'
import { saveSession } from '../lib/session'

type Props = {
  onLoggedIn: () => void
  onJoinCode: (code: string) => Promise<void>
  busy?: boolean
  error?: string | null
}

type AuthTab = 'login' | 'register' | 'code'

export function LandingScreen({ onLoggedIn, onJoinCode, busy, error }: Props) {
  const [tab, setTab] = useState<AuthTab>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [authBusy, setAuthBusy] = useState(false)
  const authRef = useRef<HTMLElement>(null)

  function openAuth(next: AuthTab) {
    setTab(next)
    setAuthError(null)
    window.requestAnimationFrame(() => {
      authRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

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
      <header className="landing-hero-stage">
        <div className="landing-pitch" aria-hidden="true">
          <div className="landing-pitch-field" />
          <div className="landing-pitch-line landing-pitch-mid" />
          <div className="landing-pitch-circle" />
          <div className="landing-pitch-glow" />
        </div>

        <div className="landing-hero-copy">
          <p className="brand landing-brand">Meu Racha</p>
          <h1>O painel ao vivo do seu racha.</h1>
          <p className="lede">
            Cronômetro, times e fila na mesma tela — a galera acompanha em tempo real.
          </p>
          <div className="landing-cta-group">
            <button
              type="button"
              className="btn btn-accent btn-lg"
              onClick={() => openAuth('register')}
            >
              Começar grátis
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-lg"
              onClick={() => openAuth('code')}
            >
              Tenho um código
            </button>
          </div>
        </div>
      </header>

      <section className="landing-auth" ref={authRef} id="entrar" aria-label="Entrar">
        <div className="panel landing-card">
          <div className="panel-head compact">
            <h2>Entrar no racha</h2>
            <p>Organize com conta ou só acompanhe com o código.</p>
          </div>

          <div className="auth-tabs three">
            <button
              type="button"
              className={`btn btn-ghost ${tab === 'login' ? 'is-active' : ''}`}
              onClick={() => setTab('login')}
            >
              Entrar
            </button>
            <button
              type="button"
              className={`btn btn-ghost ${tab === 'register' ? 'is-active' : ''}`}
              onClick={() => setTab('register')}
            >
              Criar conta
            </button>
            <button
              type="button"
              className={`btn btn-ghost ${tab === 'code' ? 'is-active' : ''}`}
              onClick={() => setTab('code')}
            >
              Código
            </button>
          </div>

          {tab === 'code' ? (
            <form className="auth-form" onSubmit={(e) => void handleCode(e)}>
              <p className="hint">Com o código você só visualiza o racha — sem editar.</p>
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
                  autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
                />
              </label>
              {authError ? <p className="form-error">{authError}</p> : null}
              <button type="submit" className="btn btn-primary btn-lg" disabled={authBusy}>
                {authBusy ? 'Aguarde…' : tab === 'register' ? 'Criar conta' : 'Entrar'}
              </button>
            </form>
          )}
        </div>
      </section>
    </main>
  )
}
