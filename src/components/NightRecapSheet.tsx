import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { HistoryEntry, ScorerTally } from '../types'
import { validScore } from '../lib/goals'

type Props = {
  title: string
  history: HistoryEntry[]
  scorers: ScorerTally[]
  playersCount: number
  onClose: () => void
}

type RecapData = {
  dateLabel: string
  matchesCount: number
  totalGoals: number
  kingTeam: { name: string; wins: number; players: string[] } | null
  topScorer: { name: string; goals: number; assists: number } | null
  topAssister: { name: string; assists: number; goals: number } | null
  topMvp: { name: string; total: number; goals: number; assists: number } | null
}

function computeRecap(history: HistoryEntry[], scorers: ScorerTally[]): RecapData {
  const dateLabel = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })

  let totalGoals = 0
  const winsByTeam = new Map<string, { wins: number; players: string[] }>()

  for (const entry of history) {
    const sc = validScore(entry.score)
    if (sc) totalGoals += sc[0] + sc[1]
    if (!entry.isDraw && entry.winnerName) {
      const prev = winsByTeam.get(entry.winnerName)
      const roster = entry.winnerTeam?.players ?? prev?.players ?? []
      winsByTeam.set(entry.winnerName, {
        wins: (prev?.wins ?? 0) + 1,
        players: roster,
      })
    }
  }

  // Fallback if goals were recorded in tally but some match lacked score tuple
  const tallyGoals = scorers.reduce((sum, s) => sum + s.goals, 0)
  if (tallyGoals > totalGoals) totalGoals = tallyGoals

  let kingTeam: RecapData['kingTeam'] = null
  for (const [name, data] of winsByTeam.entries()) {
    if (!kingTeam || data.wins > kingTeam.wins) {
      kingTeam = { name, wins: data.wins, players: data.players }
    }
  }

  const byGoals = [...scorers]
    .filter((s) => s.goals > 0)
    .sort((a, b) => b.goals - a.goals || (b.assists ?? 0) - (a.assists ?? 0))

  const byAssists = [...scorers]
    .filter((s) => (s.assists ?? 0) > 0)
    .sort((a, b) => (b.assists ?? 0) - (a.assists ?? 0) || b.goals - a.goals)

  const byMvp = [...scorers]
    .filter((s) => s.goals + (s.assists ?? 0) > 0)
    .sort(
      (a, b) =>
        b.goals + (b.assists ?? 0) - (a.goals + (a.assists ?? 0)) || b.goals - a.goals,
    )

  return {
    dateLabel,
    matchesCount: history.length,
    totalGoals,
    kingTeam,
    topScorer: byGoals[0]
      ? { name: byGoals[0].name, goals: byGoals[0].goals, assists: byGoals[0].assists ?? 0 }
      : null,
    topAssister: byAssists[0]
      ? { name: byAssists[0].name, assists: byAssists[0].assists ?? 0, goals: byAssists[0].goals }
      : null,
    topMvp: byMvp[0]
      ? {
          name: byMvp[0].name,
          total: byMvp[0].goals + (byMvp[0].assists ?? 0),
          goals: byMvp[0].goals,
          assists: byMvp[0].assists ?? 0,
        }
      : null,
  }
}

