"use client"

import { useEffect, useRef, useState, useCallback, useMemo } from "react"
import { useSearchParams } from "next/navigation"
import type { SSEPayload } from "@/lib/sse-emitter"
import type { ContactData, MessageData } from "@/app/admin/dashboard/types"
import { ehDespedida } from "@/lib/despedida"
import Avatar from "@/app/admin/components/Avatar"
import { normalizarLetras, normalizarTermo, TextoRealcado } from "@/app/admin/components/buscaTexto"
import { notifyDesktop } from "@/lib/notify"
import { handleSessionExpired } from "@/lib/sessionGuard"
import { LembreteModal, PainelRetornos, venceAteHoje, adiarParaAmanha, type Lembrete } from "./Lembretes"
import Mascote from "@/components/ui/Mascote"
import EnviarModelo from "./EnviarModelo"
import { EVENTO_CONCLUIDO, pedirConclusaoRetorno } from "../../components/ConcluirRetorno"

type Agent = { id: string; name: string }

// Resultado da busca no histórico completo (GET /api/chats/search).
// É só o cabeçalho da conversa — ao clicar, a tela abre o contato pela
// URL ?contact=<id>, que já carrega TODAS as mensagens dele.
type OldChatResult = {
  id: string
  name: string
  empresa: string | null
  whatsappId: string
  lastAt: string
  lastBody: string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
}

function formatDateLabel(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return "Hoje"
  if (d.toDateString() === yesterday.toDateString()) return "Ontem"
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })
}

function groupByDate(messages: MessageData[]) {
  const map = new Map<string, MessageData[]>()
  for (const m of messages) {
    const key = new Date(m.createdAt).toDateString()
    const arr = map.get(key) ?? []
    arr.push(m)
    map.set(key, arr)
  }
  return [...map.entries()].map(([key, msgs]) => ({
    dateLabel: formatDateLabel(new Date(key).toISOString()),
    messages: msgs,
  }))
}

