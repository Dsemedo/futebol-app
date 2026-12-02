import { useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { deleteMyAccount } from '../lib/api'

type Props = {
  onClose: () => void
  onDeleted: () => void
}

export function DeleteAccountSheet({ onClose, onDeleted }: Props) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await deleteMyAccount(password)
      onDeleted()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não deu pra excluir a conta')
    } finally {
      setBusy(false)
    }
  }

  return createPortal(
    <div
      className="sheet-backdrop"
      onClick={() => {
        if (!busy) onClose()
      }}
    >
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-account-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="sheet-title" id="delete-account-title">
          Excluir minha conta
        </h3>
        <p className="sheet-sub">
          Isso apaga sua conta e os rachas dos quais você é dono. Não dá pra
          desfazer. Confirme com a senha.
        </p>
        <form className="auth-form" onSubmit={(e) => void handleSubmit(e)}>
          <label>
            Senha
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              minLength={6}
              disabled={busy}
            />
          </label>
          {error ? <p className="form-error">{error}</p> : null}
          <div className="sheet-actions">
            <button
              type="button"
              className="btn btn-ghost sheet-cancel"
              onClick={onClose}
              disabled={busy}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn btn-ghost danger"
              disabled={busy || password.length < 6}
            >
              {busy ? 'Excluindo…' : 'Excluir conta'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  )
}