function buildWhatsappText(title: string, recap: RecapData, scorers: ScorerTally[]): string {
  const lines: string[] = [
    `⚽ *RESENHA DA NOITE — ${title.toUpperCase()}*`,
    `📅 ${recap.dateLabel}`,
    '',
    `🏟️ *${recap.matchesCount}* partida${recap.matchesCount === 1 ? '' : 's'} · *${recap.totalGoals}* gol${recap.totalGoals === 1 ? '' : 's'}`,
  ]

  if (recap.kingTeam) {
    const elenco =
      recap.kingTeam.players.length > 0 ? ` (${recap.kingTeam.players.join(', ')})` : ''
    lines.push(
      `👑 *Rei da Quadra:* ${recap.kingTeam.name} — ${recap.kingTeam.wins} vitória${recap.kingTeam.wins === 1 ? '' : 's'}${elenco}`,
    )
  }

  if (recap.topScorer) {
    lines.push(
      `🥅 *Artilheiro:* ${recap.topScorer.name} (${recap.topScorer.goals} gol${recap.topScorer.goals === 1 ? '' : 's'})`,
    )
  }

  if (recap.topAssister) {
    lines.push(
      `🎯 *Garçom:* ${recap.topAssister.name} (${recap.topAssister.assists} assist.)`,
    )
  }

  const top5 = [...scorers]
    .filter((s) => s.goals + (s.assists ?? 0) > 0)
    .sort(
      (a, b) =>
        b.goals + (b.assists ?? 0) - (a.goals + (a.assists ?? 0)) || b.goals - a.goals,
    )
    .slice(0, 5)

  if (top5.length > 1) {
    lines.push('', '🔥 *Destaques (Gols + Assist.):*')
    top5.forEach((s, idx) => {
      const a = s.assists ?? 0
      const detail = a > 0 ? `${s.goals}G · ${a}A` : `${s.goals} gol${s.goals === 1 ? '' : 's'}`
      lines.push(`${idx + 1}º ${s.name} — ${detail}`)
    })
  }

  lines.push('', '_Organizado no app Meu Racha_')
  return lines.join('\n')
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let out = text
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1)
  }
  return `${out}…`
}

