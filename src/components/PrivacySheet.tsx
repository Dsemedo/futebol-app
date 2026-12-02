import { useEffect } from 'react'
import { createPortal } from 'react-dom'

type Props = {
  onClose: () => void
}

export function PrivacySheet({ onClose }: Props) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  return createPortal(
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-sheet-title"
      onClick={onClose}
    >
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h2 id="privacy-sheet-title" className="sheet-title">
          Política de Privacidade
        </h2>
        <p className="sheet-sub">
          O <strong>Meu Racha</strong> coleta apenas o necessário para você organizar suas
          partidas: seu nome, e-mail, senha criptografada e os dados dos rachas que você cria
          (nomes dos jogadores, times, placares e histórico).
        </p>
        <p className="sheet-sub">
          Seus dados não são vendidos nem compartilhados com terceiros para publicidade. Quem
          recebe o link ou código de um racha visualiza apenas o painel ao vivo daquela
          pelada.
        </p>
        <p className="sheet-sub">
          Você pode excluir sua conta e todos os seus rachas a qualquer momento no menu da sua
          conta (botão <strong>Excluir minha conta</strong>).
        </p>
        <div className="sheet-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={onClose}>
            Entendi
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
