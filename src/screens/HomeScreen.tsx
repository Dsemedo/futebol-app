import { useState, type FormEvent } from 'react'
import type { SessionUser } from '../lib/session'
import type { RachaSummary } from '../lib/api'

type Props = {
  user: SessionUser
  rachas: RachaSummary[]
  busy?: boolean
  error?: string | null
  onLogout: () => void
  onOpen: (code: string) => Promise<void>
  onCreate: (title: string) => Promise<void>
}

export function HomeScreen({
  user,
  rachas,
  busy,
  error,
  onLogout,
  onOpen,
  onCreate,
}: Props) {
  const [title, setTitle] = useState('Racha de hoje')
  const [localError, setLocalError] = useState<string | null>(null)

  async function handleCreate(event: FormEvent) {
    event.preventDefault()
    setLocalError(null)
    try {
      await onCreate(title.trim() || 'Racha')
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Não deu pra criar')
    }
  }

  return (
    <main className="screen home-screen">
      <header className="hero home-hero">
        <p className="brand">Pelada</p>
        <h1>Olá, {user.name}.</h1>
        <p className="lede">Seus rachas pra organizar times, tempo e fila.</p>
        <div className="secondary-actions">
          <button type="button" className="btn btn-ghost" onClick={onLogout}>
            Sair
          </button>
        </div>
      </header>

      <section className="panel">
        <div className="panel-head">
          <h2>Novo racha</h2>
          <p>Cria e depois compartilha o código com a galera (eles só visualizam).</p>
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
          <button type="submit" className="btn btn-accent btn-lg" disabled={busy}>
            {busy ? 'Criando…' : 'Criar racha'}
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Meus rachas</h2>
          <p>Toque pra abrir e organizar.</p>
        </div>
        {rachas.length === 0 ? (
          <p className="empty">Você ainda não criou nenhum racha.</p>
        ) : (
          <ul className="racha-list">
            {rachas.map((racha) => (
              <li key={racha.id}>
                <button
                  type="button"
                  className="racha-list-item"
                  disabled={busy}
                  onClick={() => void onOpen(racha.code)}
                >
                  <span className="racha-list-title">{racha.title}</span>
                  <span className="racha-list-meta">
                    Código {racha.code}
                    {racha.updatedAt
                      ? ` · ${new Date(racha.updatedAt).toLocaleString('pt-BR', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}`
                      : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
