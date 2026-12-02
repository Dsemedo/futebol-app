import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { OnboardingStage } from '../lib/onboarding'

export type TourStep = {
  target: string
  title: string
  body: string
  ctaAccount?: boolean
}

type Props = {
  openWelcome: boolean
  activeStage: OnboardingStage | null
  isLocalMode?: boolean
  onStartTour: () => void
  onSkipAll: () => void
  onCompleteStage: (stage: OnboardingStage) => void
  onGoOnline?: () => void
}

type Rect = {
  top: number
  left: number
  width: number
  height: number
}

function getStageSteps(stage: OnboardingStage, isLocalMode: boolean): TourStep[] {
  if (stage === 'prepare') {
    return [
      {
        target: '[data-tour="add-player"]',
        title: 'Adicione quem chegou',
        body: 'Digite nome e sobrenome e toque em Adicionar. O sobrenome evita duplicar nomes no ranking do mês.',
      },
      {
        target: '[data-tour="draw-teams"]',
        title: 'Sorteie Time A e Time B',
        body: 'Assim que a lista atingir o mínimo de jogadores, este botão libera e monta Time A, Time B e a fila.',
      },
    ]
  }
  if (stage === 'ready') {
    return [
      {
        target: '[data-tour="start-match"]',
        title: 'Inicie a partida',
        body: 'Time A e Time B estão escalados! Ajuste os minutos acima se quiser e toque em Iniciar partida para soltar o cronômetro.',
      },
    ]
  }
  return [
    {
      target: '[data-tour="goal-buttons"]',
      title: 'Gol em 1 toque',
      body: 'Toque no time que marcou e o placar sobe na hora. Anotar quem fez o gol e a assistência fica opcional logo abaixo.',
    },
    {
      target: '[data-tour="result-bar"]',
      title: 'Encerre e rode a fila',
      body: isLocalMode
        ? 'No fim, toque em quem ganhou ou Empate que a fila roda sozinha. Crie sua conta grátis quando quiser gerar um link ao vivo pra galera!'
        : 'No fim, toque em quem ganhou ou Empate. Quem vence segue como Time A e o próximo da fila entra como Time B.',
      ctaAccount: isLocalMode,
    },
  ]
}

function findVisibleTarget(selector: string): HTMLElement | null {
  const nodes = document.querySelectorAll<HTMLElement>(selector)
  for (const node of nodes) {
    const rect = node.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) return node
  }
  return null
}

