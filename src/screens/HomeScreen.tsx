import { useState, type FormEvent } from 'react'
import type { SessionUser } from '../lib/session'
import type { RachaSummary } from '../lib/api'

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

  const ownedCount = rachas.filter((r) => r.role !== 'editor').length
  const showCreate = !rachasLoading && ownedCount === 0

  return (
    <main className="screen home-screen">
      <header className="hero home-hero">
        <p className="brand">Meu Racha</p>
        <h1>Olá, {user.name}.</h1>
        <p className="lede">Abra um racha e comande times, cronômetro e fila ao vivo.</p>
        <div className="secondary-actions">
          <button type="button" className="btn btn-ghost" onClick={onLogout}>
            Sair
          </button>
        </div>
      </header>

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
                    <span className="racha-list-meta">
                      {isOpening
                        ? 'Abrindo…'
                        : `${roleLabel} · Código ${racha.code}${
                            racha.updatedAt
                              ? ` · ${new Date(racha.updatedAt).toLocaleString('pt-BR', {
                                  day: '2-digit',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}`
                              : ''
                          }`}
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
    </main>
  )
}