async function renderStoryCardBlob(
  title: string,
  recap: RecapData,
  playersCount: number,
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready
    } catch {
      // ignore font wait errors
    }
  }

  const W = 1080
  const H = 1350
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // Turf dark gradient background
  const bg = ctx.createLinearGradient(0, 0, W * 0.4, H)
  bg.addColorStop(0, '#06281e')
  bg.addColorStop(0.5, '#0b3d2e')
  bg.addColorStop(1, '#072219')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)

  // Golden floodlight glow top
  const glow = ctx.createRadialGradient(W / 2, 80, 20, W / 2, 80, 620)
  glow.addColorStop(0, 'rgba(240, 199, 94, 0.24)')
  glow.addColorStop(1, 'rgba(240, 199, 94, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)

  // Subtle turf stripes
  ctx.fillStyle = 'rgba(126, 207, 154, 0.035)'
  for (let y = 0; y < H; y += 96) {
    ctx.fillRect(0, y, W, 48)
  }

  // Outer pitch frame
  ctx.strokeStyle = 'rgba(240, 199, 94, 0.28)'
  ctx.lineWidth = 3
  roundRect(ctx, 56, 56, W - 112, H - 112, 36)
  ctx.stroke()

  // Header brand + date
  ctx.fillStyle = '#f0c75e'
  ctx.font = '700 34px Manrope, sans-serif'
  ctx.fillText('RESENHA DA NOITE', 108, 145)

  ctx.fillStyle = '#9fbfb0'
  ctx.font = '600 30px Manrope, sans-serif'
  const dateWidth = ctx.measureText(recap.dateLabel).width
  ctx.fillText(recap.dateLabel, W - 108 - dateWidth, 145)

  // Racha title
  ctx.fillStyle = '#f3faf5'
  ctx.font = '400 96px "Bebas Neue", sans-serif'
  ctx.fillText(truncateText(ctx, title.toUpperCase(), W - 216), 108, 250)

  // Summary stats row (3 pills)
  const stats = [
    { label: 'PARTIDAS', value: String(recap.matchesCount) },
    { label: 'GOLS NA NOITE', value: String(recap.totalGoals) },
    { label: 'JOGADORES', value: String(playersCount) },
  ]
  const pillGap = 24
  const pillW = (W - 216 - pillGap * 2) / 3
  stats.forEach((item, idx) => {
    const x = 108 + idx * (pillW + pillGap)
    const y = 295
    ctx.fillStyle = 'rgba(255, 255, 255, 0.055)'
    roundRect(ctx, x, y, pillW, 165, 24)
    ctx.fill()
    ctx.strokeStyle = 'rgba(126, 207, 154, 0.22)'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = '#f0c75e'
    ctx.font = '400 82px "Bebas Neue", sans-serif'
    ctx.fillText(item.value, x + 32, y + 96)

    ctx.fillStyle = '#9fbfb0'
    ctx.font = '700 22px Manrope, sans-serif'
    ctx.fillText(item.label, x + 32, y + 138)
  })

  let cursorY = 505

  // Card helper
  const drawHighlight = (
    badge: string,
    headline: string,
    subline: string,
    accent: string,
    height = 200,
  ) => {
    ctx.fillStyle = 'rgba(8, 34, 25, 0.82)'
    roundRect(ctx, 108, cursorY, W - 216, height, 28)
    ctx.fill()
    ctx.strokeStyle = accent
    ctx.lineWidth = 2.5
    ctx.stroke()

    ctx.fillStyle = accent
    ctx.font = '800 24px Manrope, sans-serif'
    ctx.fillText(badge, 144, cursorY + 52)

    ctx.fillStyle = '#f3faf5'
    ctx.font = '400 68px "Bebas Neue", sans-serif'
    ctx.fillText(truncateText(ctx, headline, W - 288), 144, cursorY + 126)

    ctx.fillStyle = '#9fbfb0'
    ctx.font = '600 28px Manrope, sans-serif'
    ctx.fillText(truncateText(ctx, subline, W - 288), 144, cursorY + 168)

    cursorY += height + 28
  }

  if (recap.kingTeam) {
    const roster =
      recap.kingTeam.players.length > 0
        ? recap.kingTeam.players.join(' · ')
        : `${recap.kingTeam.wins} vitória${recap.kingTeam.wins === 1 ? '' : 's'} na noite`
    drawHighlight(
      `👑 REI DA QUADRA · ${recap.kingTeam.wins} VITÓRIA${recap.kingTeam.wins === 1 ? '' : 'S'}`,
      recap.kingTeam.name.toUpperCase(),
      roster,
      'rgba(240, 199, 94, 0.55)',
    )
  }

  if (recap.topScorer) {
    drawHighlight(
      '🥅 ARTILHEIRO DA NOITE',
      recap.topScorer.name.toUpperCase(),
      `${recap.topScorer.goals} gol${recap.topScorer.goals === 1 ? '' : 's'}${
        recap.topScorer.assists > 0 ? ` · ${recap.topScorer.assists} assist.` : ''
      }`,
      'rgba(126, 207, 154, 0.5)',
    )
  }

  if (recap.topAssister) {
    drawHighlight(
      '🎯 GARÇOM DA NOITE',
      recap.topAssister.name.toUpperCase(),
      `${recap.topAssister.assists} assistência${recap.topAssister.assists === 1 ? '' : 's'}${
        recap.topAssister.goals > 0 ? ` · ${recap.topAssister.goals} gol${recap.topAssister.goals === 1 ? '' : 's'}` : ''
      }`,
      'rgba(126, 207, 154, 0.35)',
    )
  } else if (recap.topMvp && !recap.topScorer) {
    drawHighlight(
      '⭐ DESTAQUE DA NOITE',
      recap.topMvp.name.toUpperCase(),
      `${recap.topMvp.total} participações em gols`,
      'rgba(126, 207, 154, 0.35)',
    )
  }

  // Footer watermark
  ctx.fillStyle = '#f0c75e'
  ctx.font = '400 44px "Bebas Neue", sans-serif'
  ctx.fillText('MEU RACHA', 108, H - 105)

  ctx.fillStyle = '#9fbfb0'
  ctx.font = '600 26px Manrope, sans-serif'
  const tagline = 'Cronômetro, fila e artilharia ao vivo'
  const tagW = ctx.measureText(tagline).width
  ctx.fillText(tagline, W - 108 - tagW, H - 110)

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png')
  })
}