function StatusBadge({ status }: Readonly<{ status: ContactData["chatStatus"] }>) {
  const cfg: Record<string, { label: string; cls: string }> = {
    IDLE:          { label: "Inativo",         cls: "bg-zinc-100 text-zinc-400" },
    IN_URA:        { label: "URA",             cls: "bg-blue-50 text-blue-600" },
    WAITING_AGENT: { label: "Aguardando",      cls: "bg-amber-50 text-amber-600" },
    IN_SERVICE:    { label: "Em atendimento",  cls: "bg-emerald-50 text-emerald-700" },
    AWAITING_RATING: { label: "Aguardando nota", cls: "bg-purple-50 text-purple-700" },
  }
  const { label, cls } = cfg[status] ?? cfg.IDLE
  return <span className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${cls}`}>{label}</span>
}

// Nome amigável do arquivo a partir da URL (/api/media/1756..-Nome_Doc.pdf):
// remove o prefixo de timestamp e devolve ícone por tipo de arquivo.
function fileInfoFromUrl(url: string): { icon: string; name: string } {
  const raw = decodeURIComponent(url.split("/").pop() ?? "")
  const cleaned = raw.replace(/^\d{10,}[-.]?/, "")
  const ext = (raw.split(".").pop() ?? "").toLowerCase()
  const icon = ext === "pdf" ? "📄"
    : ["doc", "docx", "txt"].includes(ext) ? "📝"
    : ["xls", "xlsx", "csv"].includes(ext) ? "📊"
    : ["ppt", "pptx"].includes(ext) ? "📽️"
    : ["zip", "rar", "7z"].includes(ext) ? "🗜️"
    : "📎"
  const fallback = ext ? `Arquivo ${ext.toUpperCase()}` : "Arquivo"
  const name = cleaned && cleaned !== ext && !/^\d+$/.test(cleaned.replace(`.${ext}`, "")) ? cleaned : fallback
  return { icon, name }
}

// Termômetro comercial do cliente — ícone junto do nome.
const TEMP_META: Record<string, { icon: string; label: string }> = {
  HOT:  { icon: "🔥", label: "Quente" },
  WARM: { icon: "🌤️", label: "Morno" },
  COLD: { icon: "❄️", label: "Frio" },
}

// Cores prontas pras etiquetas (o usuário só clica numa bolinha).
const TAG_COLORS = ["#10b981", "#0ea5e9", "#8b5cf6", "#f59e0b", "#ef4444", "#ec4899", "#64748b", "#84cc16"]

function MediaBubble({ mediaUrl, mediaType, body }: Readonly<{ mediaUrl: string; mediaType: string; body: string }>) {
  const [expanded, setExpanded] = useState(false)
  // Figurinha (webp): menor e sem recorte. Com object-cover ela sairia cortada
  // e do tamanho de uma foto, o que não é o que o cliente mandou.
  const isFigurinha = mediaType === "image/webp"
  if (mediaType.startsWith("image/")) {
    return (
      <>
        <div className="space-y-1">
          <button type="button" onClick={() => setExpanded(true)} className="block cursor-zoom-in">
            <img
              src={mediaUrl}
              alt={body || (isFigurinha ? "figurinha" : "imagem")}
              className={isFigurinha ? "max-h-32 max-w-[128px] object-contain" : "max-h-48 max-w-xs rounded-xl object-cover"}
              loading="lazy"
            />
          </button>
          {body && <p className="text-[13px] leading-relaxed">{body}</p>}
        </div>
        {expanded && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4"
            onClick={() => setExpanded(false)}
          >
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Fechar"
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
            <a
              href={mediaUrl}
              download
              onClick={(e) => e.stopPropagation()}
              className="absolute left-4 top-4 flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/20"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0-12L8 8m4-4l4 4" />
              </svg>
              Baixar
            </a>
            <img
              src={mediaUrl}
              alt={body || "imagem"}
              className="max-h-[90vh] max-w-[90vw] rounded-lg object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}
      </>
    )
  }
  if (mediaType.startsWith("video/")) {
    return (
      <div className="space-y-1">
        <video src={mediaUrl} controls className="max-h-40 max-w-xs rounded-xl">
          <track kind="captions" />
        </video>
        {body && <p className="text-[13px] leading-relaxed">{body}</p>}
      </div>
    )
  }
  if (mediaType.startsWith("audio/")) {
    return (
      <div className="flex items-center gap-2 rounded-lg bg-zinc-50 px-2 py-1.5 min-w-[260px]">
        <svg viewBox="0 0 24 24" className="h-5 w-5 flex-shrink-0 text-emerald-600" fill="currentColor">
          <path d="M12 14a3 3 0 003-3V5a3 3 0 00-6 0v6a3 3 0 003 3z" />
          <path d="M19 11a1 1 0 10-2 0 5 5 0 11-10 0 1 1 0 10-2 0 7 7 0 006 6.93V21a1 1 0 102 0v-3.07A7 7 0 0019 11z" />
        </svg>
        <audio src={mediaUrl} controls preload="metadata" className="h-9 flex-1 min-w-[200px]">
          <track kind="captions" />
        </audio>
      </div>
    )
  }
  const info = fileInfoFromUrl(mediaUrl)
  return (
    <div className="space-y-1">
      <a href={mediaUrl} download className="flex max-w-[260px] items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 hover:bg-zinc-100">
        <span className="text-[18px]">{info.icon}</span>
        <span className="min-w-0">
          <span className="block truncate text-[12.5px] font-medium text-zinc-800">{info.name}</span>
          <span className="block text-[10.5px] text-emerald-600">Baixar</span>
        </span>
      </a>
      {body && <p className="text-[13px] leading-relaxed">{body}</p>}
    </div>
  )
}

// ─── Contato compartilhado ("👤 Nome — 5544...") ─────────────────────────────
// Cada linha com telefone vira um cartão com botão pra abrir conversa com
// aquele número (acha ou cria o contato via /api/contacts/open-by-phone).
function SharedContactBody({ body }: Readonly<{ body: string }>) {
  const [opening, setOpening] = useState<string | null>(null)
  const openChat = async (phone: string, name: string) => {
    if (opening) return
    setOpening(phone)
    try {
      const res = await fetch("/api/contacts/open-by-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, name }),
      })
      const data = await res.json().catch(() => ({})) as { id?: string; error?: string }
      if (res.ok && data.id) {
        window.location.href = `/admin/chats?contact=${data.id}`
      } else {
        alert(data.error ?? "Não foi possível abrir a conversa")
        setOpening(null)
      }
    } catch {
      alert("Erro de rede ao abrir a conversa")
      setOpening(null)
    }
  }
  return (
    <div className="space-y-1.5">
      {body.split("\n").map((line, i) => {
        const m = /^👤\s*(.+?)\s*—\s*(\+?[\d\s.()-]{8,})$/.exec(line.trim())
        if (!m) return <p key={`${line}-${i}`} className="text-[13px] leading-relaxed">{line}</p>
        const name = m[1]
        const phone = m[2].replace(/\D/g, "")
        return (
          <div key={`${line}-${i}`} className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2">
            <span className="text-[18px]">👤</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-medium text-zinc-800">{name}</span>
              <span className="block text-[11px] text-zinc-500">{m[2].trim()}</span>
            </span>
            <button
              type="button"
              onClick={() => void openChat(phone, name)}
              disabled={opening !== null}
              className="flex-shrink-0 rounded-full bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
            >
              {opening === phone ? "Abrindo…" : "💬 Conversar"}
            </button>
          </div>
        )
      })}
    </div>
  )
}

// ─── Álbum de imagens (igual WhatsApp) ───────────────────────────────────────
// Várias imagens seguidas, do mesmo lado, sem legenda e sem reação, com até
// 3 min entre elas, viram UMA grade só com botão de baixar tudo.
type ChatRenderItem = { kind: "single"; msg: MessageData } | { kind: "album"; msgs: MessageData[] }

const ALBUM_MAX_GAP_MS = 3 * 60 * 1000

function isChatAlbumCandidate(m: MessageData): boolean {
  if (m.mediaType === "image/webp") return false // figurinha não vira álbum
  return Boolean(m.mediaType?.startsWith("image/") && m.mediaUrl && !m.body && !m.myReaction && !m.theirReaction && !m.quotedBody)
}

function groupChatAlbums(messages: MessageData[]): ChatRenderItem[] {
  const items: ChatRenderItem[] = []
  let run: MessageData[] = []
  const flush = () => {
    if (run.length >= 2) items.push({ kind: "album", msgs: run })
    else run.forEach((m) => items.push({ kind: "single", msg: m }))
    run = []
  }
  for (const m of messages) {
    if (!isChatAlbumCandidate(m)) { flush(); items.push({ kind: "single", msg: m }); continue }
    const prev = run[run.length - 1]
    if (prev && (prev.direction !== m.direction ||
        new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() > ALBUM_MAX_GAP_MS)) {
      flush()
    }
    run.push(m)
  }
  flush()
  return items
}

// Baixa todas as imagens do álbum em sequência (o navegador pede permissão
// de múltiplos downloads na primeira vez — é só aceitar).
async function downloadAlbum(msgs: MessageData[]): Promise<void> {
  for (const m of msgs) {
    if (!m.mediaUrl) continue
    const a = document.createElement("a")
    a.href = m.mediaUrl
    a.download = m.mediaUrl.split("/").pop() ?? "imagem.jpg"
    document.body.appendChild(a)
    a.click()
    a.remove()
    await new Promise((r) => setTimeout(r, 400))
  }
}

function AlbumBubble({ msgs, isOut }: Readonly<{ msgs: MessageData[]; isOut: boolean }>) {
  const [expandedUrl, setExpandedUrl] = useState<string | null>(null)
  const last = msgs[msgs.length - 1]
  return (
    <div className={`flex ${isOut ? "justify-end" : "justify-start"} mb-1`}>
      <div className={`max-w-[68%] rounded-2xl p-1.5 shadow-sm ${isOut ? "rounded-tr-sm bg-[#dcf8c6]" : "rounded-tl-sm border border-zinc-100 bg-white"}`}>
        <div className="grid grid-cols-2 gap-1">
          {msgs.map((im) => (
            <button key={im.id} type="button" onClick={() => setExpandedUrl(im.mediaUrl ?? null)} className="block cursor-zoom-in">
              <img src={im.mediaUrl ?? undefined} alt="imagem" loading="lazy" className="h-28 w-full rounded-lg object-cover sm:h-36" />
            </button>
          ))}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => void downloadAlbum(msgs)}
            className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-black/5"
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0 0l-4-4m4 4l4-4" />
            </svg>
            Baixar todas ({msgs.length})
          </button>
          <span className="flex items-center gap-1 text-[10px] text-zinc-400">
            {new Date(last.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            {isOut && <MessageStatusIcon status={last.status} />}
          </span>
        </div>
        {expandedUrl && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4" onClick={() => setExpandedUrl(null)}>
            <button
              type="button"
              onClick={() => setExpandedUrl(null)}
              aria-label="Fechar"
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
            <a
              href={expandedUrl}
              download
              onClick={(e) => e.stopPropagation()}
              className="absolute left-4 top-4 flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/20"
            >
              Baixar
            </a>
            <img src={expandedUrl} alt="imagem" className="max-h-[90vh] max-w-[90vw] rounded-lg object-contain" onClick={(e) => e.stopPropagation()} />
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Status icon (WhatsApp-style: relógio / ✓ / ✓✓ / ✓✓ azul / ⚠️) ──────────
function MessageStatusIcon({ status }: Readonly<{ status: MessageData["status"] }>) {
  if (status === "PENDING") {
    return (
      <svg viewBox="0 0 16 16" className="h-3 w-3 text-zinc-400" fill="none" stroke="currentColor" strokeWidth={1.5}>
        <circle cx="8" cy="8" r="6.5" />
        <path d="M8 4.5V8l2 1.5" strokeLinecap="round" />
      </svg>
    )
  }
  if (status === "FAILED") {
    return (
      <svg viewBox="0 0 16 16" className="h-3 w-3 text-red-500" fill="none" stroke="currentColor" strokeWidth={2}>
        <circle cx="8" cy="8" r="6.5" />
        <path d="M8 4.5v4M8 11h.01" strokeLinecap="round" />
      </svg>
    )
  }
  // SENT / DELIVERED / READ — ticks acumulam, READ fica azul
  const color = status === "READ" ? "text-sky-500" : "text-zinc-400"
  return (
    <svg viewBox="0 0 18 12" className={`h-3 w-3.5 ${color}`} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 6.5l3 3 6-6" />
      {(status === "DELIVERED" || status === "READ") && <path d="M6 9.5l3-3 6-6" />}
    </svg>
  )
}

// ─── Emoji picker (inline, sem dependência externa) ─────────────────────────
const EMOJI_GROUPS = {
  "😀 Emoções": ["😀","😃","😄","😁","😆","😅","🤣","😂","🙂","🙃","😉","😊","😇","🥰","😍","🤩","😘","😋","😛","😜","🤪","😝","🤗","🤔","😐","😑","😶","🙄","😏","😒","😔","😟","😕","🙁","☹️","😣","😖","😫","😩","🥺","😢","😭","😤","😠","😡","🤬"],
  "👍 Gestos": ["👍","👎","👌","✌️","🤞","🤟","🤘","🤙","👈","👉","👆","👇","☝️","✋","🖐️","🖖","👋","🤚","🤝","🙏","👏","🙌","💪","🤲"],
  "❤️ Coração": ["❤️","🧡","💛","💚","💙","💜","🤎","🖤","🤍","💔","❣️","💕","💞","💓","💗","💖","💘","💝","💟"],
  "✅ Símbolos": ["✅","❌","⚠️","🚨","🔥","💯","🎉","🎊","🌟","⭐","✨","💎","⏰","📌","📍","🔔","🔕","📎","📞","📱","💰","💵","💳","🎁","🛒","📦","🚚","🏦"],
}

function EmojiPicker({ onPick, onClose }: Readonly<{ onPick: (emoji: string) => void; onClose: () => void }>) {
  return (
    <div className="absolute bottom-14 left-2 z-50 max-h-64 w-72 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-2 shadow-2xl">
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Emojis</span>
        <button onClick={onClose} className="text-zinc-400 hover:text-zinc-700" title="Fechar">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      {Object.entries(EMOJI_GROUPS).map(([group, emojis]) => (
        <div key={group} className="mb-2">
          <p className="mb-0.5 px-1 text-[10px] font-medium text-zinc-400">{group}</p>
          <div className="grid grid-cols-8 gap-0.5">
            {emojis.map((e) => (
              <button
                key={e}
                onClick={() => onPick(e)}
                className="flex h-7 w-7 items-center justify-center rounded text-base hover:bg-zinc-100"
                type="button"
              >
                {e}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

interface QuickReplyTemplateData {
  id: string
  name: string
  category: string
  text: string
  mediaUrl: string | null
  mediaType: string | null
  audioUrl: string | null
  audioType: string | null
}

// Painel de Respostas Rápidas — templates agrupados por categoria, 1 clique
// dispara texto + mídia + áudio em sequência (ver /api/quick-replies/send).
function QuickReplyPanel({
  templates, onSend, onClose, sendingId,
}: Readonly<{
  templates: QuickReplyTemplateData[]
  onSend: (id: string) => void
  onClose: () => void
  sendingId: string | null
}>) {
  const grouped = templates.reduce<Record<string, QuickReplyTemplateData[]>>((acc, t) => {
    (acc[t.category] ??= []).push(t)
    return acc
  }, {})

  return (
    <div className="absolute bottom-14 left-2 z-50 max-h-80 w-80 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-2 shadow-2xl">
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">Respostas rápidas</span>
        <button onClick={onClose} className="text-zinc-400 hover:text-zinc-700" title="Fechar">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      {templates.length === 0 ? (
        <p className="px-2 py-4 text-center text-[12px] text-zinc-400">Nenhum template cadastrado ainda.</p>
      ) : (
        Object.entries(grouped).map(([category, items]) => (
          <div key={category} className="mb-2">
            <p className="mb-0.5 px-1 text-[10px] font-medium text-zinc-400">{category}</p>
            <div className="space-y-0.5">
              {items.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  disabled={sendingId !== null}
                  onClick={() => onSend(t.id)}
                  title={t.text || "Sem texto"}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                >
                  {sendingId === t.id ? (
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 flex-shrink-0 animate-spin" fill="none" stroke="currentColor" strokeWidth={2}>
                      <circle cx="12" cy="12" r="10" strokeDasharray="32" strokeDashoffset="8" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <span className="flex-shrink-0">
                      {t.mediaUrl ? "📎" : t.audioUrl ? "🎤" : "💬"}
                    </span>
                  )}
                  <span className="truncate flex-1">{t.name}</span>
                </button>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

// Mensagens do cliente que só fecham a conversa e não pedem resposta.
const MENSAGEM_DE_FECHAMENTO = /^\s*(ok|okay|obrigad[oa]|obg|valeu|show|top|blz|beleza|certo|combinado|perfeito|joia|jóia|👍|🙏|❤️?)[\s.!]*$/i

export default function ChatsClient({
  contacts: initial,
  agents,
  currentUserId,
  isAgent = false,
}: Readonly<{
  contacts: ContactData[]
  agents: Agent[]
  currentUserId: string
  isAgent?: boolean
}>) {
  const searchParams = useSearchParams()
  const requestedContactId = searchParams.get("contact")

  const [contacts, setContacts] = useState<ContactData[]>(initial)
  const [activeId, setActiveId] = useState<string | null>(requestedContactId ?? initial[0]?.id ?? null)
  const activeIdRef = useRef<string | null>(activeId)
  useEffect(() => { activeIdRef.current = activeId }, [activeId])
  // Contatos com mensagem nova ainda não vista — quem está noutra conversa
  // (mesmo com a aba em foco) não recebia nenhum aviso antes disso existir.
  const [unreadIds, setUnreadIds] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!activeId) return
    setUnreadIds((prev) => {
      if (!prev.has(activeId)) return prev
      const next = new Set(prev)
      next.delete(activeId)
      return next
    })
  }, [activeId])
  const [agentFilter, setAgentFilter] = useState<string>("all")

  // ── Produtividade: relógio, lembretes de retorno e filtros rápidos ──────
  // Relógio da tela (1 min) pra "esperando há X min" andar sozinho.
  const [agora, setAgora] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 60_000)
    return () => clearInterval(t)
  }, [])
  const [lembretes, setLembretes] = useState<Lembrete[]>([])
  const carregarLembretes = useCallback(async () => {
    try {
      const res = await fetch("/api/reminders", { cache: "no-store" })
      if (res.ok) setLembretes(await res.json() as Lembrete[])
    } catch { /* sem rede: tenta de novo na próxima ação */ }
  }, [])
  useEffect(() => {
    let vivo = true
    fetch("/api/reminders", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Lembrete[] | null) => { if (vivo && d) setLembretes(d) })
      .catch(() => {})
    return () => { vivo = false }
  }, [])
  // Concluído na caixa de "como foi o retorno": recarrega a lista.
  useEffect(() => {
    const aoConcluir = () => void carregarLembretes()
    window.addEventListener(EVENTO_CONCLUIDO, aoConcluir)
    return () => window.removeEventListener(EVENTO_CONCLUIDO, aoConcluir)
  }, [carregarLembretes])
  // Lembrete que acabou de vencer — aviso no topo da tela.
  const [avisoLembrete, setAvisoLembrete] = useState<{ contactId: string; contactName: string; note: string } | null>(null)
  // Filtro rápido da lista ("Meu dia").
  type FiltroRapido = "todos" | "esperando" | "retornos" | "quentes"
  const [filtroRapido, setFiltroRapido] = useState<FiltroRapido>("todos")
  // Modal "Lembrar de retornar".
  const [lembreteModal, setLembreteModal] = useState<{ nota?: string; dias?: number | null } | null>(null)
  const [salvandoLembrete, setSalvandoLembrete] = useState(false)
  const [erroLembrete, setErroLembrete] = useState<string | null>(null)
  const [maxPedido, setMaxPedido] = useState<"" | "enviando" | "ok" | string>("")
  const [maxTodos, setMaxTodos] = useState("")
  async function maxResponderTodos() {
    try {
      const c = await fetch("/api/admin/max/responder-todos", { cache: "no-store" })
      const d = (await c.json().catch(() => ({}))) as { total?: number; emAndamento?: boolean }
      if (d.emAndamento) { setMaxTodos("O MAX já está respondendo a lista."); return }
      if (!d.total) { setMaxTodos("Ninguém sem resposta nas últimas 23 horas. 🎉"); return }
      const qtd = Math.min(d.total, 30)
      if (!window.confirm(`O MAX vai responder ${qtd} cliente(s) sem resposta, um de cada vez, com 20 segundos entre cada um (cerca de ${Math.ceil((qtd * 20) / 60)} min). Continuar?`)) return
      const r = await fetch("/api/admin/max/responder-todos", { method: "POST" })
      const p = (await r.json().catch(() => ({}))) as { total?: number; minutos?: number; erro?: string }
      setMaxTodos(r.ok ? `MAX respondendo ${p.total} cliente(s), um por vez (~${p.minutos} min).` : p.erro || "Não consegui pedir ao MAX.")
    } catch { setMaxTodos("Sem conexão. Tente de novo.") }
    setTimeout(() => setMaxTodos(""), 12000)
  }
  async function pedirRespostaDoMax(contactId: string) {
    setMaxPedido("enviando")
    try {
      const r = await fetch("/api/admin/max/responder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contactId }) })
      const d = (await r.json().catch(() => ({}))) as { erro?: string }
      setMaxPedido(r.ok ? "ok" : d.erro || "Não consegui pedir ao MAX.")
    } catch { setMaxPedido("Sem conexão. Tente de novo.") }
    setTimeout(() => setMaxPedido(""), 8000)
  }
  const [okLembrete, setOkLembrete] = useState<string | null>(null)
  const [taking, setTaking] = useState(false)
  const [ending, setEnding] = useState(false)
  const [inputValue, setInputValue] = useState("")
  const [isSending, setIsSending] = useState(false)
  // Trava síncrona (ref, não state) contra clique duplo/Enter repetindo
  // rápido demais: setIsSending(true) não é imediato (batching do React), então
  // 2-3 chamadas de handleSend em sequência rápida liam isSending ainda como
  // false e mandavam a MESMA mensagem repetida (relatado pela Francielli —
  // "Bom dia" saiu 3x). Ref muda na hora, sem esperar re-render.
  const sendingRef = useRef(false)
  const [isUploading, setIsUploading] = useState(false)
  const [showEmojis, setShowEmojis] = useState(false)
  // Respostas rápidas (texto+mídia+áudio com 1 clique).
  const [showTemplates, setShowTemplates] = useState(false)
  const [templates, setTemplates] = useState<QuickReplyTemplateData[]>([])
  const [sendingTemplateId, setSendingTemplateId] = useState<string | null>(null)
  useEffect(() => {
    fetch("/api/admin/quick-replies")
      .then((res) => (res.ok ? res.json() : []))
      .then((data: QuickReplyTemplateData[]) => setTemplates(data))
      .catch(() => {})
  }, [])
  // Atalho "/" no campo: "/preço" mostra as respostas rápidas que batem.
  const [slashIndice, setSlashIndice] = useState(0)
  const slashTermo = inputValue.startsWith("/") && !inputValue.includes("\n") ? normalizarTermo(inputValue.slice(1)) : null
  const slashAtivo = slashTermo !== null && inputValue.length <= 40
  const slashResultados = useMemo(() => {
    if (slashTermo === null) return []
    return templates
      .filter((t) => !slashTermo || normalizarLetras(`${t.name} ${t.category} ${t.text}`).norm.includes(slashTermo))
      .slice(0, 8)
  }, [templates, slashTermo])
  const [showTransfer, setShowTransfer] = useState(false)
  const [transferring, setTransferring] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSec, setRecordingSec] = useState(0)
  const [recordedBlob, setRecordedBlob] = useState<{ blob: Blob; url: string } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [releasing, setReleasing] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [showHeaderMenu, setShowHeaderMenu] = useState(false)
  const headerMenuRef = useRef<HTMLDivElement>(null)
  const [quota, setQuota] = useState<{ sent: number; limit: number; ratio: number } | null>(null)
  // Edição de mensagem já enviada (só texto puro, dentro da janela do WhatsApp).
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null)
  const [editingText, setEditingText] = useState("")
  const [savingEdit, setSavingEdit] = useState(false)
  // Apagar mensagem já enviada (texto ou mídia).
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null)
  // Reação estilo WhatsApp numa mensagem (qualquer uma, nossa ou do cliente).
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null)
  // Resposta em cima de mensagem (igual WhatsApp): mensagem sendo citada.
  const [replyingTo, setReplyingTo] = useState<MessageData | null>(null)
  // Resposta pendente não atravessa pra outra conversa.
  useEffect(() => { setReplyingTo(null) }, [activeId])
  // Mostrar conversas arquivadas (igual WhatsApp).
  const [showArchivedChats, setShowArchivedChats] = useState(false)
  // Busca na lista de chats: nome, empresa ou telefone.
  const [chatSearch, setChatSearch] = useState("")
  // A lista da esquerda traz só quem teve mensagem nos últimos 7 dias
  // (carregar 900+ conversas inteiras travaria a tela). Então a busca
  // também pergunta ao servidor pelo histórico ANTIGO — era isso que
  // fazia parecer que o sistema "não guarda histórico".
  const [oldResults, setOldResults] = useState<OldChatResult[]>([])
  const [searchingOld, setSearchingOld] = useState(false)

  // Busca no servidor com 400ms de espera — só a partir de 3 letras, pra não
  // disparar uma consulta por tecla digitada.
  useEffect(() => {
    const termo = chatSearch.trim()
    if (termo.length < 3) {
      setOldResults([])
      setSearchingOld(false)
      return
    }
    let cancelado = false
    setSearchingOld(true)
    const t = setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(`/api/chats/search?q=${encodeURIComponent(termo)}`)
          if (!res.ok || cancelado) return
          const data = (await res.json()) as { results: OldChatResult[] }
          if (!cancelado) setOldResults(data.results)
        } finally {
          if (!cancelado) setSearchingOld(false)
        }
      })()
    }, 400)
    return () => { cancelado = true; clearTimeout(t) }
  }, [chatSearch])
  // Copiloto (IA): sugestão de resposta — a IA NUNCA envia sozinha.
  const [aiOpen, setAiOpen] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiSuggestion, setAiSuggestion] = useState("")
  const [aiError, setAiError] = useState<string | null>(null)
  // Próximo passo da venda (só pra vendedora) — vira atalho de lembrete.
  const [aiPasso, setAiPasso] = useState<{ passo: string; retornoDias: number | null } | null>(null)
  useEffect(() => { setAiOpen(false); setAiSuggestion(""); setAiError(null); setAiPasso(null) }, [activeId])

  const askCopilot = async () => {
    if (!activeId || aiLoading) return
    setReplyingTo(null)
    setAiOpen(true)
    setAiLoading(true)
    setAiError(null)
    setAiPasso(null)
    // Em paralelo, sem travar a sugestão: se falhar, só não mostra o passo.
    const contatoDoPasso = activeId
    void fetch("/api/ai/suggest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contactId: contatoDoPasso, modo: "passo" }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { passo?: string; retornoDias?: number | null } | null) => {
        if (d?.passo && activeIdRef.current === contatoDoPasso) setAiPasso({ passo: d.passo, retornoDias: d.retornoDias ?? null })
      })
      .catch(() => {})
    try {
      const res = await fetch("/api/ai/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId: activeId }),
      })
      const data = await res.json().catch(() => ({})) as { suggestion?: string; error?: string }
      if (res.ok && data.suggestion) {
        setAiSuggestion(data.suggestion)
      } else {
        setAiError(data.error ?? `Erro ${res.status}`)
      }
    } catch {
      setAiError("Erro de rede — tente de novo.")
    } finally {
      setAiLoading(false)
    }
  }

  // Ficha comercial (etiquetas + notas + termômetro).
  const [showCrm, setShowCrm] = useState(false)
  const [allTags, setAllTags] = useState<{ id: string; name: string; color: string }[]>([])
  const [crmTagIds, setCrmTagIds] = useState<Set<string>>(new Set())
  const [crmNotes, setCrmNotes] = useState("")
  const [crmTemp, setCrmTemp] = useState<string | null>(null)
  const [newTagName, setNewTagName] = useState("")
  const [newTagColor, setNewTagColor] = useState(TAG_COLORS[0])
  const [savingCrm, setSavingCrm] = useState(false)
  // Só admin marca/desmarca — é decisão de "esse número não é cliente de
  // verdade" (ex: robô de assistência virtual de um banco), não rotina de
  // atendimento do dia a dia.
  const [crmExcluir, setCrmExcluir] = useState(false)
  // Cliente pediu pra não receber ofertas (transmissões).
  const [crmSemOfertas, setCrmSemOfertas] = useState(false)

  const openCrm = async () => {
    if (!activeContact) return
    setCrmTagIds(new Set((activeContact.tags ?? []).map((t) => t.id)))
    setCrmNotes(activeContact.notes ?? "")
    setCrmTemp(activeContact.temperature ?? null)
    setCrmExcluir(activeContact.excludeFromReports ?? false)
    setCrmSemOfertas(Boolean(activeContact.optOutAt))
    setNewTagName("")
    setShowCrm(true)
    const res = await fetch("/api/tags")
    if (res.ok) setAllTags(await res.json() as typeof allTags)
  }

  const createTag = async () => {
    const name = newTagName.trim()
    if (!name) return
    const res = await fetch("/api/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color: newTagColor }),
    })
    if (res.ok) {
      const tag = await res.json() as { id: string; name: string; color: string }
      setAllTags((prev) => (prev.some((t) => t.id === tag.id) ? prev : [...prev, tag].sort((a, b) => a.name.localeCompare(b.name))))
      setCrmTagIds((prev) => new Set([...prev, tag.id]))
      setNewTagName("")
    } else if (!handleSessionExpired(res.status)) {
      alert("Não foi possível criar a etiqueta")
    }
  }

  const saveCrm = async () => {
    if (!activeContact || savingCrm) return
    setSavingCrm(true)
    try {
      const res = await fetch(`/api/contacts/${activeContact.id}/crm`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tagIds: [...crmTagIds], notes: crmNotes, temperature: crmTemp,
          naoRecebeOfertas: crmSemOfertas,
          ...(isAgent ? {} : { excludeFromReports: crmExcluir }),
        }),
      })
      if (!res.ok) {
        if (!handleSessionExpired(res.status)) {
          const data = await res.json().catch(() => ({})) as { error?: string }
          alert(data.error ?? "Não foi possível salvar")
        }
        return
      }
      const data = await res.json() as { notes: string; temperature: string | null; excludeFromReports?: boolean; optOutAt?: string | null; tags: { id: string; name: string; color: string }[] }
      setContacts((prev) => prev.map((c) => (c.id === activeContact.id
        ? { ...c, notes: data.notes, temperature: data.temperature, excludeFromReports: data.excludeFromReports ?? c.excludeFromReports, optOutAt: data.optOutAt ?? null, tags: data.tags }
        : c)))
      setShowCrm(false)
    } finally {
      setSavingCrm(false)
    }
  }
  // Clicar na citação rola até a mensagem original e dá um "flash" nela.
  const [flashMsgId, setFlashMsgId] = useState<string | null>(null)
  const jumpToMessage = (msgId: string) => {
    document.getElementById(`msg-${msgId}`)?.scrollIntoView({ behavior: "smooth", block: "center" })
    setFlashMsgId(msgId)
    setTimeout(() => setFlashMsgId((cur) => (cur === msgId ? null : cur)), 1600)
  }
  // Lupa da conversa aberta (igual WhatsApp). Achados do mais recente pro
  // mais antigo; a seta "pra cima" vai pra mensagens mais antigas.
  const [buscaAberta, setBuscaAberta] = useState(false)
  const [termoBusca, setTermoBusca] = useState("")
  const [indiceBusca, setIndiceBusca] = useState(0)
  // Já pulou pra algum achado deste termo? O 1º Enter vai pro achado atual;
  // os seguintes avançam.
  const [jaNavegou, setJaNavegou] = useState(false)
  const buscaInputRef = useRef<HTMLInputElement>(null)
  const fecharBusca = () => { setBuscaAberta(false); setTermoBusca(""); setIndiceBusca(0); setJaNavegou(false) }
  const [reactingMsgId, setReactingMsgId] = useState<string | null>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const fileInputRef    = useRef<HTMLInputElement>(null)
  const mediaRecRef     = useRef<MediaRecorder | null>(null)
  const mediaStreamRef  = useRef<MediaStream | null>(null)
  const recordTimerRef  = useRef<ReturnType<typeof setInterval> | null>(null)
  const prevActiveRef   = useRef<string | null>(null)

  const activeContact = contacts.find((c) => c.id === activeId) ?? null

  const achadosBusca = useMemo(() => {
    const t = normalizarTermo(termoBusca)
    if (!buscaAberta || !t || !activeContact) return []
    return activeContact.messages
      .filter((m) => m.body && normalizarLetras(m.body).norm.includes(t))
      .map((m) => m.id)
      .reverse()
  }, [buscaAberta, termoBusca, activeContact])

  const irParaAchado = (indice: number) => {
    if (achadosBusca.length === 0) return
    const i = (indice + achadosBusca.length) % achadosBusca.length
    setIndiceBusca(i)
    setJaNavegou(true)
    const id = achadosBusca[i]
    // Foto dentro de álbum não tem elemento próprio — vai pro álbum.
    const el = document.getElementById(`msg-${id}`)
      ?? document.querySelector(`[data-album-ids~="${id}"]`)
    el?.scrollIntoView({ behavior: "smooth", block: "center" })
    setFlashMsgId(id)
    setTimeout(() => setFlashMsgId((cur) => (cur === id ? null : cur)), 1600)
  }
  // Chat privado: só o dono do atendimento (assignedUserId === currentUserId)
  // pode responder. Para assumir um cliente de outro, usa-se "Requisitar".
  const isOwner = activeContact?.assignedUserId === currentUserId

  const filteredContacts = (
    agentFilter === "all"
      ? contacts
      : agentFilter === "unassigned"
        ? contacts.filter((c) => !c.assignedUserId)
        : contacts.filter((c) => c.assignedUserId === agentFilter)
  ).filter((c) => {
    // Sempre mostra o contato explicitamente pedido via URL ?contact=
    if (c.id === requestedContactId) return true
    // Sempre mostra o contato que está aberto agora
    if (c.id === activeId) return true
    // Esconde contatos IDLE (Inativo) SEM agente — esses são os encerrados/
    // avaliados que poluíam a lista e pareciam "duplicatas".
    // MAS um IDLE que ainda está atribuído a alguém é uma conversa que a
    // agente iniciou (ex: cliente novo que ainda não respondeu). Esse NÃO pode
    // sumir da tela — era a causa de "a conversa some e não consigo enviar".
    if (c.chatStatus === "IDLE" && !c.assignedUserId) return false
    // Arquivadas ficam na "gaveta" (igual WhatsApp) — só aparecem no modo
    // Arquivadas. Mensagem nova desarquiva sozinha (server + SSE).
    if (Boolean(c.archived) !== showArchivedChats) return false
    // Busca por nome, empresa ou telefone.
    const q = chatSearch.trim().toLowerCase()
    if (!q) return true
    return c.name.toLowerCase().includes(q)
      || (c.empresa ?? "").toLowerCase().includes(q)
      || c.whatsappId.includes(q)
  })

  const archivedCount = contacts.filter((c) => c.archived).length

  // ── "Meu dia": quem está esperando, retornos de hoje, quentes ──────────
  // Esperando = a última mensagem é do cliente (vem do banco, então não se
  // perde com F5 nem trocando de computador). Só conta conversa que é da
  // pessoa logada (admin: as que ele vê no filtro atual).
  const esperandoDesde = (c: ContactData): number | null => {
    const last = c.messages.at(-1)
    if (!last || last.direction !== "INBOUND") return null
    if (c.chatStatus === "IDLE" && !c.assignedUserId) return null
    // Atendimento já encerrado (só falta a nota) e mensagem de fechamento do cliente
    // ("obrigado", "show", "ok"…) não são cliente esperando resposta (relato do Saymon).
    if (c.chatStatus === "AWAITING_RATING") return null
    if (MENSAGEM_DE_FECHAMENTO.test(last.body ?? "")) return null
    // Despedida/agradecimento ("Obrigado, boa tarde!") depois de uma pessoa já ter atendido.
    if (ehDespedida(last.body) && c.messages.some((m) => m.direction === "OUTBOUND" && Boolean(m.agentId) && !m.viaAtendente)) return null
    return new Date(last.createdAt).getTime()
  }
  const retornoPorContato = useMemo(() => {
    const m = new Map<string, Lembrete>()
    for (const l of lembretes) if (!m.has(l.contact.id)) m.set(l.contact.id, l) // já vem em ordem de vencimento
    return m
  }, [lembretes])
  const visiveis = filteredContacts
  const contagem = {
    esperando: visiveis.filter((c) => esperandoDesde(c) !== null && (!isAgent || c.assignedUserId === currentUserId)).length,
    retornos: lembretes.filter((l) => venceAteHoje(l.dueAt, agora)).length,
    quentes: visiveis.filter((c) => c.temperature === "HOT").length,
  }
  const listaFinal = (() => {
    if (filtroRapido === "esperando") {
      return filteredContacts
        .filter((c) => esperandoDesde(c) !== null && (!isAgent || c.assignedUserId === currentUserId))
        .sort((a, b) => (esperandoDesde(a) ?? 0) - (esperandoDesde(b) ?? 0)) // quem espera há mais tempo primeiro
    }
    if (filtroRapido === "quentes") return filteredContacts.filter((c) => c.temperature === "HOT")
    return filteredContacts
  })()

  const abrirContato = (contactId: string) => {
    if (contacts.some((c) => c.id === contactId)) {
      setActiveId(contactId)
      return
    }
    // Conversa encerrada (fora da lista): o servidor monta com o histórico.
    window.location.href = `/admin/chats?contact=${contactId}`
  }
  // O SSE é montado uma vez só; pela ref ele usa sempre a versão atual.
  const abrirContatoRef = useRef(abrirContato)
  useEffect(() => { abrirContatoRef.current = abrirContato })

  const salvarLembrete = async (quando: Date, nota: string) => {
    if (!activeContact) return
    setSalvandoLembrete(true)
    setErroLembrete(null)
    try {
      const res = await fetch("/api/reminders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId: activeContact.id, dueAt: quando.toISOString(), note: nota }),
      })
      if (!res.ok) {
        if (handleSessionExpired(res.status)) return
        const data = await res.json().catch(() => ({})) as { error?: string }
        setErroLembrete(data.error ?? "Não foi possível salvar o lembrete. Tente de novo.")
        return
      }
      setLembreteModal(null)
      const quandoTxt = quando.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
      setOkLembrete(`Lembrete salvo: ${quandoTxt}`)
      setTimeout(() => setOkLembrete(null), 3500)
      await carregarLembretes()
    } catch {
      setErroLembrete("Sem conexão. Confira a internet e tente de novo.")
    } finally {
      setSalvandoLembrete(false)
    }
  }

  const mexerLembrete = async (id: string, acao: "concluir" | "adiar" | "apagar") => {
    if (acao === "concluir") {
      // Concluir pede canal + relato (caixa global); a lista recarrega ao salvar.
      pedirConclusaoRetorno(id, lembretes.find((l) => l.id === id)?.contact.name ?? "o cliente")
      return
    }
    // Otimista: some da lista na hora; se falhar, recarrega do servidor.
    if (acao !== "adiar") setLembretes((prev) => prev.filter((l) => l.id !== id))
    try {
      const res = acao === "apagar"
        ? await fetch(`/api/reminders/${id}`, { method: "DELETE" })
        : await fetch(`/api/reminders/${id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dueAt: adiarParaAmanha().toISOString() }),
          })
      if (!res.ok && !handleSessionExpired(res.status)) {
        const data = await res.json().catch(() => ({})) as { error?: string }
        alert(data.error ?? "Não foi possível atualizar o lembrete. Tente de novo.")
      }
    } finally {
      await carregarLembretes()
    }
  }

  // Trocar de conversa fecha a busca — o termo era da conversa anterior.
  const [buscaDoContato, setBuscaDoContato] = useState(activeId)
  if (buscaDoContato !== activeId) {
    setBuscaDoContato(activeId)
    fecharBusca()
  }

  // Scroll
  useEffect(() => {
    const behavior = prevActiveRef.current === activeId ? "smooth" : "auto"
    prevActiveRef.current = activeId
    messagesEndRef.current?.scrollIntoView({ behavior, block: "end" })
  }, [activeId, activeContact?.messages.length])

  // Quota diaria do agente — busca uma vez ao montar e revalida a cada
  // envio bem sucedido (via dependency em contacts.messages).
  useEffect(() => {
    if (!isAgent) return // admin nao tem limite pessoal
    let cancelled = false
    void (async () => {
      try {
        const res = await fetch("/api/me/quota", { cache: "no-store" })
        if (!res.ok || cancelled) return
        const data = await res.json() as { sent: number; limit: number; ratio: number }
        if (!cancelled) setQuota(data)
      } catch { /* falha silenciosa */ }
    })()
    return () => { cancelled = true }
  }, [isAgent, contacts])

  // Menu "..." do header: fecha em clique fora.
  useEffect(() => {
    if (!showHeaderMenu) return
    const handler = (e: MouseEvent) => {
      if (!headerMenuRef.current?.contains(e.target as Node)) setShowHeaderMenu(false)
    }
    document.addEventListener("mousedown", handler)
    return () => document.removeEventListener("mousedown", handler)
  }, [showHeaderMenu])

  // SSE
  useEffect(() => {
    let source: EventSource
    let retry: ReturnType<typeof setTimeout> | null = null
    let alive = true

    const connect = () => {
      if (!alive) return
      source = new EventSource("/api/sse")
      source.onmessage = (e) => {
        let p: SSEPayload
        try { p = JSON.parse(e.data as string) as SSEPayload } catch { return }

        if (p.type === "reminder_due") {
          const d = p.data
          setAvisoLembrete({ contactId: d.contactId, contactName: d.contactName, note: d.note })
          notifyDesktop(`⏰ Retornar: ${d.contactName}`, d.note || "Hora de falar com este cliente.", {
            tag: `lembrete-${d.id}`,
            force: true,
            onClick: () => abrirContatoRef.current(d.contactId),
          })
          void carregarLembretes()
          return
        }

        if (p.type === "new_message") {
          const { contact, ...msg } = p.data
          const newMsg: MessageData = {
            id: msg.id, body: msg.body, direction: msg.direction,
            status: msg.status, createdAt: msg.createdAt, agentId: msg.agentId,
            mediaUrl: msg.mediaUrl, mediaType: msg.mediaType,
            quotedMsgId: msg.quotedMsgId, quotedBody: msg.quotedBody, quotedSender: msg.quotedSender,
            viaAtendente: msg.viaAtendente,
          }
          setContacts((prev) => {
            const exists = prev.some((c) => c.id === contact.id)
            const updated = exists
              ? prev.map((c) =>
                  c.id === contact.id
                    // Mensagem nova desarquiva a conversa (igual WhatsApp).
                    ? { ...c, ...contact, archived: false, messages: c.messages.some((m) => m.id === newMsg.id) ? c.messages : [...c.messages, newMsg] }
                    : c
                )
              : [...prev, { ...contact, messages: [newMsg] }]
            const target = updated.find((c) => c.id === contact.id)
            return target ? [target, ...updated.filter((c) => c.id !== contact.id)] : updated
          })
          // Notifica só mensagem do CLIENTE (inbound) — a própria mensagem
          // enviada não precisa avisar quem acabou de mandar ela.
          if (msg.direction === "INBOUND") {
            const isOtherConversation = contact.id !== activeIdRef.current
            if (isOtherConversation) {
              setUnreadIds((prev) => (prev.has(contact.id) ? prev : new Set(prev).add(contact.id)))
            }
            const preview = msg.mediaType ? "📎 Anexo" : msg.body
            notifyDesktop(contact.name || "Novo cliente", preview, {
              tag: `chat-${contact.id}`,
              onClick: () => setActiveId(contact.id),
              // Aba em foco não quer dizer que ESTA conversa está aberta —
              // sem isso, mensagem de outro cliente chegava muda enquanto o
              // agente atendia alguém mais (relatado pela Francieli).
              force: isOtherConversation,
            })
          }
          return
        }

        // ── Conversa mudou de dono ──
        // Quem recebeu ganha a conversa na lista na hora; quem passou perde.
        // Antes nada disso acontecia e a conversa só aparecia no próximo F5.
        if (p.type === "contact_transfer") {
          const d = p.data as {
            contactId: string; contactName: string
            toUserId: string; fromUserId: string | null; byName: string
          }

          if (d.toUserId === currentUserId) {
            void (async () => {
              try {
                const res = await fetch(`/api/chats/contact/${d.contactId}`, { cache: "no-store" })
                if (!res.ok) return
                const novo = (await res.json()) as ContactData
                setContacts((prev) => {
                  const resto = prev.filter((c) => c.id !== novo.id)
                  return [novo, ...resto]   // entra no topo: é o mais urgente agora
                })
                setUnreadIds((prev) => new Set(prev).add(novo.id))
              } catch {
                // Rede falhou: a conversa aparece no próximo carregamento.
              }
            })()
            notifyDesktop(`${d.contactName} é sua agora`, `${d.byName} transferiu esta conversa pra você.`, {
              tag: `transfer-${d.contactId}`,
              force: true,
              onClick: () => setActiveId(d.contactId),
            })
            return
          }

          if (d.fromUserId === currentUserId) {
            setContacts((prev) => prev.filter((c) => c.id !== d.contactId))
            // Se a conversa que saiu estava aberta, não deixa a tela num
            // contato que não é mais dela.
            setActiveId((atual) => (atual === d.contactId ? null : atual))
          }
          return
        }

        if (p.type === "message_update") {
          // Atualiza status da mensagem (SENT/DELIVERED/READ/FAILED). O reaper
          // emite FAILED para mensagens travadas em PENDING > 10min.
          setContacts((prev) => prev.map((c) =>
            c.id === p.data.contactId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === p.data.id
                      ? {
                          ...m,
                          status: p.data.status,
                          ...(p.data.body !== undefined ? { body: p.data.body } : {}),
                          ...(p.data.mediaUrl !== undefined ? { mediaUrl: p.data.mediaUrl } : {}),
                          ...(p.data.mediaType !== undefined ? { mediaType: p.data.mediaType } : {}),
                          ...(p.data.myReaction !== undefined ? { myReaction: p.data.myReaction } : {}),
                          ...(p.data.theirReaction !== undefined ? { theirReaction: p.data.theirReaction } : {}),
                        }
                      : m
                  ),
                }
              : c
          ))
          return
        }
        // evolution_state é consumido pelo EvolutionStatusBanner.
      }
      source.onerror = () => {
        source.close()
        if (alive) retry = setTimeout(connect, 3000)
      }
    }
    connect()
    return () => { alive = false; if (retry) clearTimeout(retry); source?.close() }
    // currentUserId entra aqui porque o tratamento de transferência compara
    // com ele. Na prática é um valor fixo da sessão, então isso não provoca
    // reconexão — mas deixar de fora seria mentir pro React.
  }, [currentUserId])

  // Delete contact
  const handleDelete = useCallback(async () => {
    if (!activeId || isDeleting) return
    setIsDeleting(true)
    try {
      const res = await fetch(`/api/admin/contacts/${activeId}`, { method: "DELETE" })
      if (res.ok) {
        setContacts((prev) => prev.filter((c) => c.id !== activeId))
        setActiveId(null)
      }
    } finally {
      setIsDeleting(false)
      setConfirmDelete(false)
    }
  }, [activeId, isDeleting])

  // Transfere contato (admin only)
  const handleTransfer = useCallback(async (target: { agentId?: string; toMe?: boolean }) => {
    if (!activeId || transferring) return
    setTransferring(true)
    try {
      const res = await fetch(`/api/admin/contacts/${activeId}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(target),
      })
      if (res.ok) {
        const data = await res.json() as { assignedUserId: string }
        setContacts((prev) => prev.map((c) =>
          c.id === activeId
            ? { ...c, assignedUserId: data.assignedUserId, chatStatus: "IN_SERVICE" as const }
            : c
        ))
        setShowTransfer(false)
      } else {
        const err = await res.json().catch(() => ({})) as { error?: string }
        alert(`Erro ao transferir: ${err.error ?? res.status}`)
      }
    } finally {
      setTransferring(false)
    }
  }, [activeId, transferring])

  // Encerrar atendimento e pedir nota ao cliente
  const handleEndService = useCallback(async () => {
    if (!activeId || ending) return
    if (!confirm("Encerrar atendimento e pedir nota ao cliente?")) return
    setEnding(true)
    try {
      const res = await fetch("/api/services/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId: activeId }),
      })
      if (res.ok) {
        // O contato sai da lista (já não está mais IN_SERVICE) — UI atualiza via SSE
        setActiveId(null)
      } else {
        const data = await res.json().catch(() => ({})) as { error?: string }
        alert(data.error ?? "Não foi possível encerrar.")
      }
    } finally {
      setEnding(false)
    }
  }, [activeId, ending])

  // Liberar contato — reseta pra IDLE (URA volta a disparar na proxima msg).
  // Usado quando contato ficou colado num agente por causa de teste ou
  // encerramento sem nota. So admin ve.
  const handleRelease = useCallback(async () => {
    if (!activeId || releasing) return
    if (!confirm(
      "Liberar contato?\n\n" +
      "Isso remove a atribuicao de agente e volta o cliente pra URA na proxima mensagem. " +
      "Nao apaga historico, nao pede nota, nao avisa o cliente.",
    )) return
    setReleasing(true)
    try {
      const res = await fetch(`/api/admin/contacts/${activeId}/release`, { method: "POST" })
      if (res.ok) {
        setContacts((prev) => prev.map((c) =>
          c.id === activeId
            ? { ...c, assignedUserId: null, chatStatus: "IDLE" as ContactData["chatStatus"] }
            : c
        ))
        setActiveId(null)
      } else {
        const data = await res.json().catch(() => ({})) as { error?: string }
        alert(data.error ?? "Nao foi possivel liberar.")
      }
    } finally {
      setReleasing(false)
    }
  }, [activeId, releasing])

  // Take over contact
  const handleTakeOver = useCallback(async () => {
    if (!activeId || taking) return
    setTaking(true)
    try {
      const res = await fetch(`/api/admin/contacts/${activeId}/assign`, { method: "POST" })
      if (res.ok) {
        const data = (await res.json()) as { assignedUserId: string; chatStatus: string }
        setContacts((prev) => prev.map((c) =>
          c.id === activeId ? { ...c, assignedUserId: data.assignedUserId, chatStatus: data.chatStatus as ContactData["chatStatus"] } : c
        ))
      }
    } finally {
      setTaking(false)
    }
  }, [activeId, taking])

  // Send message (only when owner)
  // Gravação de áudio (estilo WhatsApp: clica pra começar, clica de novo pra parar)
  const stopRecordingStreams = useCallback(() => {
    if (recordTimerRef.current) { clearInterval(recordTimerRef.current); recordTimerRef.current = null }
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop())
    mediaStreamRef.current = null
    mediaRecRef.current = null
  }, [])

  const startRecording = useCallback(async () => {
    if (!isOwner || isUploading || isRecording) return
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStreamRef.current = stream
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")
          ? "audio/ogg;codecs=opus"
          : "audio/webm"
      const rec = new MediaRecorder(stream, { mimeType })
      const chunks: BlobPart[] = []
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data) }
      rec.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType })
        const url = URL.createObjectURL(blob)
        setRecordedBlob({ blob, url })
        stopRecordingStreams()
      }
      mediaRecRef.current = rec
      rec.start()
      setIsRecording(true)
      setRecordingSec(0)
      recordTimerRef.current = setInterval(() => setRecordingSec((s) => s + 1), 1000)
    } catch (err) {
      alert("Não consegui acessar o microfone. Permita o acesso no navegador e tente de novo.")
      console.error(err)
      stopRecordingStreams()
      setIsRecording(false)
    }
  }, [isOwner, isUploading, isRecording, stopRecordingStreams])

  const stopRecording = useCallback(() => {
    if (mediaRecRef.current && mediaRecRef.current.state !== "inactive") {
      mediaRecRef.current.stop()
    }
    setIsRecording(false)
  }, [])

  const cancelRecording = useCallback(() => {
    if (mediaRecRef.current && mediaRecRef.current.state !== "inactive") {
      mediaRecRef.current.stop()
    }
    stopRecordingStreams()
    setIsRecording(false)
    if (recordedBlob?.url) URL.revokeObjectURL(recordedBlob.url)
    setRecordedBlob(null)
    setRecordingSec(0)
  }, [recordedBlob, stopRecordingStreams])

  const sendAudio = useCallback(async () => {
    if (!recordedBlob || !activeId || isUploading) return
    setIsUploading(true)
    const idempotencyKey = `${activeId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    const ext = recordedBlob.blob.type.includes("ogg") ? "ogg" : "webm"
    const file = new File([recordedBlob.blob], `audio-${Date.now()}.${ext}`, { type: recordedBlob.blob.type })
    const formData = new FormData()
    formData.append("file", file)
    formData.append("contactId", activeId)
    formData.append("caption", "")
    try {
      const res = await fetch("/api/messages/send-media", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: formData,
      })
      if (res.ok) {
        URL.revokeObjectURL(recordedBlob.url)
        setRecordedBlob(null)
        setRecordingSec(0)
      } else {
        const data = await res.json().catch(() => ({})) as { error?: string }
        alert(`Falha ao enviar áudio: ${data.error ?? res.status}`)
      }
    } catch (err) {
      alert(`Erro de rede: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setIsUploading(false)
    }
  }, [recordedBlob, activeId, isUploading])

  // Confere o limite de tamanho por tipo. A Z-API aceita video ate 100 MB
  // (send-video); backend (MAX_UPLOAD_BYTES=120MB) e nginx
  // (client_max_body_size=130M) ficam acima pra absorver o overhead do
  // multipart. Teto de video/documento: ~100 MB. Dica: videos em H.264 sao
  // os mais confiaveis; outros codecs passam por conversao interna da
  // Z-API e podem falhar/inflar de tamanho.
  function checkFileSizeLimit(file: File): string | null {
    const maxByCategory =
      file.type.startsWith("image/")    ? 16 * 1024 * 1024    // imagem 16 MB
    : file.type.startsWith("video/")    ? 100 * 1024 * 1024   // vídeo até ~100 MB
    : file.type.startsWith("audio/")    ? 16 * 1024 * 1024    // áudio 16 MB
    : /* documento */                     100 * 1024 * 1024   // documento ~100 MB

    if (file.size > maxByCategory) {
      const limitMB = Math.round(maxByCategory / 1024 / 1024)
      const kind = file.type.startsWith("image/") ? "imagem"
                 : file.type.startsWith("video/") ? "vídeo"
                 : file.type.startsWith("audio/") ? "áudio"
                 : "documento"
      return `Arquivo muito grande: ${file.name} (limite WhatsApp para ${kind}: ${limitMB} MB).`
    }
    return null
  }

  // Sobe um único arquivo pro contato ativo. Não mexe em isUploading —
  // quem chama (sendFile ou sendFiles) controla o loading em volta.
  const uploadOneFile = useCallback(async (file: File, caption: string): Promise<boolean> => {
    if (!activeId) return false
    const idempotencyKey = `${activeId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    const formData = new FormData()
    formData.append("file", file)
    formData.append("contactId", activeId)
    formData.append("caption", caption)

    try {
      const res = await fetch("/api/messages/send-media", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: formData,
      })
      if (res.ok) return true
      if (!handleSessionExpired(res.status)) {
        const data = await res.json().catch(() => ({})) as { error?: string }
        alert(`Falha ao enviar ${file.name}: ${data.error ?? res.status}`)
      }
      return false
    } catch (err) {
      alert(`Erro de rede ao enviar ${file.name}: ${err instanceof Error ? err.message : String(err)}`)
      return false
    }
  }, [activeId])

  // Upload e envio de mídia (foto/vídeo/documento) — usado tanto pelo input de
  // arquivo quanto por colar (Ctrl+V) uma imagem copiada.
  const sendFile = useCallback(async (file: File) => {
    if (!activeId || isUploading || !isOwner) return

    const sizeError = checkFileSizeLimit(file)
    if (sizeError) { alert(sizeError); return }

    setIsUploading(true)
    try {
      const ok = await uploadOneFile(file, inputValue.trim())
      if (ok) setInputValue("") // limpa legenda se enviou
    } finally {
      setIsUploading(false)
    }
  }, [activeId, inputValue, isOwner, isUploading, uploadOneFile])

  // Envia vários arquivos em sequência (um de cada vez, pra não sobrecarregar
  // a Z-API nem estourar o rate-limit anti-spam). Só o primeiro leva a
  // legenda digitada; os demais vão sem legenda.
  const sendFiles = useCallback(async (files: File[]) => {
    if (!activeId || isUploading || !isOwner || files.length === 0) return

    for (const file of files) {
      const sizeError = checkFileSizeLimit(file)
      if (sizeError) { alert(sizeError); return }
    }

    setIsUploading(true)
    try {
      const caption = inputValue.trim()
      let sentAny = false
      for (let i = 0; i < files.length; i++) {
        const ok = await uploadOneFile(files[i], i === 0 ? caption : "")
        if (ok) sentAny = true
      }
      if (sentAny) setInputValue("")
    } finally {
      setIsUploading(false)
    }
  }, [activeId, inputValue, isOwner, isUploading, uploadOneFile])

  const doSend = useCallback(async (text: string, confirmTemplate = false, confirmCold = false): Promise<void> => {
    if (!activeId) return
    const idempotencyKey = `${activeId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    const res = await fetch("/api/messages/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
        ...(confirmTemplate ? { "X-Confirm-Template": "true" } : {}),
        ...(confirmCold ? { "X-Confirm-Cold": "true" } : {}),
      },
      body: JSON.stringify({
        contactId: activeId,
        text,
        ...(replyingTo ? { quotedMsgId: replyingTo.id } : {}),
      }),
    })

    if (res.ok) {
      setInputValue("") // limpa só se enviou
      setReplyingTo(null)
      return
    }

    if (handleSessionExpired(res.status)) return

    // Proibido iniciar conversa com quem nunca escreveu (proteção do número).
    if (res.status === 403) {
      const data = await res.json().catch(() => ({})) as { error?: string }
      alert(`🛑 ${data.error ?? "Sem permissão para enviar para este contato."}`)
      return
    }

    if (res.status === 429) {
      const data = await res.json().catch(() => ({})) as { error?: string; code?: string; similarCount?: number; sentToday?: number; limit?: number; consecutiveOutbound?: number }
      if (data.code === "DAILY_LIMIT_REACHED") {
        alert(`🛑 ${data.error}`)
        return
      }
      if (data.code === "TEMPLATE_SPAM_RISK") {
        const ok = confirm(`⚠️ ${data.error}\n\nEnviar mesmo assim? (Risco de bloqueio do WhatsApp)`)
        if (ok) {
          await doSend(text, true, confirmCold) // retry com header X-Confirm-Template
        }
        return
      }
      if (data.code === "COLD_OUTREACH_RISK") {
        const ok = confirm(`⚠️ ${data.error}\n\nEnviar mesmo assim? (Risco do Meta dropar a mensagem)`)
        if (ok) {
          await doSend(text, confirmTemplate, true) // retry com header X-Confirm-Cold
        }
        return
      }
      alert(`⚠️ ${data.error ?? "Não foi possível enviar"}`)
      return
    }

    if (res.status === 422) {
      const data = await res.json().catch(() => ({})) as { error?: string }
      alert(`⚠️ ${data.error ?? "Não foi possível enviar"}`)
      return
    }

    if (res.status >= 500 || res.status === 502) {
      setInputValue("")
      return
    }

    const data = await res.json().catch(() => ({})) as { error?: string }
    alert(`Erro: ${data.error ?? res.status}`)
  }, [activeId, replyingTo])

  // Arquiva/desarquiva o chat só pra mim (igual WhatsApp). Mensagem nova do
  // cliente faz o chat voltar pra lista sozinho.
  const toggleArchiveContact = async (contactId: string, archive: boolean) => {
    const res = await fetch(`/api/contacts/${contactId}/archive`, { method: archive ? "POST" : "DELETE" })
    if (!res.ok) {
      if (!handleSessionExpired(res.status)) alert("Não foi possível " + (archive ? "arquivar" : "desarquivar"))
      return
    }
    setContacts((prev) => prev.map((c) => (c.id === contactId ? { ...c, archived: archive } : c)))
    if (archive) setActiveId(null)
  }

  const handleSend = async () => {
    if (!inputValue.trim() || !activeId || sendingRef.current || !isOwner) return
    sendingRef.current = true
    setIsSending(true)
    const text = inputValue.trim()
    try {
      await doSend(text)
    } catch (err) {
      alert(`Erro de rede: ${err instanceof Error ? err.message : "desconhecido"}`)
    } finally {
      sendingRef.current = false
      setIsSending(false)
    }
  }

  // Dispara um template de resposta rápida (texto+mídia+áudio) no contato ativo.
  const sendTemplate = async (templateId: string) => {
    if (!activeId || sendingTemplateId) return
    setShowTemplates(false)
    setSendingTemplateId(templateId)
    try {
      const res = await fetch("/api/quick-replies/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contactId: activeId, templateId }),
      })
      if (!res.ok && handleSessionExpired(res.status)) return
      if (!res.ok) {
        const data = await res.json().catch(() => ({})) as { error?: string }
        alert(`Não foi possível enviar o template: ${data.error ?? res.status}`)
      }
    } catch (err) {
      alert(`Erro de rede: ${err instanceof Error ? err.message : "desconhecido"}`)
    } finally {
      setSendingTemplateId(null)
    }
  }

  // Escolheu uma resposta pelo atalho "/": só texto → vai pro campo (com o
  // nome do cliente no lugar de {nome}) pra revisar antes de enviar; com
  // arquivo ou áudio → envia direto, igual ao painel de respostas rápidas.
  const usarResposta = (t: QuickReplyTemplateData) => {
    setSlashIndice(0)
    if (t.mediaUrl || t.audioUrl) {
      setInputValue("")
      void sendTemplate(t.id)
      return
    }
    setInputValue(t.text.replace(/\{nome\}/gi, activeContact?.name ?? ""))
  }

  const startEdit = (msg: MessageData) => {
    setEditingMsgId(msg.id)
    setEditingText(msg.body)
  }
  const cancelEdit = () => {
    setEditingMsgId(null)
    setEditingText("")
  }
  const saveEdit = async (msgId: string) => {
    const text = editingText.trim()
    if (!text || savingEdit) return
    setSavingEdit(true)
    try {
      const res = await fetch(`/api/messages/${msgId}/edit`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      })
      if (!res.ok && handleSessionExpired(res.status)) return
      const data = await res.json().catch(() => ({})) as { body?: string; error?: string }
      if (!res.ok) {
        alert(`Não foi possível editar: ${data.error ?? res.status}`)
        return
      }
      setContacts((prev) => prev.map((c) => ({
        ...c,
        messages: c.messages.map((m) => (m.id === msgId ? { ...m, body: data.body ?? text } : m)),
      })))
      cancelEdit()
    } catch (err) {
      alert(`Erro de rede: ${err instanceof Error ? err.message : "desconhecido"}`)
    } finally {
      setSavingEdit(false)
    }
  }

  const deleteMsg = async (msgId: string) => {
    if (deletingMsgId) return
    if (!confirm("Apagar esta mensagem para todos? Essa ação não pode ser desfeita.")) return
    setDeletingMsgId(msgId)
    try {
      const res = await fetch(`/api/messages/${msgId}`, { method: "DELETE" })
      if (!res.ok && handleSessionExpired(res.status)) return
      const data = await res.json().catch(() => ({})) as { body?: string; error?: string }
      if (!res.ok) {
        alert(`Não foi possível apagar: ${data.error ?? res.status}`)
        return
      }
      setContacts((prev) => prev.map((c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.id === msgId ? { ...m, body: data.body ?? m.body, mediaUrl: null, mediaType: null } : m
        ),
      })))
    } catch (err) {
      alert(`Erro de rede: ${err instanceof Error ? err.message : "desconhecido"}`)
    } finally {
      setDeletingMsgId(null)
    }
  }

  const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"]

  // Reage (ou remove, clicando de novo no mesmo emoji) numa mensagem — nossa
  // ou do cliente, tanto faz, igual reagir no WhatsApp de verdade.
  const reactMsg = async (msgId: string, emoji: string) => {
    if (reactingMsgId) return
    const msg = activeContact?.messages.find((m) => m.id === msgId)
    const next = msg?.myReaction === emoji ? null : emoji
    setReactionPickerMsgId(null)
    setReactingMsgId(msgId)
    try {
      const res = await fetch(`/api/messages/${msgId}/react`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emoji: next }),
      })
      if (!res.ok && handleSessionExpired(res.status)) return
      const data = await res.json().catch(() => ({})) as { myReaction?: string | null; error?: string }
      if (!res.ok) {
        alert(`Não foi possível reagir: ${data.error ?? res.status}`)
        return
      }
      setContacts((prev) => prev.map((c) => ({
        ...c,
        messages: c.messages.map((m) => (m.id === msgId ? { ...m, myReaction: data.myReaction ?? null } : m)),
      })))
    } catch (err) {
      alert(`Erro de rede: ${err instanceof Error ? err.message : "desconhecido"}`)
    } finally {
      setReactingMsgId(null)
    }
  }

  const messageGroups = activeContact ? groupByDate(activeContact.messages) : []
  // API oficial: mais de 24 h sem mensagem do cliente = só modelo aprovado (botão "Modelo" fica em destaque).
  const ultimaDoCliente = activeContact?.messages.reduce((t, m) => (m.direction === "INBOUND" ? Math.max(t, new Date(m.createdAt).getTime()) : t), 0) ?? 0
  // eslint-disable-next-line react-hooks/purity -- comparação com o relógio só para destacar o botão
  const foraDaJanela = Boolean(activeContact) && Date.now() - ultimaDoCliente > 24 * 60 * 60 * 1000

  return (
    <div className="flex h-full overflow-hidden bg-zinc-50 font-sans">

      {/* ─── Sidebar ─────────────────────────────────────────────────────── */}
      <aside className={`${activeId ? "hidden" : "flex"} w-full flex-shrink-0 flex-col overflow-hidden border-r border-zinc-100 bg-white md:flex md:w-72`}>
        <div className="border-b border-zinc-100 px-4 py-3">
          <h1 className="text-[14px] font-semibold text-zinc-900">{isAgent ? "Meus Chats" : "Chats Globais"}</h1>
          <p className="text-[11px] text-zinc-400">
            {/* Mostra contagem filtrada vs total quando ha filtro ativo,
                pra evitar a percepcao de "conversas sumiram" quando na
                verdade so foi aplicado filtro de agente. */}
            {filteredContacts.length === contacts.length
              ? `${contacts.length} contato${contacts.length === 1 ? "" : "s"}`
              : `${filteredContacts.length} de ${contacts.length} contatos`}
          </p>
          {/* Quota diaria — só pra agente, aviso visual antes de bater no 429.
              Vermelho >= 90%, amarelo >= 70%, verde abaixo. */}
          {isAgent && quota && quota.limit > 0 && (
            <div className="mt-2">
              <div className="flex items-baseline justify-between text-[10px] font-medium">
                <span className="text-zinc-400">Mensagens hoje</span>
                <span className={
                  quota.ratio >= 0.9 ? "text-red-600"
                  : quota.ratio >= 0.7 ? "text-amber-600"
                  : "text-emerald-600"
                }>{quota.sent} / {quota.limit}</span>
              </div>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-zinc-100">
                <div
                  className={`h-full transition-all duration-300 ${
                    quota.ratio >= 0.9 ? "bg-red-500"
                    : quota.ratio >= 0.7 ? "bg-amber-500"
                    : "bg-emerald-500"
                  }`}
                  style={{ width: `${quota.ratio * 100}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Busca por nome, empresa ou telefone */}
        <div className="border-b border-zinc-100 px-4 py-2.5">
          <div className="relative">
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" fill="none" stroke="currentColor" strokeWidth={2}>
              <circle cx="11" cy="11" r="7" />
              <path strokeLinecap="round" d="M21 21l-4.35-4.35" />
            </svg>
            <input
              type="text"
              value={chatSearch}
              onChange={(e) => setChatSearch(e.target.value)}
              placeholder="Buscar por nome, empresa ou telefone…"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 py-1.5 pl-8 pr-7 text-[12px] text-zinc-700 outline-none placeholder:text-zinc-400 focus:border-zinc-300 focus:bg-white"
            />
            {chatSearch && (
              <button
                type="button"
                onClick={() => setChatSearch("")}
                aria-label="Limpar busca"
                className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-200 hover:text-zinc-600"
              >
                <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>

        {!isAgent && (
          <div className="flex items-center gap-2 border-b border-zinc-100 px-4 py-1.5">
            <button
              type="button"
              onClick={() => void maxResponderTodos()}
              title="O MAX responde, um por vez, os clientes que mandaram a última mensagem nas últimas 23 horas"
              className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              🤖 MAX responder todos sem resposta
            </button>
            {maxTodos && <span role="status" className="text-[11.5px] text-zinc-600">{maxTodos}</span>}
          </div>
        )}

        {/* "Meu dia" — filtros rápidos com contagem */}
        <div className="flex flex-wrap gap-1.5 border-b border-zinc-100 px-4 py-2" role="tablist" aria-label="Filtro rápido">
          {([
            ["todos", "Todos", null, ""],
            ["esperando", "⏳ Esperando", contagem.esperando, "Clientes que mandaram a última mensagem — quem espera há mais tempo aparece primeiro"],
            ["retornos", "⏰ Retornos", contagem.retornos, "Lembretes de retorno de hoje e atrasados"],
            ["quentes", "🔥 Quentes", contagem.quentes, "Clientes marcados como quentes na ficha"],
          ] as const).map(([valor, rotulo, n, dica]) => {
            const ativo = filtroRapido === valor
            const alerta = valor !== "todos" && valor !== "quentes" && (n ?? 0) > 0
            return (
              <button
                key={valor}
                type="button"
                role="tab"
                aria-selected={ativo}
                title={dica || undefined}
                onClick={() => setFiltroRapido(valor)}
                className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                  ativo ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                }`}
              >
                {rotulo}
                {n !== null && (
                  <span className={`rounded-full px-1.5 text-[10px] font-bold ${
                    ativo ? "bg-white/20 text-white" : alerta ? "bg-red-500 text-white" : "bg-zinc-100 text-zinc-500"
                  }`}>{n}</span>
                )}
              </button>
            )
          })}
        </div>

        {/* Agent filter (admins only) */}
        {!isAgent && (
          <div className="border-b border-zinc-100 px-4 py-2.5">
            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Filtrar por agente
            </label>
            <select
              value={agentFilter}
              onChange={(e) => setAgentFilter(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[12px] text-zinc-700 outline-none focus:border-zinc-300"
            >
              <option value="all">Todos os agentes</option>
              <option value="unassigned">Sem agente</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </div>
        )}

        {/* Contact list */}
        <nav className="flex-1 overflow-y-auto">
          {(archivedCount > 0 || showArchivedChats) && (
            <button
              type="button"
              onClick={() => setShowArchivedChats((v) => !v)}
              className="flex w-full items-center gap-2 border-b border-zinc-100 px-4 py-2.5 text-left text-[12px] font-medium text-zinc-500 hover:bg-zinc-50"
            >
              <span>📁</span> {showArchivedChats ? "Voltar às conversas" : `Arquivadas (${archivedCount})`}
            </button>
          )}
          {filtroRapido === "retornos" && (
            <PainelRetornos
              lembretes={lembretes}
              agora={agora}
              onAbrir={abrirContato}
              onConcluir={(id) => void mexerLembrete(id, "concluir")}
              onAdiar={(id) => void mexerLembrete(id, "adiar")}
            />
          )}
          {filtroRapido !== "retornos" && listaFinal.length === 0 && (
            <p className="px-4 py-6 text-center text-[12px] text-zinc-400">
              {filtroRapido === "esperando" ? "Ninguém esperando resposta. 🎉"
                : filtroRapido === "quentes" ? "Nenhum cliente marcado como quente. Marque na Ficha (🏷️)."
                : "Nenhum contato"}
            </p>
          )}
          {filtroRapido !== "retornos" && listaFinal.map((c) => {
            const last = c.messages.at(-1)
            const isUnread = unreadIds.has(c.id)
            const desde = esperandoDesde(c)
            const minEsperando = desde !== null ? Math.max(0, Math.floor((agora - desde) / 60_000)) : null
            const retorno = retornoPorContato.get(c.id)
            const retornoHoje = retorno ? venceAteHoje(retorno.dueAt, agora) : false
            return (
              <button
                key={c.id}
                onClick={() => setActiveId(c.id)}
                className={`flex w-full items-start gap-3 border-b border-zinc-50 px-4 py-3 text-left transition-colors hover:bg-zinc-50 ${activeId === c.id ? "bg-zinc-50" : ""}`}
              >
                <Avatar name={c.name} photoUrl={c.profilePhotoUrl} size="h-9 w-9" fallback="bg-zinc-200 text-zinc-600 text-[13px] font-semibold" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {c.temperature && TEMP_META[c.temperature] && (
                      <span className="flex-shrink-0 text-[11px]" title={`Cliente ${TEMP_META[c.temperature].label.toLowerCase()}`}>{TEMP_META[c.temperature].icon}</span>
                    )}
                    <span className={`truncate text-[13px] ${isUnread ? "font-bold text-zinc-900" : "font-medium text-zinc-800"}`}>{c.name}</span>
                    {(c.tags ?? []).slice(0, 3).map((t) => (
                      <span key={t.id} className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: t.color }} title={t.name} />
                    ))}
                    <StatusBadge status={c.chatStatus} />
                  </div>
                  {/* Última mensagem + tempo esperando + ⏰ na MESMA linha — o nome
                      do cliente fica inteiro na linha de cima. */}
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <p className={`min-w-0 flex-1 truncate text-[11px] ${isUnread ? "font-semibold text-zinc-700" : "text-zinc-400"}`}>
                      {last ? (last.mediaType && !last.body ? "📎 Mídia" : last.body.slice(0, 40)) : "Sem mensagens"}
                    </p>
                    {retornoHoje && (
                      <span className="flex-shrink-0 text-[11px]" title={`Retorno marcado${retorno?.note ? `: ${retorno.note}` : ""}`}>⏰</span>
                    )}
                    {minEsperando !== null && (!isAgent || c.assignedUserId === currentUserId) && (
                      <span
                        className={`flex-shrink-0 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          minEsperando >= 60 ? "bg-red-50 text-red-600"
                          : minEsperando >= 15 ? "bg-amber-50 text-amber-700"
                          : "bg-zinc-100 text-zinc-500"
                        }`}
                        title="Tempo desde a última mensagem do cliente sem resposta"
                      >
                        ⏳ {minEsperando < 60 ? `${minEsperando} min` : minEsperando < 1440 ? `${Math.floor(minEsperando / 60)} h` : `${Math.floor(minEsperando / 1440)} d`}
                      </span>
                    )}
                  </div>
                </div>
                {isUnread && (
                  <span className="mt-1 h-2.5 w-2.5 flex-shrink-0 rounded-full bg-emerald-500" title="Mensagem não lida" />
                )}
              </button>
            )
          })}

          {/* ── Histórico antigo (fora da janela de 7 dias) ── */}
          {chatSearch.trim().length >= 3 && (() => {
            const jaNaLista = new Set(contacts.map((c) => c.id))
            const antigos = oldResults.filter((r) => !jaNaLista.has(r.id))
            if (searchingOld && antigos.length === 0) {
              return <p className="px-4 py-3 text-center text-[11px] text-zinc-400">Procurando no histórico…</p>
            }
            if (antigos.length === 0) return null
            return (
              <>
                <p className="border-y border-zinc-100 bg-zinc-50 px-4 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Conversas antigas ({antigos.length})
                </p>
                {antigos.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    // Navegação de página inteira de propósito: é o servidor que monta a
                    // conversa com o histórico completo a partir do ?contact=.
                    onClick={() => { window.location.href = `/admin/chats?contact=${r.id}` }}
                    className="flex w-full items-start gap-3 border-b border-zinc-50 px-4 py-3 text-left transition-colors hover:bg-zinc-50"
                  >
                    <Avatar name={r.name} photoUrl={null} size="h-9 w-9" fallback="bg-zinc-200 text-zinc-500 text-[13px] font-semibold" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-[13px] font-medium text-zinc-700">{r.name}</p>
                        <span className="shrink-0 text-[10px] text-zinc-400">
                          {new Date(r.lastAt).toLocaleDateString("pt-BR")}
                        </span>
                      </div>
                      <p className="truncate text-[11.5px] text-zinc-400">
                        {r.empresa ? `${r.empresa} · ` : ""}{r.lastBody || r.whatsappId}
                      </p>
                    </div>
                  </button>
                ))}
              </>
            )
          })()}
        </nav>
      </aside>

      {/* ─── Chat area ───────────────────────────────────────────────────── */}
      <main className={`${activeId ? "flex" : "hidden"} flex-1 flex-col overflow-hidden md:flex`}>
        {activeContact ? (
          <>
            {/* Header */}
            <header className="flex items-center justify-between gap-2 border-b border-zinc-100 bg-white px-4 py-3.5 shadow-sm shadow-zinc-100/60 md:px-6">
              {/* min-w-0 = o nome do cliente ENCOLHE. Sem isso ele empurrava os
                  botões da direita pra fora da tela no celular, e o menu "..."
                  (onde vive Transferir conversa) era cortado — a vendedora não
                  conseguia transferir pelo telefone. */}
              <div className="flex min-w-0 flex-1 items-center gap-2 md:gap-3">
                {/* Voltar — só no celular */}
                <button
                  type="button"
                  onClick={() => setActiveId(null)}
                  aria-label="Voltar"
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 md:hidden"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <Avatar name={activeContact.name} photoUrl={activeContact.profilePhotoUrl} size="h-9 w-9" fallback="bg-zinc-200 text-zinc-600 text-sm font-semibold" />
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[14px] font-semibold text-zinc-900">
                    {activeContact.temperature && TEMP_META[activeContact.temperature] && (
                      <span title={`Cliente ${TEMP_META[activeContact.temperature].label.toLowerCase()}`}>{TEMP_META[activeContact.temperature].icon}</span>
                    )}
                    <span className="truncate">{activeContact.name}</span>
                    {activeContact.optOutAt && (
                      <span className="flex-shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[9.5px] font-bold text-zinc-500" title="O cliente pediu para não receber ofertas — fica fora das transmissões. A conversa normal continua.">
                        🚫 Sem ofertas
                      </span>
                    )}
                    {(activeContact.tags ?? []).map((t) => (
                      <span
                        key={t.id}
                        className="flex-shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-bold text-white"
                        style={{ backgroundColor: t.color }}
                      >
                        {t.name}
                      </span>
                    ))}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    {activeContact.whatsappId.replace("@s.whatsapp.net", "")}
                    {activeContact.assignedUserId && (
                      <span className="ml-1.5 text-zinc-300">·</span>
                    )}
                    {activeContact.assignedUserId && (
                      <span className="ml-1.5 text-emerald-600">
                        {agents.find((a) => a.id === activeContact.assignedUserId)?.name ?? "Agente"}
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex flex-shrink-0 items-center gap-1.5 md:gap-2">
                <button
                  type="button"
                  onClick={() => void openCrm()}
                  title="Ficha do cliente: etiquetas, termômetro e notas"
                  className="flex h-8 flex-shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-[12px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50"
                >
                  🏷️ <span className="hidden sm:inline">Ficha</span>
                </button>
                {!isAgent && (
                  <button
                    type="button"
                    onClick={() => void pedirRespostaDoMax(activeContact.id)}
                    disabled={maxPedido === "enviando"}
                    title={maxPedido && maxPedido !== "enviando" && maxPedido !== "ok" ? maxPedido : "Pedir ao MAX para responder agora o cliente que ficou sem resposta"}
                    aria-label="MAX responder agora"
                    className={`flex h-8 flex-shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors disabled:opacity-60 ${maxPedido === "ok" ? "border-emerald-300 bg-emerald-50 text-emerald-700" : maxPedido && maxPedido !== "enviando" ? "border-red-200 bg-red-50 text-red-700" : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"}`}
                  >
                    🤖 <span className="hidden lg:inline">{maxPedido === "enviando" ? "Pedindo…" : maxPedido === "ok" ? "MAX vai responder" : maxPedido ? "Não deu" : "MAX responder"}</span>
                  </button>
                )}
                {(isOwner || !isAgent) && (
                  <button
                    type="button"
                    onClick={() => { setErroLembrete(null); setLembreteModal({}) }}
                    title="Lembrar de retornar para este cliente"
                    aria-label="Lembrar de retornar"
                    className="relative flex h-8 flex-shrink-0 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-[12px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50"
                  >
                    ⏰ <span className="hidden lg:inline">Retorno</span>
                    {lembretes.some((l) => l.contact.id === activeContact.id) && (
                      <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white" />
                    )}
                  </button>
                )}
                {/* A etiqueta de status some no celular: ela é informativa e
                    estava roubando o espaço de botão que a pessoa precisa
                    tocar. O status já aparece na lista de conversas. */}
                <span className="hidden sm:inline">
                  <StatusBadge status={activeContact.chatStatus} />
                </span>

                <button
                  type="button"
                  onClick={() => {
                    if (buscaAberta) { fecharBusca(); return }
                    setBuscaAberta(true)
                    setTimeout(() => buscaInputRef.current?.focus(), 0)
                  }}
                  title="Buscar nesta conversa"
                  aria-label="Buscar nesta conversa"
                  aria-pressed={buscaAberta}
                  className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border transition-colors ${buscaAberta ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-50 hover:text-zinc-700"}`}
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
                    <circle cx="11" cy="11" r="7" />
                    <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
                  </svg>
                </button>

                {/* Ação primária — uma só, depende do contexto.
                    isOwner + IN_SERVICE → Encerrar (verde, ação mais comum)
                    !isOwner + AGENT     → Assumir (preto, alto contraste)
                    !isOwner + ADMIN     → sem botão (admin ve tudo mas nao
                                           pode assumir — usa Transferir se
                                           precisar puxar pra alguem). */}
                {isOwner && activeContact.chatStatus === "IN_SERVICE" && (
                  <button
                    type="button"
                    onClick={() => void handleEndService()}
                    disabled={ending}
                    title="Encerrar e pedir nota ao cliente"
                    className="flex-shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-[12.5px] font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50 md:px-3.5"
                  >
                    {ending ? "Encerrando..." : (
                      <>
                        Encerrar<span className="hidden md:inline"> atendimento</span>
                      </>
                    )}
                  </button>
                )}
                {!isOwner && isAgent && (
                  <button
                    type="button"
                    onClick={() => void handleTakeOver()}
                    disabled={taking}
                    className="flex-shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 md:px-3.5"
                  >
                    {taking ? "Assumindo..." : (
                      <>
                        Assumir<span className="hidden md:inline"> atendimento</span>
                      </>
                    )}
                  </button>
                )}

                {/* Menu "..." — agrupa acoes secundarias. Agente ve so
                    'Transferir conversa' (quando e dono). Admin ve tudo:
                    Transferir + Liberar + Apagar. */}
                {(!isAgent || isOwner) && (
                  <div ref={headerMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setShowHeaderMenu((v) => !v)}
                      title="Mais ações"
                      aria-haspopup="menu"
                      aria-expanded={showHeaderMenu}
                      className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-700"
                    >
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                        <circle cx="5" cy="12" r="1.6" />
                        <circle cx="12" cy="12" r="1.6" />
                        <circle cx="19" cy="12" r="1.6" />
                      </svg>
                    </button>

                    {showHeaderMenu && (
                      <div
                        role="menu"
                        className="absolute right-0 top-9 z-20 w-56 overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg shadow-zinc-200/40"
                      >
                        <button
                          type="button"
                          onClick={() => { setShowHeaderMenu(false); if (activeContact) void toggleArchiveContact(activeContact.id, !activeContact.archived) }}
                          role="menuitem"
                          className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-[13px] text-zinc-700 transition-colors hover:bg-zinc-50"
                        >
                          <svg viewBox="0 0 24 24" className="h-4 w-4 text-zinc-400" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M20 13v6a2 2 0 01-2 2H6a2 2 0 01-2-2v-6M4 5h16a1 1 0 011 1v2a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1z" />
                          </svg>
                          {activeContact?.archived ? "Desarquivar conversa" : "Arquivar conversa"}
                        </button>
                        <div className="my-0.5 h-px bg-zinc-100" />
                        <button
                          type="button"
                          onClick={() => { setShowHeaderMenu(false); setShowTransfer(true) }}
                          role="menuitem"
                          className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-[13px] text-zinc-700 transition-colors hover:bg-zinc-50"
                        >
                          <svg viewBox="0 0 24 24" className="h-4 w-4 text-zinc-400" fill="none" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7h12m0 0l-4-4m4 4l-4 4m-4 6H4m0 0l4 4m-4-4l4-4" />
                          </svg>
                          Transferir conversa
                        </button>
                        {!isAgent && (
                          <>
                            <div className="my-0.5 h-px bg-zinc-100" />
                            <button
                              type="button"
                              onClick={() => { setShowHeaderMenu(false); void handleRelease() }}
                              disabled={releasing}
                              role="menuitem"
                              className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-[13px] text-amber-700 transition-colors hover:bg-amber-50 disabled:opacity-50"
                              title="Remove atribuicao e devolve o cliente pra URA"
                            >
                              <svg viewBox="0 0 24 24" className="h-4 w-4 text-amber-500" fill="none" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                              </svg>
                              {releasing ? "Liberando…" : "Liberar contato (voltar pra URA)"}
                            </button>
                            <div className="my-0.5 h-px bg-zinc-100" />
                            <button
                              type="button"
                              onClick={() => { setShowHeaderMenu(false); setConfirmDelete(true) }}
                              role="menuitem"
                              className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-[13px] text-red-600 transition-colors hover:bg-red-50"
                            >
                              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                              Apagar conversa
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </header>

            {buscaAberta && (
              <div className="flex items-center gap-2 border-b border-zinc-100 bg-zinc-50 px-4 py-2 md:px-6">
                <input
                  ref={buscaInputRef}
                  value={termoBusca}
                  onChange={(e) => { setTermoBusca(e.target.value); setIndiceBusca(0); setJaNavegou(false) }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") { fecharBusca(); return }
                    if (e.key === "Enter") {
                      e.preventDefault()
                      // Enter = próximo achado (mais antigo); Shift+Enter volta.
                      irParaAchado(e.shiftKey ? indiceBusca - 1 : (jaNavegou ? indiceBusca + 1 : indiceBusca))
                    }
                  }}
                  placeholder="Buscar nesta conversa… (ex.: boleto, orçamento)"
                  className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-[13px] text-zinc-800 outline-none focus:border-zinc-400"
                />
                <span className="flex-shrink-0 text-[12px] tabular-nums text-zinc-500">
                  {!normalizarTermo(termoBusca) ? "" : achadosBusca.length === 0 ? "Nada encontrado" : `${indiceBusca + 1} de ${achadosBusca.length}`}
                </span>
                <button
                  type="button"
                  onClick={() => irParaAchado(indiceBusca + 1)}
                  disabled={achadosBusca.length === 0}
                  title="Mais antiga (Enter)"
                  aria-label="Achado mais antigo"
                  className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200 disabled:opacity-30"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" /></svg>
                </button>
                <button
                  type="button"
                  onClick={() => irParaAchado(indiceBusca - 1)}
                  disabled={achadosBusca.length === 0}
                  title="Mais recente (Shift+Enter)"
                  aria-label="Achado mais recente"
                  className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200 disabled:opacity-30"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
                </button>
                <button
                  type="button"
                  onClick={fecharBusca}
                  title="Fechar busca (Esc)"
                  aria-label="Fechar busca"
                  className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-200"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </div>
            )}

            {/* Sem aviso de "janela de 24h": isso é regra só da API oficial da
                Meta. Pelo Z-API o WhatsApp entrega normalmente (retirado a
                pedido da FRT em 31/10/2026). */}

            {/* Messages */}
            <section className="flex-1 overflow-y-auto px-6 py-4 space-y-1">
              {messageGroups.map((group) => (
                <div key={group.dateLabel}>
                  <div className="my-4 flex items-center gap-3">
                    <div className="h-px flex-1 bg-zinc-100" />
                    <span className="text-[10px] font-medium uppercase tracking-widest text-zinc-300">{group.dateLabel}</span>
                    <div className="h-px flex-1 bg-zinc-100" />
                  </div>
                  {groupChatAlbums(group.messages).map((item) => {
                    if (item.kind === "album") {
                      return (
                        <div
                          key={item.msgs[0].id}
                          data-album-ids={item.msgs.map((m) => m.id).join(" ")}
                          className={`rounded-2xl ${item.msgs.some((m) => m.id === flashMsgId) ? "ring-2 ring-amber-400" : ""}`}
                        >
                          <AlbumBubble msgs={item.msgs} isOut={item.msgs[0].direction === "OUTBOUND"} />
                        </div>
                      )
                    }
                    const msg = item.msg
                    const isOut = msg.direction === "OUTBOUND"
                    // Só dá pra editar texto puro (sem mídia), já enviado, e
                    // só o próprio autor (admin pode editar qualquer uma).
                    // NÃO depende de isOwner: admin edita mensagem que ele
                    // mesmo mandou mesmo em contato que não é "dele".
                    const canEdit = isOut && !msg.mediaUrl
                      && (!isAgent || msg.agentId === currentUserId)
                    const canDelete = isOut && msg.body !== "🚫 Mensagem apagada"
                      && (!isAgent || msg.agentId === currentUserId)
                    const isEditingThis = editingMsgId === msg.id
                    const hasReaction = msg.myReaction || msg.theirReaction
                    return (
                      <div key={msg.id} id={`msg-${msg.id}`} className={`group flex ${isOut ? "justify-end" : "justify-start"} ${hasReaction ? "mb-4" : "mb-1"}`}>
                        <div className={`relative max-w-[68%] rounded-2xl px-3 py-2.5 shadow-sm transition-shadow ${flashMsgId === msg.id ? "ring-2 ring-amber-400" : ""} ${isOut ? "rounded-tr-sm bg-[#dcf8c6] text-zinc-800" : "rounded-tl-sm border border-zinc-100 bg-white text-zinc-800"}`}>
                          {msg.viaAtendente && (
                            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-[#002d6b]">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src="/max/static/01-aceno.webp" alt="" className="h-5 w-5 object-contain" />
                              MAX
                            </div>
                          )}
                          {hasReaction && (
                            <div className={`absolute -bottom-3.5 flex items-center gap-0.5 rounded-full border border-zinc-100 bg-white px-1.5 py-0.5 text-[11px] shadow-sm ${isOut ? "right-2" : "left-2"}`}>
                              {msg.theirReaction && <span title="Reação do cliente">{msg.theirReaction}</span>}
                              {msg.myReaction && <span title="Sua reação">{msg.myReaction}</span>}
                            </div>
                          )}
                          {reactionPickerMsgId === msg.id && (
                            <>
                              <button
                                type="button"
                                aria-label="Fechar seletor de reação"
                                className="fixed inset-0 z-40 cursor-default"
                                onClick={() => setReactionPickerMsgId(null)}
                              />
                              <div className={`absolute -top-11 z-50 flex items-center gap-0.5 rounded-full border border-zinc-100 bg-white px-1.5 py-1 shadow-lg ${isOut ? "right-0" : "left-0"}`}>
                                {QUICK_EMOJIS.map((emoji) => (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => void reactMsg(msg.id, emoji)}
                                    className={`flex h-7 w-7 items-center justify-center rounded-full text-[16px] transition-transform hover:scale-125 ${msg.myReaction === emoji ? "bg-emerald-100" : ""}`}
                                  >
                                    {emoji}
                                  </button>
                                ))}
                              </div>
                            </>
                          )}
                          {isEditingThis ? (
                            <div className="min-w-[220px] space-y-1.5">
                              <textarea
                                value={editingText}
                                onChange={(e) => setEditingText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void saveEdit(msg.id) }
                                  if (e.key === "Escape") cancelEdit()
                                }}
                                rows={2}
                                autoFocus
                                className="w-full resize-none rounded-lg border border-emerald-300 bg-white px-2 py-1.5 text-[13px] text-zinc-800 outline-none"
                              />
                              <div className="flex justify-end gap-2">
                                <button type="button" onClick={cancelEdit} className="text-[11px] font-medium text-zinc-500 hover:text-zinc-700">Cancelar</button>
                                <button
                                  type="button"
                                  onClick={() => void saveEdit(msg.id)}
                                  disabled={savingEdit || !editingText.trim()}
                                  className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 disabled:opacity-50"
                                >
                                  {savingEdit ? "Salvando…" : "Salvar"}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              {msg.quotedBody && (
                                <button
                                  type="button"
                                  onClick={() => msg.quotedMsgId && jumpToMessage(msg.quotedMsgId)}
                                  title="Ver a mensagem original"
                                  className={`mb-1.5 block w-full cursor-pointer rounded-lg border-l-4 border-emerald-500 px-2 py-1.5 text-left hover:brightness-95 ${isOut ? "bg-emerald-50/70" : "bg-zinc-50"}`}
                                >
                                  <p className="text-[11px] font-semibold text-emerald-700">{msg.quotedSender}</p>
                                  <p className="line-clamp-2 whitespace-pre-wrap break-words text-[12px] text-zinc-500">{msg.quotedBody}</p>
                                </button>
                              )}
                              {msg.mediaUrl && msg.mediaType ? (
                                <MediaBubble mediaUrl={msg.mediaUrl} mediaType={msg.mediaType} body={msg.body} />
                              ) : msg.body.startsWith("👤") ? (
                                <SharedContactBody body={msg.body} />
                              ) : (
                                <p translate="no" className="whitespace-pre-wrap break-words px-1 text-[13px] leading-relaxed">
                                  {buscaAberta ? <TextoRealcado texto={msg.body} termo={termoBusca} /> : msg.body}
                                </p>
                              )}
                            </>
                          )}
                          {!isEditingThis && (
                            <div className={`mt-1 flex items-center gap-1 px-1 ${isOut ? "justify-end" : "justify-start"}`}>
                              {isOwner && (
                                <button
                                  type="button"
                                  onClick={() => setReplyingTo(msg)}
                                  title="Responder"
                                  aria-label="Responder"
                                  className="-m-1.5 mr-0.5 flex items-center gap-0.5 rounded-md p-1.5 text-zinc-500 opacity-80 transition-opacity hover:bg-black/5 hover:text-zinc-700 hover:opacity-100"
                                >
                                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 17l-5-5 5-5M4 12h11a5 5 0 015 5v2" />
                                  </svg>
                                </button>
                              )}
                              {isOwner && msg.whatsappKeyId && (
                                <button
                                  type="button"
                                  onClick={() => setReactionPickerMsgId(reactionPickerMsgId === msg.id ? null : msg.id)}
                                  disabled={reactingMsgId === msg.id}
                                  title="Reagir"
                                  aria-label="Reagir"
                                  className="-m-1.5 mr-0.5 flex items-center gap-0.5 rounded-md p-1.5 text-zinc-500 opacity-80 transition-opacity hover:bg-black/5 hover:text-zinc-700 hover:opacity-100 disabled:opacity-40"
                                >
                                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2}>
                                    <circle cx="12" cy="12" r="10" />
                                    <path strokeLinecap="round" d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
                                  </svg>
                                </button>
                              )}
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => startEdit(msg)}
                                  title="Editar mensagem"
                                  aria-label="Editar mensagem"
                                  className="-m-1.5 mr-0.5 flex items-center gap-0.5 rounded-md p-1.5 text-zinc-500 opacity-80 transition-opacity hover:bg-black/5 hover:text-zinc-700 hover:opacity-100"
                                >
                                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                  </svg>
                                </button>
                              )}
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => void deleteMsg(msg.id)}
                                  disabled={deletingMsgId === msg.id}
                                  title="Apagar mensagem"
                                  aria-label="Apagar mensagem"
                                  className="-m-1.5 mr-0.5 flex items-center gap-0.5 rounded-md p-1.5 text-zinc-500 opacity-80 transition-opacity hover:bg-black/5 hover:text-red-600 hover:opacity-100 disabled:opacity-40"
                                >
                                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 flex-shrink-0" fill="none" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 7h12M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m2 0v13a2 2 0 01-2 2H8a2 2 0 01-2-2V7h12z" />
                                  </svg>
                                </button>
                              )}
                              <span className="text-[10px] text-zinc-400">{formatTime(msg.createdAt)}</span>
                              {isOut && <MessageStatusIcon status={msg.status} />}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ))}
              <div ref={messagesEndRef} />
            </section>

            {/* Read-only footer / owned footer */}
            <footer className="relative flex items-center gap-2 border-t border-zinc-100 bg-white px-4 py-3">
              {(isOwner || !isAgent) && aiOpen && (
                <div className="absolute bottom-full left-0 right-0 border-t-2 border-violet-500 bg-violet-50 px-4 py-3">
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className="text-[14px]">✨</span>
                    <span className="text-[12px] font-bold text-violet-800">Copiloto FRT — sugestão de resposta</span>
                    <span className="hidden text-[10.5px] text-violet-500 sm:inline">baseada na conversa + ficha + conhecimento FRT</span>
                    <button
                      type="button"
                      onClick={() => { setAiOpen(false); setAiSuggestion(""); setAiError(null) }}
                      aria-label="Fechar Copiloto"
                      className="ml-auto flex h-6 w-6 items-center justify-center rounded-full text-violet-400 hover:bg-violet-100 hover:text-violet-700"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                  {aiPasso && (
                    <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-violet-200 bg-white px-3 py-2 text-[12px] text-zinc-700">
                      <span className="font-bold text-violet-800">🧭 Próximo passo:</span>
                      <span className="min-w-0 flex-1">{aiPasso.passo}</span>
                      {(isOwner || !isAgent) && (
                        <button
                          type="button"
                          onClick={() => { setErroLembrete(null); setLembreteModal({ nota: aiPasso.passo, dias: aiPasso.retornoDias }) }}
                          className="shrink-0 rounded-lg border border-violet-200 bg-violet-50 px-2.5 py-1 text-[11.5px] font-semibold text-violet-700 hover:bg-violet-100"
                        >
                          ⏰ {aiPasso.retornoDias === null ? "Criar lembrete" : aiPasso.retornoDias === 0 ? "Lembrar hoje" : `Lembrar em ${aiPasso.retornoDias} dia${aiPasso.retornoDias === 1 ? "" : "s"}`}
                        </button>
                      )}
                    </div>
                  )}
                  {aiLoading ? (
                    <p className="rounded-xl border border-violet-200 bg-white px-3 py-3 text-[12.5px] text-violet-600">
                      ✨ Analisando a conversa e escrevendo uma sugestão…
                    </p>
                  ) : aiError ? (
                    <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[12.5px] text-red-700">{aiError}</p>
                  ) : aiSuggestion ? (
                    <>
                      <div className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-xl border border-violet-200 bg-white px-3 py-2.5 text-[12.5px] leading-relaxed text-zinc-700">
                        {aiSuggestion}
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        {isOwner ? (
                          <button
                            type="button"
                            onClick={() => { setInputValue(aiSuggestion); setAiOpen(false); setAiSuggestion("") }}
                            className="rounded-lg bg-violet-600 px-3.5 py-1.5 text-[12px] font-bold text-white hover:bg-violet-700"
                          >
                            ✓ Usar resposta
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(aiSuggestion)
                                .then(() => alert("Sugestão copiada! Cole onde precisar."))
                                .catch(() => alert("Não foi possível copiar — selecione o texto e copie manualmente."))
                            }}
                            className="rounded-lg bg-violet-600 px-3.5 py-1.5 text-[12px] font-bold text-white hover:bg-violet-700"
                          >
                            ⧉ Copiar texto
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void askCopilot()}
                          className="rounded-lg border border-violet-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-violet-700 hover:bg-violet-100"
                        >
                          ↻ Gerar outra
                        </button>
                        <span className="ml-auto hidden text-[10px] text-violet-500 sm:inline">Revise antes de enviar — a IA nunca envia sozinha</span>
                      </div>
                    </>
                  ) : null}
                </div>
              )}
              {isOwner && replyingTo && (
                <div className="absolute bottom-full left-0 right-0 flex items-start gap-2 border-t border-zinc-100 bg-zinc-50 px-4 py-2">
                  <div className="min-w-0 flex-1 rounded-lg border-l-4 border-emerald-500 bg-white px-2 py-1.5">
                    <p className="text-[11px] font-semibold text-emerald-700">
                      Respondendo {replyingTo.direction === "INBOUND" ? "o cliente" : "você"}
                    </p>
                    <p className="line-clamp-2 whitespace-pre-wrap break-words text-[12px] text-zinc-500">
                      {replyingTo.body?.trim()
                        || (replyingTo.mediaType === "image/webp" ? "🧩 Figurinha"
                          : replyingTo.mediaType?.startsWith("image/") ? "🖼️ Imagem"
                          : replyingTo.mediaType?.startsWith("audio/") ? "🎤 Áudio"
                          : replyingTo.mediaType?.startsWith("video/") ? "🎬 Vídeo"
                          : replyingTo.mediaType ? "📎 Arquivo" : "")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    aria-label="Cancelar resposta"
                    className="mt-1 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-200 hover:text-zinc-600"
                  >
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              )}
              {/* Modo gravação: substitui input + clipe + emoji */}
              {isOwner && isRecording && (
                <div className="flex w-full items-center gap-3 rounded-full border border-red-200 bg-red-50 px-4 py-2.5">
                  <span className="relative inline-flex h-3 w-3">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-70" />
                    <span className="relative inline-flex h-3 w-3 rounded-full bg-red-500" />
                  </span>
                  <span className="flex-1 text-[13px] font-medium text-red-700">
                    Gravando... {Math.floor(recordingSec / 60).toString().padStart(2, "0")}:{(recordingSec % 60).toString().padStart(2, "0")}
                  </span>
                  <button
                    type="button"
                    onClick={cancelRecording}
                    title="Cancelar"
                    className="rounded-full px-3 py-1 text-[12px] font-medium text-red-700 hover:bg-red-100"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={stopRecording}
                    title="Parar e ouvir antes de enviar"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-red-600 text-white shadow hover:bg-red-700"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                      <rect x="6" y="6" width="12" height="12" rx="2" />
                    </svg>
                  </button>
                </div>
              )}
              {/* Modo preview: áudio gravado, antes de enviar */}
              {isOwner && !isRecording && recordedBlob && (
                <div className="flex w-full items-center gap-3 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2">
                  <audio src={recordedBlob.url} controls className="h-8 flex-1" />
                  <button
                    type="button"
                    onClick={cancelRecording}
                    title="Descartar"
                    className="rounded-full px-3 py-1 text-[12px] font-medium text-zinc-600 hover:bg-zinc-100"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    onClick={() => void sendAudio()}
                    disabled={isUploading}
                    title="Enviar áudio"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white shadow hover:bg-emerald-600 disabled:opacity-50"
                  >
                    {isUploading ? (
                      <svg viewBox="0 0 24 24" className="h-4 w-4 animate-spin" fill="none" stroke="currentColor" strokeWidth={2}>
                        <circle cx="12" cy="12" r="10" strokeDasharray="32" strokeDashoffset="8" strokeLinecap="round" />
                      </svg>
                    ) : (
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                      </svg>
                    )}
                  </button>
                </div>
              )}
              {/* Modo normal */}
              {isOwner && !isRecording && !recordedBlob && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    accept="image/*,video/*,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? [])
                      e.target.value = "" // permite escolher os mesmos arquivos de novo
                      if (files.length === 1) void sendFile(files[0])
                      else if (files.length > 1) void sendFiles(files)
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading || isSending}
                    title="Anexar arquivos (foto, vídeo, documento) — pode selecionar vários"
                    className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {isUploading ? (
                      <svg viewBox="0 0 24 24" className="h-4 w-4 animate-spin" fill="none" stroke="currentColor" strokeWidth={2}>
                        <circle cx="12" cy="12" r="10" strokeDasharray="32" strokeDashoffset="8" strokeLinecap="round" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
                      </svg>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowEmojis((v) => !v)}
                    title="Emojis"
                    className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-700"
                  >
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}>
                      <circle cx="12" cy="12" r="10" />
                      <path strokeLinecap="round" d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
                    </svg>
                  </button>
                  {showEmojis && (
                    <EmojiPicker
                      onPick={(e) => setInputValue((v) => v + e)}
                      onClose={() => setShowEmojis(false)}
                    />
                  )}
                  {activeContact && <EnviarModelo contactId={activeContact.id} nomeCliente={activeContact.name} foraDaJanela={foraDaJanela} />}
                  <button
                    type="button"
                    onClick={() => setShowTemplates((v) => !v)}
                    disabled={sendingTemplateId !== null}
                    title="Respostas rápidas"
                    className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-700 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {sendingTemplateId ? (
                      <svg viewBox="0 0 24 24" className="h-4 w-4 animate-spin" fill="none" stroke="currentColor" strokeWidth={2}>
                        <circle cx="12" cy="12" r="10" strokeDasharray="32" strokeDashoffset="8" strokeLinecap="round" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void askCopilot()}
                    disabled={aiLoading}
                    title="Copiloto (IA): sugerir resposta"
                    className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-violet-600 text-[16px] text-white shadow transition-colors hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {aiLoading ? (
                      <svg viewBox="0 0 24 24" className="h-4 w-4 animate-spin" fill="none" stroke="currentColor" strokeWidth={2}>
                        <circle cx="12" cy="12" r="10" strokeDasharray="32" strokeDashoffset="8" strokeLinecap="round" />
                      </svg>
                    ) : (
                      "✨"
                    )}
                  </button>
                  {slashAtivo && (
                    <div className="absolute bottom-14 left-2 right-2 z-50 max-h-72 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-1.5 shadow-2xl sm:right-auto sm:w-96" role="listbox" aria-label="Respostas rápidas">
                      <p className="px-2 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                        Respostas rápidas · ↑↓ escolher · Enter usar · Esc fechar
                      </p>
                      {slashResultados.length === 0 ? (
                        <p className="px-2 py-3 text-center text-[12px] text-zinc-400">
                          {templates.length === 0 ? "Nenhuma resposta rápida cadastrada ainda." : "Nenhuma resposta com esse nome."}
                        </p>
                      ) : slashResultados.map((t, i) => (
                        <button
                          key={t.id}
                          type="button"
                          role="option"
                          aria-selected={i === slashIndice}
                          onMouseDown={(e) => { e.preventDefault(); usarResposta(t) }}
                          onMouseEnter={() => setSlashIndice(i)}
                          className={`flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left ${i === slashIndice ? "bg-zinc-100" : "hover:bg-zinc-50"}`}
                        >
                          <span className="flex-shrink-0 text-[12px]">{t.mediaUrl ? "📎" : t.audioUrl ? "🎤" : "💬"}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-medium text-zinc-800">{t.name}</span>
                            {t.text && <span className="block truncate text-[11px] text-zinc-400">{t.text}</span>}
                          </span>
                          {(t.mediaUrl || t.audioUrl) && <span className="flex-shrink-0 text-[10px] font-semibold text-emerald-600">envia direto</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  {showTemplates && (
                    <QuickReplyPanel
                      templates={templates}
                      onSend={(id) => void sendTemplate(id)}
                      onClose={() => setShowTemplates(false)}
                      sendingId={sendingTemplateId}
                    />
                  )}
                  <input
                    type="text"
                    value={inputValue}
                    onChange={(e) => { setInputValue(e.target.value); setSlashIndice(0) }}
                    onKeyDown={(e) => {
                      // Atalho "/" das respostas rápidas: setas escolhem, Enter usa.
                      if (slashAtivo) {
                        if (e.key === "ArrowDown") { e.preventDefault(); setSlashIndice((i) => Math.min(i + 1, Math.max(0, slashResultados.length - 1))); return }
                        if (e.key === "ArrowUp") { e.preventDefault(); setSlashIndice((i) => Math.max(0, i - 1)); return }
                        if (e.key === "Escape") { e.preventDefault(); setInputValue(""); return }
                        if (e.key === "Enter" || e.key === "Tab") {
                          e.preventDefault()
                          const t = slashResultados[slashIndice]
                          if (t) usarResposta(t)
                          return
                        }
                      }
                      if (e.key === "Enter" && !e.shiftKey) void handleSend()
                    }}
                    onPaste={(e) => {
                      const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith("image/"))
                      const file = item?.getAsFile()
                      if (file) {
                        e.preventDefault()
                        void sendFile(file)
                      }
                    }}
                    placeholder={isUploading ? "Enviando arquivo..." : "Mensagem… (digite / para respostas rápidas)"}
                    disabled={isUploading}
                    className="flex-1 rounded-full border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm text-zinc-800 placeholder:text-zinc-400 outline-none focus:border-zinc-300 focus:bg-white disabled:opacity-60"
                  />
                  {/* Mic quando input vazio, send button quando tem texto */}
                  {inputValue.trim() === "" ? (
                    <button
                      type="button"
                      onClick={() => void startRecording()}
                      disabled={isUploading || isSending}
                      title="Gravar áudio"
                      className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md transition-all hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
                        <path d="M12 14a3 3 0 003-3V5a3 3 0 00-6 0v6a3 3 0 003 3z" />
                        <path d="M19 11a1 1 0 10-2 0 5 5 0 11-10 0 1 1 0 10-2 0 7 7 0 006 6.93V21a1 1 0 102 0v-3.07A7 7 0 0019 11z" />
                      </svg>
                    </button>
                  ) : (
                    <button
                      onClick={() => void handleSend()}
                      disabled={isSending || isUploading}
                      className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md transition-all hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                      </svg>
                    </button>
                  )}
                </>
              )}
              {/* Auditoria — quando não é dono do contato.
                  Agente: banner com botao Assumir.
                  Admin: banner so-leitura (admin nao pode assumir, so
                  transferir via menu "..."). */}
              {!isOwner && isAgent && (
                <div className="flex w-full items-center justify-center gap-3 rounded-xl border border-amber-200 bg-amber-50 py-3 px-4">
                  <svg viewBox="0 0 24 24" className="h-4 w-4 text-amber-600" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M5.07 19h13.86a2 2 0 001.74-3L13.74 4a2 2 0 00-3.48 0L3.34 16a2 2 0 001.73 3z" />
                  </svg>
                  <span className="flex-1 text-[12px] text-amber-700">
                    Você não está atendendo este cliente. Para responder, clique no botão.
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleTakeOver()}
                    disabled={taking}
                    className="rounded-lg bg-zinc-900 px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-zinc-700 disabled:opacity-50"
                  >
                    {taking ? "Assumindo..." : "Assumir / Reassumir"}
                  </button>
                </div>
              )}
              {!isOwner && !isAgent && (
                <div className="flex w-full items-center justify-center gap-3 rounded-xl border border-zinc-200 bg-zinc-50 py-3 px-4">
                  <svg viewBox="0 0 24 24" className="h-4 w-4 text-zinc-500" fill="none" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                  <span className="flex-1 text-[12px] text-zinc-500">
                    Modo supervisão (admin). Você vê a conversa mas não pode responder — use <b>&ldquo;…&rdquo;</b> pra transferir.
                  </span>
                  {/* Admin não responde, mas precisa poder TESTAR o Copiloto e
                      calibrar a base de conhecimento — a sugestão sai como
                      texto pra copiar (ou repassar pra vendedora). */}
                  <button
                    type="button"
                    onClick={() => void askCopilot()}
                    disabled={aiLoading}
                    title="Copiloto (IA): gerar sugestão de resposta (só pra você ver/copiar)"
                    className="flex flex-shrink-0 items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                  >
                    {aiLoading ? "✨ Gerando…" : "✨ Sugerir resposta"}
                  </button>
                </div>
              )}
            </footer>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-zinc-400 text-sm">
            <Mascote className="h-32 w-32 rounded-3xl" humor="dormindo" />
            <span>Selecione um contato para começar</span>
          </div>
        )}
      </main>

      {/* ─── Ficha do cliente: etiquetas + termômetro + notas ───────────── */}
      {showCrm && activeContact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setShowCrm(false)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-[15px] font-semibold text-zinc-900">🏷️ Ficha de {activeContact.name}</h2>

            <p className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Termômetro</p>
            <div className="flex gap-2">
              {Object.entries(TEMP_META).map(([key, meta]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCrmTemp(crmTemp === key ? null : key)}
                  className={`flex-1 rounded-xl border px-2 py-2 text-[12.5px] font-semibold transition-colors ${crmTemp === key ? "border-emerald-500 bg-emerald-50 text-emerald-800" : "border-zinc-200 text-zinc-600 hover:bg-zinc-50"}`}
                >
                  {meta.icon} {meta.label}
                </button>
              ))}
            </div>

            <p className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Etiquetas</p>
            <div className="flex flex-wrap gap-1.5">
              {allTags.length === 0 && <p className="text-[12px] text-zinc-400">Nenhuma etiqueta criada ainda — crie a primeira abaixo.</p>}
              {allTags.map((t) => {
                const on = crmTagIds.has(t.id)
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCrmTagIds((prev) => {
                      const next = new Set(prev)
                      if (next.has(t.id)) next.delete(t.id); else next.add(t.id)
                      return next
                    })}
                    className={`rounded-full px-3 py-1 text-[11.5px] font-semibold transition-all ${on ? "text-white shadow-sm" : "text-zinc-600 ring-1 ring-inset ring-zinc-200 hover:bg-zinc-50"}`}
                    style={on ? { backgroundColor: t.color } : {}}
                  >
                    {t.name}
                  </button>
                )
              })}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void createTag() } }}
                placeholder="Nova etiqueta…"
                maxLength={40}
                className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[12px] outline-none focus:border-zinc-300"
              />
              <div className="flex gap-1">
                {TAG_COLORS.map((cor) => (
                  <button
                    key={cor}
                    type="button"
                    onClick={() => setNewTagColor(cor)}
                    aria-label={`Cor ${cor}`}
                    className={`h-5 w-5 rounded-full transition-transform ${newTagColor === cor ? "scale-110 ring-2 ring-zinc-700 ring-offset-1" : ""}`}
                    style={{ backgroundColor: cor }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => void createTag()}
                disabled={!newTagName.trim()}
                className="rounded-lg bg-zinc-900 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-zinc-700 disabled:opacity-40"
              >
                Criar
              </button>
            </div>

            <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
              <input
                type="checkbox"
                checked={crmSemOfertas}
                onChange={(e) => setCrmSemOfertas(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-zinc-900"
              />
              <span>
                <span className="block text-[12.5px] font-medium text-zinc-900">🚫 Não recebe ofertas (fora das transmissões)</span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-zinc-500">
                  {activeContact.optOutAt
                    ? `Marcado em ${new Date(activeContact.optOutAt).toLocaleDateString("pt-BR")}. `
                    : ""}
                  Marca sozinho quando o cliente responde &quot;SAIR&quot; ou &quot;parar&quot;. A conversa normal continua.
                  Só desmarque se o próprio cliente pedir para voltar a receber.
                </span>
              </span>
            </label>

            {!isAgent && (
              <label className="mt-2 flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={crmExcluir}
                  onChange={(e) => setCrmExcluir(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-zinc-900"
                />
                <span>
                  <span className="block text-[12.5px] font-medium text-zinc-900">Este número não é cliente — não contar nos relatórios</span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-zinc-500">
                    Use pra robô de outra empresa (ex.: assistente virtual de banco) que responde sozinho. Some das
                    métricas de tempo de resposta e da lista de &quot;quem esperou&quot;.
                  </span>
                </span>
              </label>
            )}

            <p className="mb-1.5 mt-4 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Notas internas</p>
            <textarea
              value={crmNotes}
              onChange={(e) => setCrmNotes(e.target.value)}
              rows={4}
              maxLength={5000}
              placeholder="Ex.: prefere PIX · pediu orçamento da AS-1610 · retornar em outubro…"
              className="w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-[13px] outline-none focus:border-zinc-300 focus:bg-white"
            />
            <p className="mt-1 text-[10.5px] text-zinc-400">Visível só pra equipe — o cliente nunca vê.</p>

            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setShowCrm(false)} className="rounded-xl px-4 py-2 text-[13px] font-medium text-zinc-600 hover:bg-zinc-100">Cancelar</button>
              <button
                type="button"
                onClick={() => void saveCrm()}
                disabled={savingCrm}
                className="rounded-xl bg-emerald-500 px-5 py-2 text-[13px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
              >
                {savingCrm ? "Salvando…" : "Salvar ficha"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Lembrar de retornar ─────────────────────────────────────────── */}
      {lembreteModal && activeContact && (
        <LembreteModal
          key={activeContact.id}
          contactName={activeContact.name}
          notaInicial={lembreteModal.nota}
          diasInicial={lembreteModal.dias}
          doContato={lembretes.filter((l) => l.contact.id === activeContact.id)}
          agora={agora}
          salvando={salvandoLembrete}
          erro={erroLembrete}
          onSalvar={(quando, nota) => void salvarLembrete(quando, nota)}
          onConcluir={(id) => void mexerLembrete(id, "concluir")}
          onApagar={(id) => void mexerLembrete(id, "apagar")}
          onClose={() => setLembreteModal(null)}
        />
      )}

      {/* Confirmação de lembrete salvo */}
      {okLembrete && (
        <div role="status" className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-zinc-900 px-4 py-2 text-[12.5px] font-medium text-white shadow-lg">
          ✓ {okLembrete}
        </div>
      )}

      {/* Lembrete venceu agora */}
      {avisoLembrete && (
        <div role="alert" className="fixed right-4 top-4 z-50 w-80 rounded-2xl border border-amber-200 bg-amber-50 p-4 shadow-xl">
          <p className="text-[13px] font-semibold text-amber-900">⏰ Hora de retornar: {avisoLembrete.contactName}</p>
          {avisoLembrete.note && <p className="mt-1 text-[12px] text-amber-800">{avisoLembrete.note}</p>}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => { const id = avisoLembrete.contactId; setAvisoLembrete(null); abrirContato(id) }}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-amber-700"
            >
              Abrir conversa
            </button>
            <button type="button" onClick={() => setAvisoLembrete(null)} className="rounded-lg px-3 py-1.5 text-[12px] font-medium text-amber-800 hover:bg-amber-100">
              Depois
            </button>
          </div>
        </div>
      )}

      {/* ─── Transferir Conversa Modal ──────────────────────────────────── */}
      {showTransfer && activeContact && (!isAgent || isOwner) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="w-96 rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-[15px] font-semibold text-zinc-900">Transferir &quot;{activeContact.name}&quot;</h2>
            <p className="mt-0.5 text-[12px] text-zinc-400">
              Atual: {agents.find((a) => a.id === activeContact.assignedUserId)?.name ?? "ninguém"}
            </p>

            <div className="mt-4 space-y-2">
              {/* 'Trazer pra mim' so pra admin — agente ja e dono quando ve
                  esse modal (regra: agente so transfere contato proprio) */}
              {!isAgent && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleTransfer({ toMe: true })}
                    disabled={transferring}
                    className="flex w-full items-center justify-between rounded-lg border border-zinc-200 bg-zinc-900 px-3 py-2.5 text-[13px] font-semibold text-white hover:bg-zinc-700 disabled:opacity-50"
                  >
                    <span>👤 Trazer pra mim</span>
                    <span className="text-[11px] opacity-70">Eu (Admin)</span>
                  </button>

                  <div className="my-2 flex items-center gap-2">
                    <div className="h-px flex-1 bg-zinc-200" />
                    <span className="text-[10px] uppercase text-zinc-400">ou transferir para</span>
                    <div className="h-px flex-1 bg-zinc-200" />
                  </div>
                </>
              )}

              <div className="max-h-60 space-y-1 overflow-y-auto">
                {agents
                  .filter((a) => a.id !== activeContact.assignedUserId)
                  .map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => void handleTransfer({ agentId: a.id })}
                      disabled={transferring}
                      className="flex w-full items-center gap-3 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-left text-[13px] text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                    >
                      <div className="flex h-7 w-7 items-center justify-center rounded-full bg-zinc-200 text-[11px] font-semibold text-zinc-600">
                        {a.name.charAt(0).toUpperCase()}
                      </div>
                      {a.name}
                    </button>
                  ))}
                {agents.filter((a) => a.id !== activeContact.assignedUserId).length === 0 && (
                  <p className="px-3 py-2 text-[12px] text-zinc-400">Nenhum outro agente ativo.</p>
                )}
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowTransfer(false)}
                disabled={transferring}
                className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-[13px] font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Confirm Delete Modal ─────────────────────────────────────── */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm">
          <div className="w-80 rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-[15px] font-semibold text-zinc-900">Excluir chat?</h2>
            <p className="mt-1.5 text-[13px] text-zinc-500">
              Isso vai apagar permanentemente o contato <strong>{activeContact?.name}</strong> e todo o histórico de mensagens. Esta ação não pode ser desfeita.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="flex-1 rounded-xl border border-zinc-200 py-2 text-[13px] font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleDelete()}
                disabled={isDeleting}
                className="flex-1 rounded-xl bg-red-500 py-2 text-[13px] font-medium text-white hover:bg-red-600 disabled:opacity-50"
              >
                {isDeleting ? "Excluindo..." : "Excluir"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
