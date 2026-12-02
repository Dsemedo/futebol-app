import { useEffect, useState, type FormEvent } from 'react'
import { PrivacySheet } from '../components/PrivacySheet'
import { loginAccount, registerAccount } from '../lib/api'
import { saveSession } from '../lib/session'

type Props = {
  initialTab?: 'login' | 'register'
  onLoggedIn: () => void
  onJoinCode: (code: string) => Promise<void>
  onStartLocal: () => void
  hasSavedLocal?: boolean
  busy?: boolean
  error?: string | null
}

type AuthTab = 'login' | 'register' | 'code'

export function LandingScreen({
  initialTab = 'login',
  onLoggedIn,
  onJoinCode,
  onStartLocal,
  hasSavedLocal = false,
  busy,
  error,
}: Props) {
  const [tab, setTab] = useState<AuthTab>(initialTab)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [authBusy, setAuthBusy] = useState(false)
  const [privacyOpen, setPrivacyOpen] = useState(false)

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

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
      <div className="landing-grid">
        <div className="landing-intro">
          <header className="landing-head">
            <span className="landing-eyebrow">Organização de pelada sem atrito</span>
            <p className="brand landing-brand">Meu Racha</p>
            <p className="lede">
              Cronômetro, Time A × Time B, fila automática e ranking mensal — a galera acompanha ao
              vivo no celular.
            </p>
          </header>

          <section className="panel landing-card landing-quick" aria-label="Começar rápido">
            <div className="landing-quick-badge">Acesso imediato · sem cadastro</div>
            <button
              type="button"
              className="btn btn-cta btn-lg"
              disabled={busy || authBusy}
              onClick={onStartLocal}
            >
              {hasSavedLocal ? 'Continuar racha no celular' : 'Começar racha agora (sem conta)'}
            </button>
            <p className="hint landing-quick-hint">
              Monte a lista, sorteie os times e solte o cronômetro na hora. Crie conta quando quiser
              compartilhar o link ao vivo com a galera.
            </p>
          </section>
        </div>

        <section className="panel landing-card landing-auth-card" aria-label="Conta e acesso ao vivo">
          <div className="panel-head compact">
            <h2>Sincronizar e compartilhar</h2>
            <p>Com conta você gera link ao vivo pra galera e salva seus rachas na nuvem.</p>
          </div>

          <div className="auth-tabs three" role="tablist" aria-label="Opções de acesso">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              className={`auth-tab ${tab === 'login' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('login')
                setAuthError(null)
              }}
            >
              Entrar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              className={`auth-tab ${tab === 'register' ? 'is-active' : ''}`}
              onClick={() => {
                setTab('register')
                setAuthError(null)
              }}
            >
              Criar conta
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'code'}
              className={`auth-tab ${tab === 'code' ? 'is-active' : ''}`}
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
              <p className="hint">Recebeu o código do organizador? Acompanhe placar e fila ao vivo.</p>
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
                    placeholder="Ex: Carlos Silva"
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
                  placeholder="voce@email.com"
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
                  placeholder={tab === 'register' ? 'Mínimo de 6 caracteres' : 'Sua senha'}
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
      </div>

      <footer className="landing-foot">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setPrivacyOpen(true)}
        >
          Política de Privacidade
        </button>
      </footer>

      {privacyOpen ? <PrivacySheet onClose={() => setPrivacyOpen(false)} /> : null}
    </main>
  )
}