export function NightRecapSheet({
  title,
  history,
  scorers,
  playersCount,
  onClose,
}: Props) {
  const [sharingImg, setSharingImg] = useState(false)
  const [copiedText, setCopiedText] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

  const recap = useMemo(() => computeRecap(history, scorers), [history, scorers])
  const whatsappText = useMemo(
    () => buildWhatsappText(title, recap, scorers),
    [title, recap, scorers],
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  async function handleShareImage() {
    setSharingImg(true)
    setFeedback(null)
    try {
      const blob = await renderStoryCardBlob(title, recap, playersCount)
      if (!blob) {
        setFeedback('Não foi possível gerar a imagem neste aparelho.')
        return
      }
      const file = new File([blob], 'resenha-meu-racha.png', { type: 'image/png' })
      if (
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `Resenha — ${title}`,
          text: whatsappText,
          files: [file],
        })
        return
      }
      // Fallback on desktop / browsers without file sharing: download the PNG
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = 'resenha-meu-racha.png'
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      setFeedback('Imagem baixada! Pronta pra postar nos Stories ou no grupo.')
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      setFeedback('Não deu pra compartilhar a imagem agora.')
    } finally {
      setSharingImg(false)
    }
  }

  async function handleCopyText() {
    setFeedback(null)
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: whatsappText })
        return
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(whatsappText)
      setCopiedText(true)
      window.setTimeout(() => setCopiedText(false), 2200)
    } catch {
      setFeedback('Copie o texto abaixo manualmente.')
    }
  }

  return createPortal(
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recap-sheet-title"
      onClick={onClose}
    >
      <div className="sheet recap-sheet" onClick={(e) => e.stopPropagation()}>
        <h2 id="recap-sheet-title" className="sheet-title">
          Resenha da noite
        </h2>
        <p className="sheet-sub">
          Gere o card pros Stories ou mande o resumo pronto no grupo do WhatsApp.
        </p>

        <div className="recap-preview" aria-label="Prévia do resumo da noite">
          <div className="recap-preview-head">
            <span className="recap-kicker">RESENHA DA NOITE</span>
            <span className="recap-date">{recap.dateLabel}</span>
          </div>
          <strong className="recap-racha-name">{title}</strong>

          <div className="recap-stats">
            <div>
              <b>{recap.matchesCount}</b>
              <span>partidas</span>
            </div>
            <div>
              <b>{recap.totalGoals}</b>
              <span>gols</span>
            </div>
            <div>
              <b>{playersCount}</b>
              <span>jogadores</span>
            </div>
          </div>

          {recap.kingTeam ? (
            <div className="recap-highlight is-gold">
              <span>👑 Rei da Quadra · {recap.kingTeam.wins} vit.</span>
              <strong>{recap.kingTeam.name}</strong>
              {recap.kingTeam.players.length > 0 ? (
                <small>{recap.kingTeam.players.join(' · ')}</small>
              ) : null}
            </div>
          ) : null}

          {recap.topScorer ? (
            <div className="recap-highlight">
              <span>🥅 Artilheiro da noite</span>
              <strong>
                {recap.topScorer.name} ({recap.topScorer.goals} gol
                {recap.topScorer.goals === 1 ? '' : 's'})
              </strong>
            </div>
          ) : null}

          {recap.topAssister ? (
            <div className="recap-highlight">
              <span>🎯 Garçom da noite</span>
              <strong>
                {recap.topAssister.name} ({recap.topAssister.assists} assist.)
              </strong>
            </div>
          ) : null}
        </div>

        {feedback ? <p className="hint">{feedback}</p> : null}

        <div className="sheet-actions">
          <button
            type="button"
            className="btn btn-accent btn-lg"
            disabled={sharingImg}
            onClick={() => void handleShareImage()}
          >
            {sharingImg ? 'Gerando card…' : 'Compartilhar card (Stories / Imagem)'}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={() => void handleCopyText()}
          >
            {copiedText ? 'Resumo copiado!' : 'Mandar resumo em texto (WhatsApp)'}
          </button>
          <button type="button" className="btn btn-ghost sheet-cancel" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
