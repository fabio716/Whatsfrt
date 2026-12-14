"use client"

import { useState, useEffect, useCallback, useMemo } from "react"
import { chaveEmpresa } from "@/lib/broadcastScope"

// ─── Types ──────────────────────────────────────────────────────────────────

interface Cooperative { id: string; name: string }
interface AudienceContact {
  id: string
  name: string
  empresa?: string | null
  whatsappId: string
  cooperativeId: string | null
  chatStatus: string
  lastMessageAt: string | null
}
interface Broadcast {
  id: string
  name: string
  messageText: string
  mediaUrl: string | null
  mediaType: string | null
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED" | "PAUSED" | "CANCELLED" | "AWAITING_APPROVAL" | "REJECTED"
  createdAt: string
  createdByName?: string | null
  templateName?: string | null
  templateCategory?: string | null
  estimatedCostUsd?: number | null
  approvedAt?: string | null
  rejectionReason?: string | null
  total: number
  sent: number
  delivered: number
  read: number
  failed: number
}

type Mode = "all" | "cooperative" | "manual"

const STATUS_CFG: Record<Broadcast["status"], { label: string; cls: string }> = {
  PENDING:    { label: "Na fila",     cls: "bg-amber-50 text-amber-700 ring-amber-200" },
  PROCESSING: { label: "Enviando",    cls: "bg-blue-50 text-blue-700 ring-blue-200" },
  COMPLETED:  { label: "Concluída",   cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  FAILED:     { label: "Falhou",      cls: "bg-red-50 text-red-700 ring-red-200" },
  PAUSED:     { label: "Pausada",     cls: "bg-zinc-100 text-zinc-600 ring-zinc-200" },
  CANCELLED:  { label: "Cancelada",   cls: "bg-zinc-100 text-zinc-500 ring-zinc-200" },
  AWAITING_APPROVAL: { label: "Aguardando aprovação", cls: "bg-violet-50 text-violet-700 ring-violet-200" },
  REJECTED:   { label: "Recusada",    cls: "bg-red-50 text-red-600 ring-red-200" },
}

// Preço da Meta (dólar) e modelos aprovados — previsão de custo e aprovação.
interface InfoCusto {
  provedor: string
  precos: { marketing: number; utility: number; atualizadoEm: string | null }
  precisaAprovacao: boolean
  gasto?: { hoje: number; mes: number; aguardando: number }
}
interface ModeloAprovado { nome: string; idioma: string; categoria: string; corpo: string; variaveis: number }
interface Previsao { destinatarios: number; estimatedCostUsd: number; categoria: string; precisaAprovacao: boolean }
const usd = (v: number | null | undefined) => `US$ ${(v ?? 0).toFixed(2).replace(".", ",")}`

// Limites de segurança anti-bloqueio (mesmos defaults do backend — ver
// prisma/schema.prisma Campaign). Só pra exibir na confirmação; quem manda
// de verdade é o campaignQueue.
const SAFETY = { maxPerHour: 30, maxPerDay: 200, delayMinSec: 3, delayMaxSec: 8 }

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

// Na tela: quem nunca conversou ou sumiu há mais de 30 dias não pode ser
// marcado (o servidor confere de novo pelas mensagens recebidas do cliente).
function podeReceberTransmissao(iso: string | null, chatStatus: string): boolean {
  if (chatStatus === "IN_SERVICE") return true
  if (!iso) return false
  return Date.now() - new Date(iso).getTime() <= 30 * 24 * 60 * 60 * 1000
}

function relativeActivity(iso: string | null, chatStatus: string): string {
  if (chatStatus === "IN_SERVICE") return "Conversando agora"
  if (!iso) return "Nunca conversou"
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / (24 * 60 * 60 * 1000))
  if (days <= 0) return "Hoje"
  if (days === 1) return "Ontem"
  if (days < 30) return `Há ${days} dias`
  const months = Math.floor(days / 30)
  return `Há ${months} ${months === 1 ? "mês" : "meses"}`
}

// ─── Page ───────────────────────────────────────────────────────────────────