export function OnboardingTour({
  openWelcome,
  activeStage,
  isLocalMode = false,
  onStartTour,
  onSkipAll,
  onCompleteStage,
  onGoOnline,
}: Props) {
  const [stepIndex, setStepIndex] = useState(0)
  const [rect, setRect] = useState<Rect | null>(null)
  const [popoverHeight, setPopoverHeight] = useState(200)
  const popoverRef = useRef<HTMLDivElement>(null)

  const steps = useMemo(
    () => (activeStage ? getStageSteps(activeStage, isLocalMode) : []),
    [activeStage, isLocalMode],
  )

  useEffect(() => {
    setStepIndex(0)
  }, [activeStage])

  const currentStep = steps[stepIndex] ?? null

  const measure = useCallback(() => {
    if (!currentStep) {
      setRect(null)
      return
    }
    if (popoverRef.current) {
      setPopoverHeight(popoverRef.current.offsetHeight)
    }
    const el = findVisibleTarget(currentStep.target)
    if (!el) {
      setRect(null)
      return
    }
    const r = el.getBoundingClientRect()
    const inView = r.top >= 12 && r.bottom <= window.innerHeight - 12
    if (!inView) {
      el.scrollIntoView({ block: 'center', behavior: 'auto' })
    }
    const next = el.getBoundingClientRect()
    setRect({
      top: next.top,
      left: next.left,
      width: next.width,
      height: next.height,
    })
  }, [currentStep])

  useLayoutEffect(() => {
    if (openWelcome || !currentStep) {
      setRect(null)
      return undefined
    }
    const raf = window.requestAnimationFrame(measure)
    const timer = window.setTimeout(measure, 120)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.cancelAnimationFrame(raf)
      window.clearTimeout(timer)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [openWelcome, currentStep, measure])

  useLayoutEffect(() => {
    if (popoverRef.current) {
      const h = popoverRef.current.offsetHeight
      if (h > 0 && h !== popoverHeight) setPopoverHeight(h)
    }
  }, [currentStep, popoverHeight])

  useEffect(() => {
    if (!openWelcome && !activeStage) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (openWelcome) onSkipAll()
        else if (activeStage) onCompleteStage(activeStage)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [openWelcome, activeStage, onSkipAll, onCompleteStage])

  if (openWelcome) {
    return createPortal(
      <div
        className="sheet-backdrop onboarding-welcome-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-welcome-title"
      >
        <div className="sheet onboarding-welcome-sheet" onClick={(e) => e.stopPropagation()}>
          <span className="onboarding-kicker">Guia rápido · 1ª vez</span>
          <h2 id="onboarding-welcome-title" className="onboarding-welcome-title">
            Organize o racha sem travar o jogo
          </h2>
          <p className="sheet-sub">
            Em 3 passos você controla lista, sorteio, cronômetro e ranking:
          </p>

          <ol className="onboarding-steps-preview">
            <li>
              <span className="onboarding-step-num">1</span>
              <div>
                <strong>Monte a lista do dia</strong>
                <span>Cadastre nome e sobrenome de quem chegou.</span>
              </div>
            </li>
            <li>
              <span className="onboarding-step-num">2</span>
              <div>
                <strong>Sorteie Time A e Time B</strong>
                <span>Um toque separa os times em campo e a fila de espera.</span>
              </div>
            </li>
            <li>
              <span className="onboarding-step-num">3</span>
              <div>
                <strong>Inicie a partida e marque gols em 1 toque</strong>
                <span>O placar sobe na hora; autor e passe ficam opcionais.</span>
              </div>
            </li>
          </ol>

          {isLocalMode ? (
            <div className="onboarding-account-callout">
              <strong>Modo sem conta ativo</strong>
              <p>
                Você já pode jogar agora. Crie uma conta grátis quando quiser gerar o link ao vivo
                pra galera acompanhar no celular e salvar o ranking na nuvem.
              </p>
            </div>
          ) : null}

          <div className="sheet-actions">
            <button type="button" className="btn btn-cta btn-lg" onClick={onStartTour}>
              Mostrar onde clicar
            </button>
            <button type="button" className="btn btn-ghost sheet-cancel" onClick={onSkipAll}>
              Já sei usar, pular
            </button>
          </div>
        </div>
      </div>,
      document.body,
    )
  }

  if (!activeStage || !currentStep) return null

  const pad = 8
  const vw = typeof window !== 'undefined' ? window.innerWidth : 390
  const vh = typeof window !== 'undefined' ? window.innerHeight : 844
  const cardWidth = Math.min(358, vw - 24)

  const holeStyle = rect
    ? {
        top: `${Math.max(6, rect.top - pad)}px`,
        left: `${Math.max(6, rect.left - pad)}px`,
        width: `${Math.min(vw - 12, rect.width + pad * 2)}px`,
        height: `${rect.height + pad * 2}px`,
      }
    : undefined

  // Place card below target when there is room, otherwise above target with measured height.
  let cardTop = Math.max(24, vh / 2 - popoverHeight / 2)
  let cardLeft = Math.max(12, (vw - cardWidth) / 2)
  if (rect) {
    const spaceBelow = vh - (rect.top + rect.height + pad)
    if (spaceBelow >= popoverHeight + 20) {
      cardTop = rect.top + rect.height + pad + 12
    } else {
      cardTop = Math.max(12, rect.top - pad - popoverHeight - 12)
    }
    const centeredLeft = rect.left + rect.width / 2 - cardWidth / 2
    cardLeft = Math.max(12, Math.min(centeredLeft, vw - cardWidth - 12))
  }

  const isLast = stepIndex >= steps.length - 1

  return createPortal(
    <div className="tour-layer" role="dialog" aria-modal="true" aria-label={currentStep.title}>
      <div
        className="tour-click-catcher"
        onClick={() => onCompleteStage(activeStage)}
        aria-hidden="true"
      />
      {holeStyle ? <div className="tour-spotlight" style={holeStyle} aria-hidden="true" /> : null}
      <div
        ref={popoverRef}
        className="tour-popover"
        style={{ top: `${cardTop}px`, left: `${cardLeft}px`, width: `${cardWidth}px` }}
      >
        <div className="tour-popover-head">
          <span className="tour-step-pill">
            {steps.length > 1 ? `Dica ${stepIndex + 1} de ${steps.length}` : 'Dica rápida'}
          </span>
          <button type="button" className="tour-skip-btn" onClick={onSkipAll}>
            Não mostrar mais
          </button>
        </div>
        <h3 className="tour-popover-title">{currentStep.title}</h3>
        <p className="tour-popover-body">{currentStep.body}</p>

        {currentStep.ctaAccount && onGoOnline ? (
          <button
            type="button"
            className="tour-account-link"
            onClick={() => {
              onCompleteStage(activeStage)
              onGoOnline()
            }}
          >
            Criar conta grátis pra gerar link ao vivo →
          </button>
        ) : null}

        <div className="tour-popover-actions">
          {stepIndex > 0 ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            >
              Voltar
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="btn btn-primary btn-sm tour-next-btn"
            onClick={() => {
              if (!isLast) {
                setStepIndex((i) => i + 1)
              } else {
                onCompleteStage(activeStage)
              }
            }}
          >
            {isLast ? 'Entendi' : 'Próximo →'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
