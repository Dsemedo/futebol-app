import { useEffect } from 'react'
import { createPortal } from 'react-dom'

type Props = {
  title: string
  description: string
  confirmLabel: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  error?: string | null
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmSheet({
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancelar',
  danger = true,
  busy = false,
  error,
  onConfirm,
  onCancel,
}: Props) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [busy, onCancel])

  return createPortal(
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-sheet-title"
      onClick={() => {
        if (!busy) onCancel()
      }}
    >
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2 id="confirm-sheet-title" className="sheet-title">
          {title}
        </h2>
        <p className="sheet-sub">{description}</p>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="sheet-actions">
          <button
            type="button"
            className={`btn btn-lg ${danger ? 'btn-ghost danger' : 'btn-primary'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Aguarde…' : confirmLabel}
          </button>
          <button
            type="button"
            className="btn btn-ghost sheet-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