export default function BroadcastPage() {
  const [cooperatives, setCooperatives] = useState<Cooperative[]>([])
  const [contacts, setContacts]         = useState<AudienceContact[]>([])
  const [broadcasts, setBroadcasts]     = useState<Broadcast[]>([])

  const [name, setName]               = useState("")
  const [messageText, setMessageText] = useState("")
  const [media, setMedia]             = useState<{ mediaUrl: string; mediaType: string; fileName: string; comprovante: string } | null>(null)
  const [uploading, setUploading]     = useState(false)
  const [mode, setMode]               = useState<Mode>("all")
  // Grupos marcados no modo "Por empresa": "emp:<chave>" ou "coop:<id>".
  const [grupos, setGrupos]           = useState<Set<string>>(new Set())
  const [buscaGrupo, setBuscaGrupo]   = useState("")
  const [selected, setSelected]       = useState<Set<string>>(new Set())
  const [search, setSearch]           = useState("")

  const [sending, setSending] = useState(false)
  const [error, setError]     = useState<string | null>(null)
  const [okMsg, setOkMsg]     = useState<string | null>(null)
  const [showConfirm, setShowConfirm] = useState(false)
  const [actioningId, setActioningId] = useState<string | null>(null)
  const [info, setInfo] = useState<InfoCusto | null>(null)
  const [modelos, setModelos] = useState<ModeloAprovado[]>([])
  const [modeloSel, setModeloSel] = useState("")
  const [params, setParams] = useState<string[]>([])
  const [previsao, setPrevisao] = useState<Previsao | null>(null)
  const [precoEdit, setPrecoEdit] = useState<{ marketing: string; utility: string } | null>(null)
  const loadInfo = useCallback(async () => {
    const r = await fetch("/api/broadcast/precos").catch(() => null)
    const d = r?.ok ? (await r.json() as InfoCusto) : null
    setInfo(d)
    if (d?.provedor === "meta") {
      const m = await fetch("/api/modelos").then((x) => (x.ok ? x.json() : null)).catch(() => null) as { modelos?: ModeloAprovado[] } | null
      setModelos(m?.modelos ?? [])
    }
  }, [])
  useEffect(() => { void loadInfo() }, [loadInfo])
  const porModelo = info?.provedor === "meta"
  const modelo = modelos.find((m) => m.nome === modeloSel) ?? null
  // Limites seguros (sempre ligados) — mostrados no aviso da tela.
  const [cautela, setCautela] = useState<{ maxPorTransmissao: number; maxPorDia: number; diasConversa: number; delayMin: number; delayMax: number } | null>(null)
  useEffect(() => {
    fetch("/api/broadcast/bloqueio")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setCautela(d?.maxPorTransmissao ? d : null))
      .catch(() => { /* sem aviso; o servidor aplica os limites mesmo assim */ })
  }, [])

  // ── Data loading ────────────────────────────────────────────────────────────
  const loadAudience = useCallback(async () => {
    const res = await fetch("/api/broadcast/audience")
    if (res.ok) {
      const data = await res.json() as { cooperatives: Cooperative[]; contacts: AudienceContact[] }
      setCooperatives(data.cooperatives)
      setContacts(data.contacts)
    }
  }, [])

  const loadBroadcasts = useCallback(async () => {
    const res = await fetch("/api/broadcast")
    if (res.ok) setBroadcasts(await res.json() as Broadcast[])
  }, [])

  useEffect(() => { void loadAudience(); void loadBroadcasts() }, [loadAudience, loadBroadcasts])

  // Poll broadcasts while any is in progress
  useEffect(() => {
    const active = broadcasts.some((b) => b.status === "PENDING" || b.status === "PROCESSING" || b.status === "AWAITING_APPROVAL")
    if (!active) return
    const t = setInterval(() => void loadBroadcasts(), 4000)
    return () => clearInterval(t)
  }, [broadcasts, loadBroadcasts])

  // ── Derived ───────────────────────────────────────────────────────────────
  const manualFiltered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const base = q
      ? contacts.filter((c) =>
          c.name.toLowerCase().includes(q)
          || (c.empresa ?? "").toLowerCase().includes(q)
          || c.whatsappId.includes(q))
      : contacts
    // Quem já está conversando aparece primeiro — mais fácil de achar quem
    // faz sentido chamar de novo, em vez de rolar a lista toda em ordem A-Z.
    return [...base].sort((a, b) => {
      const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0
      const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0
      return tb - ta
    })
  }, [contacts, search])

  // Sugestão: contatos com conversa nos últimos 7 dias — mais seguro de
  // mandar (relação ativa) do que gente que nunca respondeu ou sumiu há meses.
  const suggestedIds = useMemo(() => {
    const cutoff = Date.now() - SEVEN_DAYS_MS
    return contacts.filter((c) => c.lastMessageAt && new Date(c.lastMessageAt).getTime() >= cutoff).map((c) => c.id)
  }, [contacts])

  const selectSuggested = () => setSelected(new Set(suggestedIds))

  // Empresas tiradas do campo Empresa dos próprios contatos. Antes "Por
  // empresa" só listava a tabela de cooperativas, que quase nenhum contato tem
  // vinculada — a lista vinha sempre vazia. Nome exibido = grafia mais comum.
  const empresas = useMemo(() => {
    const grupos = new Map<string, { total: number; grafias: Map<string, number> }>()
    for (const c of contacts) {
      const chave = chaveEmpresa(c.empresa)
      if (!chave) continue
      const g = grupos.get(chave) ?? { total: 0, grafias: new Map<string, number>() }
      g.total++
      const grafia = (c.empresa ?? "").trim().replace(/\s+/g, " ")
      g.grafias.set(grafia, (g.grafias.get(grafia) ?? 0) + 1)
      grupos.set(chave, g)
    }
    return [...grupos.entries()]
      .map(([chave, g]) => ({
        chave,
        nome: [...g.grafias.entries()].sort((a, b) => b[1] - a[1])[0][0],
        total: g.total,
      }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
  }, [contacts])

  // Empresas e cooperativas numa lista só, pra marcar várias de uma vez
  // (ex.: buscar "sicoob" e marcar todas as cooperativas Sicoob).
  const opcoesGrupo = useMemo(() => {
    const porCoop = new Map<string, number>()
    for (const c of contacts) if (c.cooperativeId) porCoop.set(c.cooperativeId, (porCoop.get(c.cooperativeId) ?? 0) + 1)
    return [
      ...empresas.map((e) => ({ id: `emp:${e.chave}`, nome: e.nome, total: e.total, tipo: "Empresa" })),
      ...cooperatives
        .filter((c) => porCoop.has(c.id))
        .map((c) => ({ id: `coop:${c.id}`, nome: c.name, total: porCoop.get(c.id) ?? 0, tipo: "Cooperativa" })),
    ].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
  }, [empresas, cooperatives, contacts])

  const gruposVisiveis = useMemo(() => {
    const q = buscaGrupo.trim().toLowerCase()
    return q ? opcoesGrupo.filter((g) => g.nome.toLowerCase().includes(q)) : opcoesGrupo
  }, [opcoesGrupo, buscaGrupo])

  const toggleGrupo = (id: string) =>
    setGrupos((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })

  // Contatos de qualquer grupo marcado, sem repetir quem está em dois.
  const idsDosGrupos = useMemo(() => {
    const ids = new Set<string>()
    if (grupos.size === 0) return ids
    for (const c of contacts) {
      if (grupos.has(`emp:${chaveEmpresa(c.empresa)}`) || (c.cooperativeId && grupos.has(`coop:${c.cooperativeId}`))) ids.add(c.id)
    }
    return ids
  }, [contacts, grupos])

  const recipientCount = useMemo(() => {
    if (mode === "all") return contacts.length
    if (mode === "cooperative") return idsDosGrupos.size
    return selected.size
  }, [mode, contacts, idsDosGrupos, selected])

  const toggleContact = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })

  const selectAllVisible = () =>
    setSelected((prev) => {
      const next = new Set(prev)
      manualFiltered.forEach((c) => { if (podeReceberTransmissao(c.lastMessageAt, c.chatStatus)) next.add(c.id) })
      return next
    })

  const clearSelection = () => setSelected(new Set())

  // ── Media upload ──────────────────────────────────────────────────────────────
  const handleUpload = async (file: File) => {
    setUploading(true); setError(null)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await fetch("/api/broadcast/upload", { method: "POST", body: fd })
      const data = await res.json() as { mediaUrl?: string; mediaType?: string; fileName?: string; comprovante?: string; error?: string }
      if (!res.ok || !data.mediaUrl) throw new Error(data.error ?? "Falha no upload")
      setMedia({ mediaUrl: data.mediaUrl, mediaType: data.mediaType ?? "application/octet-stream", fileName: data.fileName ?? file.name, comprovante: data.comprovante ?? "" })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro no upload")
    } finally {
      setUploading(false)
    }
  }

  // ── Submit ──────────────────────────────────────────────────────────────────
  const conteudoOk = porModelo
    ? Boolean(modelo && params.length >= modelo.variaveis && params.slice(0, modelo.variaveis).every((v) => v.trim()))
    : Boolean(messageText.trim() || media)
  const canSend = Boolean(name.trim() && conteudoOk && recipientCount > 0 && !sending && !uploading &&
    (mode !== "cooperative" || grupos.size > 0))

  // Estimativa de duração: delay médio entre mensagens vezes quantidade,
  // mais o tempo parado esperando o limite por hora liberar (se aplicável).
  const estimateMinutes = (count: number): number => {
    const avgDelaySec = (SAFETY.delayMinSec + SAFETY.delayMaxSec) / 2
    const sendingMin = (count * avgDelaySec) / 60
    const extraHoursWaiting = Math.max(0, Math.ceil(count / SAFETY.maxPerHour) - 1) * 60
    return Math.ceil(sendingMin + extraHoursWaiting)
  }

  const montarCorpo = (soPrevisao: boolean): Record<string, unknown> => {
      let filter: Record<string, unknown>
      if (mode === "all") {
        filter = { type: "all" }
      } else if (mode === "cooperative") {
        const marcados = [...grupos]
        filter = {
          type: "grupos",
          empresas: marcados.filter((g) => g.startsWith("emp:")).map((g) => g.slice(4)),
          cooperativas: marcados.filter((g) => g.startsWith("coop:")).map((g) => g.slice(5)),
        }
      } else {
        filter = { type: "manual", contactIds: [...selected] }
      }
      return porModelo
        ? { name: name.trim(), filter, templateName: modeloSel, templateParams: params.slice(0, modelo?.variaveis ?? 0).map((v) => v.trim()), previsao: soPrevisao }
        : { name: name.trim(), messageText: messageText.trim(), filter, mediaUrl: media?.mediaUrl, mediaType: media?.mediaType, comprovante: media?.comprovante, previsao: soPrevisao }
  }

  // Antes de confirmar, o servidor calcula quantos vão receber e o custo previsto.
  const handleSend = async () => {
    if (!canSend) return
    setSending(true); setError(null); setOkMsg(null)
    try {
      const res = await fetch("/api/broadcast", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(montarCorpo(true)) })
      const data = await res.json() as Previsao & { error?: string }
      if (!res.ok) throw new Error(data.error ?? "Erro ao calcular a transmissão")
      setPrevisao(data)
      setShowConfirm(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro desconhecido")
    } finally {
      setSending(false)
    }
  }

  const confirmSend = async () => {
    setShowConfirm(false)
    setSending(true); setError(null); setOkMsg(null)
    try {
      const res = await fetch("/api/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(montarCorpo(false)),
      })
      const data = await res.json() as { total?: number; error?: string; status?: string; estimatedCostUsd?: number }
      if (!res.ok) throw new Error(data.error ?? "Erro ao criar transmissão")
      setOkMsg(data.status === "AWAITING_APPROVAL"
        ? `Transmissão para ${data.total} contato(s) enviada para aprovação do administrador (custo previsto ${usd(data.estimatedCostUsd)}). O envio só começa depois de aprovada.`
        : `Transmissão criada para ${data.total} contato(s). O envio começou — você pode pausar ou cancelar a qualquer momento no histórico abaixo.`)
      setName(""); setMessageText(""); setMedia(null); setSelected(new Set()); setGrupos(new Set()); setBuscaGrupo(""); setMode("all"); setModeloSel(""); setParams([])
      void loadInfo()
      void loadBroadcasts()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro desconhecido")
    } finally {
      setSending(false)
    }
  }

  // ── Pausar / retomar / cancelar transmissão em andamento ──────────────────
  const handleCampaignAction = async (id: string, action: "pause" | "resume" | "cancel" | "approve" | "reject", motivo?: string) => {
    if (actioningId) return
    setActioningId(id)
    try {
      const res = await fetch(`/api/broadcast/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, motivo }),
      })
      const data = await res.json().catch(() => ({})) as { error?: string }
      if (!res.ok) {
        alert(data.error ?? "Não foi possível executar a ação")
        return
      }
      void loadBroadcasts()
      if (action === "approve" || action === "reject") void loadInfo()
    } catch (err) {
      alert(`Erro de rede: ${err instanceof Error ? err.message : "desconhecido"}`)
    } finally {
      setActioningId(null)
    }
  }

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div className="h-full overflow-y-auto bg-zinc-50 p-6">
      <div className="mx-auto max-w-3xl space-y-5">

        <div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">Lista de Transmissão</h1>
          <p className="mt-0.5 text-[13px] text-zinc-500">Envie uma mensagem para vários contatos com segurança e limites anti-bloqueio.</p>
        </div>

        {info?.precisaAprovacao && (
          <div className="rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3 text-[13px] text-violet-900">
            Suas transmissões vão para <strong>aprovação do administrador</strong>, que vê quantos clientes recebem e o custo previsto. O envio só começa depois de aprovada.
          </div>
        )}

        {info?.gasto && (
          <div className="rounded-2xl border border-zinc-100 bg-white p-5 shadow-sm">
            <p className="text-[13px] font-semibold text-zinc-800">Custo previsto das transmissões (Meta)</p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-violet-50 px-2 py-2"><p className="text-[11px] text-violet-700">Aguardando você</p><p className="text-[15px] font-bold text-violet-900">{usd(info.gasto.aguardando)}</p></div>
              <div className="rounded-xl bg-zinc-50 px-2 py-2"><p className="text-[11px] text-zinc-500">Aprovado hoje</p><p className="text-[15px] font-bold text-zinc-900">{usd(info.gasto.hoje)}</p></div>
              <div className="rounded-xl bg-zinc-50 px-2 py-2"><p className="text-[11px] text-zinc-500">Aprovado no mês</p><p className="text-[15px] font-bold text-zinc-900">{usd(info.gasto.mes)}</p></div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] text-zinc-600">
              {precoEdit ? (
                <>
                  <span>Marketing US$</span>
                  <input value={precoEdit.marketing} onChange={(e) => setPrecoEdit({ ...precoEdit, marketing: e.target.value })} className="w-20 rounded-lg border border-zinc-300 px-2 py-1" />
                  <span>Utilidade US$</span>
                  <input value={precoEdit.utility} onChange={(e) => setPrecoEdit({ ...precoEdit, utility: e.target.value })} className="w-20 rounded-lg border border-zinc-300 px-2 py-1" />
                  <button type="button" className="rounded-lg bg-zinc-900 px-3 py-1 font-semibold text-white" onClick={async () => {
                    const r = await fetch("/api/broadcast/precos", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ marketing: Number(precoEdit.marketing.replace(",", ".")), utility: Number(precoEdit.utility.replace(",", ".")) }) })
                    const d = await r.json().catch(() => ({})) as { error?: string }
                    if (!r.ok) { alert(d.error ?? "Não foi possível salvar"); return }
                    setPrecoEdit(null); void loadInfo()
                  }}>Salvar</button>
                  <button type="button" className="px-2 py-1 text-zinc-500" onClick={() => setPrecoEdit(null)}>Cancelar</button>
                </>
              ) : (
                <>
                  <span>Preço por mensagem entregue: marketing <strong>US$ {info.precos.marketing}</strong> · utilidade <strong>US$ {info.precos.utility}</strong></span>
                  <button type="button" className="text-violet-700 underline" onClick={() => setPrecoEdit({ marketing: String(info.precos.marketing), utility: String(info.precos.utility) })}>alterar</button>
                </>
              )}
            </div>
          </div>
        )}

        {cautela && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
            <p className="font-semibold">Limites de segurança</p>
            <p className="mt-1 text-[12px] leading-relaxed">
              Para o WhatsApp não bloquear o número por envio em massa, as transmissões seguem sempre estas regras:
            </p>
            <ul className="mt-1 list-disc pl-5 text-[12px] leading-relaxed">
              <li>no máximo <strong>{cautela.maxPorTransmissao} destinatários</strong> por transmissão;</li>
              <li>no máximo <strong>{cautela.maxPorDia} envios por dia</strong>, somando todas as transmissões;</li>
              <li>só recebem clientes que <strong>mandaram mensagem nos últimos {cautela.diasConversa} dias</strong> (os outros ficam de fora sozinhos);</li>
              <li>intervalo de {cautela.delayMin} a {cautela.delayMax} segundos entre um envio e outro.</li>
            </ul>
          </div>
        )}

        {/* ── New broadcast ── */}
        <div className="space-y-5 rounded-2xl border border-zinc-100 bg-white p-5 shadow-sm">
          <div>
            <label htmlFor="b-name" className="mb-1.5 block text-[12px] font-semibold text-zinc-700">Nome da transmissão</label>
            <input id="b-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Promoção de Janeiro"
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 outline-none focus:border-zinc-400 focus:bg-white" />
          </div>

          {porModelo ? (
          <div>
            <label htmlFor="b-modelo" className="mb-1.5 block text-[12px] font-semibold text-zinc-700">Modelo aprovado pela Meta</label>
            <select id="b-modelo" value={modeloSel} onChange={(e) => { setModeloSel(e.target.value); setParams([]) }}
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 outline-none focus:border-zinc-400 focus:bg-white">
              <option value="">Escolha um modelo…</option>
              {modelos.map((m) => <option key={`${m.nome}-${m.idioma}`} value={m.nome}>{m.nome} ({m.categoria === "MARKETING" ? "oferta" : "utilidade"})</option>)}
            </select>
            {modelos.length === 0 && <p className="mt-1 text-[11px] text-amber-700">Nenhum modelo aprovado ainda. Peça ao administrador para cadastrar em Modelos.</p>}
            {modelo && (
              <div className="mt-3 space-y-2">
                <p className="whitespace-pre-wrap rounded-xl bg-emerald-50 px-3.5 py-2.5 text-[13px] text-zinc-800">{modelo.corpo}</p>
                {Array.from({ length: modelo.variaveis }, (_, i) => (
                  <input key={i} value={params[i] ?? ""} onChange={(e) => { const n = [...params]; n[i] = e.target.value; setParams(n) }}
                    placeholder={`Campo {{${i + 1}}}${i === 0 ? " — use {nome} para o nome de cada cliente" : ""}`}
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 focus:bg-white" />
                ))}
              </div>
            )}
          </div>
          ) : (<>
          <div>
            <label htmlFor="b-msg" className="mb-1.5 block text-[12px] font-semibold text-zinc-700">Mensagem</label>
            <textarea id="b-msg" rows={4} value={messageText} onChange={(e) => setMessageText(e.target.value)}
              placeholder="Digite a mensagem. Use {nome} para personalizar com o nome do contato."
              className="w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm text-zinc-900 outline-none focus:border-zinc-400 focus:bg-white" />
            <p className="mt-1 text-[11px] text-zinc-400">Dica: <code className="rounded bg-zinc-100 px-1">{"{nome}"}</code> será substituído pelo nome do contato.</p>
          </div>

          {/* Media attachment */}
          <div>
            <p className="mb-1.5 block text-[12px] font-semibold text-zinc-700">Imagem / arquivo (opcional)</p>
            {media ? (
              <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3">
                {media.mediaType.startsWith("image/")
                  ? <img src={media.mediaUrl} alt={media.fileName} className="h-14 w-14 rounded-lg object-cover" />
                  : <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-zinc-200 text-[10px] font-bold text-zinc-500">FILE</div>}
                <span className="flex-1 truncate text-[13px] text-zinc-700">{media.fileName}</span>
                <button type="button" onClick={() => setMedia(null)}
                  className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-red-600 ring-1 ring-inset ring-red-200 hover:bg-red-50">Remover</button>
              </div>
            ) : (
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-3 py-4 text-[12px] font-medium text-zinc-500 hover:border-zinc-400 hover:bg-white">
                <input type="file" className="hidden" accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleUpload(f); e.target.value = "" }} />
                {uploading ? "Enviando arquivo…" : "Clique para anexar uma imagem ou arquivo"}
              </label>
            )}
            <p className="mt-1 text-[11px] text-zinc-400">A mensagem acima vira a legenda da imagem.</p>
          </div>
          </>)}

          {/* Audience mode */}
          <div>
            <p className="mb-2 text-[12px] font-semibold text-zinc-700">Destinatários</p>
            <div className="flex gap-1 rounded-xl border border-zinc-100 bg-zinc-50 p-1">
              {([["all", "Todos os meus contatos"], ["cooperative", "Por empresa"], ["manual", "Seleção manual"]] as const).map(([m, label]) => (
                <button key={m} type="button" onClick={() => setMode(m)}
                  className={`flex-1 rounded-lg px-3 py-2 text-[12px] font-semibold transition-colors ${mode === m ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-800"}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {mode === "cooperative" && (
            <div className="rounded-xl border border-zinc-100">
              <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 p-2">
                <input value={buscaGrupo} onChange={(e) => setBuscaGrupo(e.target.value)} placeholder="Buscar empresa ou cooperativa… (ex.: sicoob)"
                  className="min-w-[140px] flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[13px] text-zinc-900 outline-none focus:border-zinc-400 focus:bg-white" />
                <button type="button" onClick={() => setGrupos((prev) => new Set([...prev, ...gruposVisiveis.map((g) => g.id)]))}
                  disabled={gruposVisiveis.length === 0}
                  className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 ring-1 ring-inset ring-zinc-200 hover:bg-zinc-50 disabled:opacity-40">
                  Marcar {buscaGrupo.trim() ? "as encontradas" : "todas"}
                </button>
                <button type="button" onClick={() => setGrupos(new Set())} disabled={grupos.size === 0}
                  className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-zinc-500 hover:bg-zinc-50 disabled:opacity-40">
                  Limpar
                </button>
              </div>
              <ul className="max-h-72 overflow-y-auto">
                {gruposVisiveis.map((g) => (
                  <li key={g.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-zinc-50">
                      <input type="checkbox" checked={grupos.has(g.id)} onChange={() => toggleGrupo(g.id)} className="h-4 w-4 accent-zinc-900" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] text-zinc-900">{g.nome}</span>
                        <span className="block text-[11px] text-zinc-400">{g.tipo} · {g.total} contato{g.total === 1 ? "" : "s"}</span>
                      </span>
                    </label>
                  </li>
                ))}
                {gruposVisiveis.length === 0 && (
                  <li className="px-3 py-4 text-center text-[12px] text-zinc-400">
                    {opcoesGrupo.length === 0
                      ? "Nenhum dos seus contatos tem Empresa ou cooperativa preenchida. Preencha na ficha do cliente ou use a Seleção manual."
                      : "Nada encontrado com essa busca."}
                  </li>
                )}
              </ul>
              <p className="border-t border-zinc-100 px-3 py-2 text-[11px] text-zinc-500">
                {grupos.size} marcada{grupos.size === 1 ? "" : "s"} · {idsDosGrupos.size} contato{idsDosGrupos.size === 1 ? "" : "s"} (quem está em mais de uma conta uma vez só)
              </p>
            </div>
          )}

          {mode === "manual" && (
            <div className="rounded-xl border border-zinc-100">
              <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 p-2">
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome, empresa ou telefone…"
                  className="min-w-[140px] flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-[13px] text-zinc-900 outline-none focus:border-zinc-400 focus:bg-white" />
                <button type="button" onClick={selectSuggested} disabled={suggestedIds.length === 0}
                  title="Seleciona quem trocou mensagem com você nos últimos 7 dias"
                  className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-50 disabled:opacity-40">
                  ✨ Sugeridos ({suggestedIds.length})
                </button>
                <button type="button" onClick={selectAllVisible} className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-zinc-600 ring-1 ring-inset ring-zinc-200 hover:bg-zinc-50">Selecionar visíveis</button>
                <button type="button" onClick={clearSelection} className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-zinc-600 ring-1 ring-inset ring-zinc-200 hover:bg-zinc-50">Limpar</button>
              </div>
              <p className="border-b border-zinc-100 px-3 py-1.5 text-[11px] text-zinc-400">
                Lista ordenada por quem falou com você mais recentemente. <strong className="text-emerald-700">✨ Sugeridos</strong> = já
                conversaram nos últimos 7 dias — menor risco de a mensagem incomodar ou não ser entregue.
              </p>
              <div className="max-h-64 overflow-y-auto p-1">
                {manualFiltered.length === 0
                  ? <p className="py-6 text-center text-[12px] text-zinc-400">Nenhum contato encontrado.</p>
                  : manualFiltered.map((c) => {
                    const pode = podeReceberTransmissao(c.lastMessageAt, c.chatStatus)
                    return (
                    <label key={c.id} title={pode ? undefined : "Bloqueado: só recebe transmissão quem conversou com a FRT nos últimos 30 dias"} className={`flex items-center gap-3 rounded-lg px-2 py-2 ${pode ? "cursor-pointer hover:bg-zinc-50" : "cursor-not-allowed opacity-50"}`}>
                      <input type="checkbox" checked={pode && selected.has(c.id)} disabled={!pode} onChange={() => { if (pode) toggleContact(c.id) }}
                        className="h-4 w-4 rounded border-zinc-300 accent-zinc-900" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] text-zinc-800">{c.name}</span>
                        {c.empresa && <span className="block truncate text-[11px] text-zinc-400">{c.empresa}</span>}
                      </span>
                      <span className={`flex-shrink-0 text-[10px] font-medium ${suggestedIds.includes(c.id) ? "text-emerald-600" : "text-zinc-400"}`}>
                        {relativeActivity(c.lastMessageAt, c.chatStatus)}
                      </span>
                      {!pode && <span className="flex-shrink-0 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-600">🚫 bloqueado</span>}
                      <span className="w-28 flex-shrink-0 truncate text-right text-[11px] text-zinc-400">{c.whatsappId.replace("@s.whatsapp.net", "")}</span>
                    </label>
                    )
                  })}
              </div>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-zinc-100 pt-4">
            <span className="text-[13px] text-zinc-500">
              <strong className="text-zinc-900">{recipientCount}</strong> destinatário(s)
            </span>
            <button type="button" onClick={() => void handleSend()} disabled={!canSend}
              className="rounded-xl bg-zinc-900 px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-zinc-700 disabled:opacity-40">
              {sending ? "Calculando…" : info?.precisaAprovacao ? "Enviar para aprovação" : "Enviar transmissão"}
            </button>
          </div>

          {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-[12px] font-medium text-red-600">{error}</p>}
          {okMsg && <p className="rounded-xl bg-emerald-50 px-4 py-3 text-[12px] font-medium text-emerald-700">{okMsg}</p>}
        </div>

        {/* ── History ── */}
        <div className="rounded-2xl border border-zinc-100 bg-white p-5 shadow-sm">
          <p className="mb-3 text-[13px] font-semibold text-zinc-800">Histórico de transmissões</p>
          {broadcasts.length === 0
            ? <p className="py-6 text-center text-[12px] text-zinc-400">Nenhuma transmissão ainda.</p>
            : (
              <div className="space-y-2">
                {broadcasts.map((b) => {
                  const cfg = STATUS_CFG[b.status]
                  const pct = b.total > 0 ? Math.round((b.sent / b.total) * 100) : 0
                  return (
                    <div key={b.id} className="rounded-xl border border-zinc-100 bg-zinc-50 px-4 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex min-w-0 items-center gap-2">
                          {b.mediaUrl && b.mediaType?.startsWith("image/") && (
                            <img src={b.mediaUrl} alt="" className="h-6 w-6 flex-shrink-0 rounded object-cover" />
                          )}
                          <span className="truncate text-[13px] font-medium text-zinc-800">{b.name}</span>
                        </span>
                        <span className={`flex-shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${cfg.cls}`}>{cfg.label}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-zinc-500">
                        {b.createdByName && !info?.precisaAprovacao && <span>Por <strong className="text-zinc-700">{b.createdByName}</strong></span>}
                        {b.templateName && <span>Modelo <strong className="text-zinc-700">{b.templateName}</strong></span>}
                        {b.estimatedCostUsd != null && <span>Custo previsto <strong className="text-zinc-700">{usd(b.estimatedCostUsd)}</strong></span>}
                      </div>
                      {b.status === "AWAITING_APPROVAL" && (
                        <p className="mt-2 line-clamp-3 whitespace-pre-wrap rounded-lg bg-white px-3 py-2 text-[12px] text-zinc-700 ring-1 ring-inset ring-zinc-100">{b.messageText}</p>
                      )}
                      {b.status === "REJECTED" && b.rejectionReason && (
                        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-[12px] text-red-700">Motivo da recusa: {b.rejectionReason}</p>
                      )}
                      <div className="mt-2 flex items-center gap-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200">
                          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="text-[11px] tabular-nums text-zinc-500">{b.sent}/{b.total}</span>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] tabular-nums">
                          <span className="text-zinc-500">Enviados: <strong className="text-zinc-800">{b.sent}</strong></span>
                          <span className="text-zinc-500">Entregues <span className="text-sky-500">✓✓</span>: <strong className="text-zinc-800">{b.delivered}</strong></span>
                          <span className="text-zinc-500">Lidos: <strong className="text-sky-600">{b.read}</strong></span>
                          <span className="text-zinc-500">Falhas: <strong className={b.failed > 0 ? "text-red-600" : "text-zinc-800"}>{b.failed}</strong></span>
                          <span className="text-zinc-400">Não recebidos: <strong className="text-zinc-700">{Math.max(b.sent - b.delivered, 0)}</strong></span>
                        </div>
                        {b.status === "AWAITING_APPROVAL" && (
                          <div className="flex gap-1.5">
                            {!info?.precisaAprovacao && (
                              <>
                                <button type="button" onClick={() => { if (confirm(`Aprovar "${b.name}" para ${b.total} contato(s)? Custo previsto ${usd(b.estimatedCostUsd)}.`)) void handleCampaignAction(b.id, "approve") }} disabled={actioningId === b.id}
                                  className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-40">
                                  Aprovar
                                </button>
                                <button type="button" onClick={() => { const m = prompt("Motivo da recusa (a vendedora vai ver):"); if (m?.trim()) void handleCampaignAction(b.id, "reject", m.trim()) }} disabled={actioningId === b.id}
                                  className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-red-600 ring-1 ring-inset ring-red-200 hover:bg-red-50 disabled:opacity-40">
                                  Recusar
                                </button>
                              </>
                            )}
                            {info?.precisaAprovacao && (
                              <button type="button" onClick={() => { if (confirm("Desistir desta transmissão? Ela não será enviada.")) void handleCampaignAction(b.id, "cancel") }} disabled={actioningId === b.id}
                                className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-red-600 ring-1 ring-inset ring-red-200 hover:bg-red-50 disabled:opacity-40">
                                Desistir
                              </button>
                            )}
                          </div>
                        )}
                        {(b.status === "PROCESSING" || b.status === "PENDING") && (
                          <div className="flex gap-1.5">
                            <button type="button" onClick={() => void handleCampaignAction(b.id, "pause")} disabled={actioningId === b.id}
                              className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-200 hover:bg-amber-50 disabled:opacity-40">
                              Pausar
                            </button>
                            <button type="button" onClick={() => { if (confirm("Cancelar esta transmissão? Quem ainda não recebeu não vai receber.")) void handleCampaignAction(b.id, "cancel") }} disabled={actioningId === b.id}
                              className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-red-600 ring-1 ring-inset ring-red-200 hover:bg-red-50 disabled:opacity-40">
                              Cancelar
                            </button>
                          </div>
                        )}
                        {b.status === "PAUSED" && (
                          <div className="flex gap-1.5">
                            <button type="button" onClick={() => void handleCampaignAction(b.id, "resume")} disabled={actioningId === b.id}
                              className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 hover:bg-emerald-50 disabled:opacity-40">
                              Retomar
                            </button>
                            <button type="button" onClick={() => { if (confirm("Cancelar esta transmissão? Quem ainda não recebeu não vai receber.")) void handleCampaignAction(b.id, "cancel") }} disabled={actioningId === b.id}
                              className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-red-600 ring-1 ring-inset ring-red-200 hover:bg-red-50 disabled:opacity-40">
                              Cancelar
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
        </div>

      </div>

      {/* ── Modal de confirmação ── */}
      {showConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 className="text-[15px] font-semibold text-zinc-900">Confirmar transmissão</h2>
            <p className="mt-1 text-[12px] text-zinc-500">Confira antes de enviar — depois de iniciada, dá pra pausar ou cancelar a qualquer momento.</p>

            <div className="mt-4 space-y-2 rounded-xl bg-zinc-50 p-4 text-[13px]">
              <div className="flex justify-between"><span className="text-zinc-500">Destinatários</span><strong className="text-zinc-900">{previsao?.destinatarios ?? recipientCount}</strong></div>
              <div className="flex justify-between"><span className="text-zinc-500">{porModelo ? "Custo previsto" : "Custo previsto na API oficial"}</span><strong className="text-zinc-900">{usd(previsao?.estimatedCostUsd)}</strong></div>
              <div className="flex justify-between"><span className="text-zinc-500">Tempo estimado</span><strong className="text-zinc-900">~{estimateMinutes(previsao?.destinatarios ?? recipientCount)} min</strong></div>
              <div className="flex justify-between"><span className="text-zinc-500">Ritmo de envio</span><strong className="text-zinc-900">{SAFETY.delayMinSec}–{SAFETY.delayMaxSec}s entre mensagens</strong></div>
              <div className="flex justify-between"><span className="text-zinc-500">Limite de segurança</span><strong className="text-zinc-900">{SAFETY.maxPerHour}/hora, {SAFETY.maxPerDay}/dia</strong></div>
            </div>
            <p className="mt-3 text-[11px] text-zinc-500">
              {porModelo
                ? `A Meta cobra em dólar por mensagem entregue (${previsao?.categoria === "UTILITY" ? "utilidade" : "marketing"}). Número inválido não é cobrado.`
                : "Na conexão atual não há cobrança por mensagem; o valor mostra quanto custaria na API oficial da Meta."}
              {previsao?.precisaAprovacao ? " Vai para aprovação do administrador antes de enviar." : ""}
            </p>
            <p className="mt-2 text-[11px] text-zinc-400">
              O envio roda em segundo plano — pode fechar essa tela ou sair do sistema que continua. Se a taxa de erro ficar
              alta, o sistema pausa sozinho por segurança.
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setShowConfirm(false)}
                className="rounded-xl px-4 py-2.5 text-[13px] font-semibold text-zinc-600 hover:bg-zinc-100">
                Voltar
              </button>
              <button type="button" onClick={() => void confirmSend()}
                className="rounded-xl bg-zinc-900 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-zinc-700">
                {previsao?.precisaAprovacao ? "Enviar para aprovação" : "Confirmar e enviar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
