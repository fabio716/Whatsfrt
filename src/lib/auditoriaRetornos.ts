import { prisma } from "@/lib/prisma"
import { redis } from "@/lib/redis"
import { MessageDirection } from "@/generated/prisma/enums"
import { sendPushToUsers } from "@/lib/push"
import { enviarEmail } from "@/lib/email"

// ─── Auditoria dos retornos ─────────────────────────────────────────────────
// Para cada retorno de um dia: foi feito NO HORÁRIO (até 15 min depois), COM ATRASO, NÃO FEITO
// ou ainda PENDENTE. "Feito" = concluído no sistema OU alguém da equipe escreveu para o cliente
// a partir de 30 min antes do horário (mensagem de transmissão e do MAX não contam).

const FUSO_MS = 3 * 60 * 60 * 1000
export const TOLERANCIA_NO_HORARIO_MS = 15 * 60_000

export type SituacaoRetorno = "no_horario" | "atrasado" | "nao_feito" | "pendente"
export interface LinhaAuditoria {
  id: string
  horario: string // ISO
  agenteId: string
  agente: string
  contactId: string
  cliente: string
  viaMax: boolean
  urgente: boolean
  situacao: SituacaoRetorno
  feitoEm: string | null // ISO: conclusão ou 1ª mensagem da equipe
  atrasoMin: number | null
  como: "concluido" | "mensagem" | null
}

function limitesDoDia(dia: string): { ini: Date; fim: Date } {
  const ini = new Date(`${dia}T00:00:00.000Z`).getTime() + FUSO_MS
  return { ini: new Date(ini), fim: new Date(ini + 24 * 60 * 60 * 1000) }
}
export function hojeBR(): string {
  return new Date(Date.now() - FUSO_MS).toISOString().slice(0, 10)
}

// dia = "AAAA-MM-DD" (Brasília). Filtros opcionais: agente, faixa de hora (0–23).
export async function auditarRetornos(dia: string, filtros: { agenteId?: string; deHora?: number; ateHora?: number } = {}): Promise<LinhaAuditoria[]> {
  const { ini, fim } = limitesDoDia(dia)
  const lista = await prisma.contactReminder.findMany({
    where: { dueAt: { gte: ini, lt: fim }, contact: { deletedAt: null }, ...(filtros.agenteId ? { userId: filtros.agenteId } : {}) },
    orderBy: { dueAt: "asc" },
    take: 2000,
    select: { id: true, dueAt: true, doneAt: true, note: true, userId: true, user: { select: { name: true } }, contact: { select: { id: true, name: true } } },
  })
  const doDia = lista.filter((r) => {
    const h = new Date(r.dueAt.getTime() - FUSO_MS).getUTCHours()
    return (filtros.deHora === undefined || h >= filtros.deHora) && (filtros.ateHora === undefined || h <= filtros.ateHora)
  })
  // 1ª mensagem de uma pessoa da equipe para cada cliente, a partir de 30 min antes do horário.
  const msgs = doDia.length
    ? await prisma.message.findMany({
        where: {
          contactId: { in: [...new Set(doDia.map((r) => r.contact.id))] },
          direction: MessageDirection.OUTBOUND, agentId: { not: null }, viaAtendente: false, isBroadcast: false,
          createdAt: { gte: new Date(ini.getTime() - 30 * 60_000), lt: new Date(fim.getTime() + 24 * 60 * 60 * 1000) },
        },
        orderBy: { createdAt: "asc" },
        select: { contactId: true, createdAt: true },
      })
    : []
  const agora = Date.now()
  return doDia.map((r) => {
    const desde = r.dueAt.getTime() - 30 * 60_000
    const msg = msgs.find((m) => m.contactId === r.contact.id && m.createdAt.getTime() >= desde)
    const opcoes = [r.doneAt ? { t: r.doneAt.getTime(), como: "concluido" as const } : null, msg ? { t: msg.createdAt.getTime(), como: "mensagem" as const } : null]
      .filter((x): x is { t: number; como: "concluido" | "mensagem" } => x !== null)
      .sort((a, b) => a.t - b.t)
    const feito = opcoes[0] ?? null
    const limite = r.dueAt.getTime() + TOLERANCIA_NO_HORARIO_MS
    const situacao: SituacaoRetorno = feito
      ? (feito.t <= limite ? "no_horario" : "atrasado")
      : (agora > limite ? "nao_feito" : "pendente")
    return {
      id: r.id, horario: r.dueAt.toISOString(), agenteId: r.userId, agente: r.user.name, contactId: r.contact.id, cliente: r.contact.name,
      viaMax: r.note.trim().startsWith("🤖"), urgente: /URGENTE/i.test(r.note), situacao,
      feitoEm: feito ? new Date(feito.t).toISOString() : null,
      atrasoMin: feito && feito.t > limite ? Math.round((feito.t - r.dueAt.getTime()) / 60_000) : null,
      como: feito?.como ?? null,
    }
  })
}

export interface ResumoAgente { agenteId: string; agente: string; total: number; no_horario: number; atrasado: number; nao_feito: number; pendente: number }
export function resumirPorAgente(linhas: LinhaAuditoria[]): ResumoAgente[] {
  const m = new Map<string, ResumoAgente>()
  for (const l of linhas) {
    const r = m.get(l.agenteId) ?? { agenteId: l.agenteId, agente: l.agente, total: 0, no_horario: 0, atrasado: 0, nao_feito: 0, pendente: 0 }
    r.total++; r[l.situacao]++
    m.set(l.agenteId, r)
  }
  return [...m.values()].sort((a, b) => b.nao_feito - a.nao_feito || a.agente.localeCompare(b.agente))
}

async function destinosAdmin(): Promise<{ ids: string[]; emails: string[] }> {
  const admins = await prisma.user.findMany({ where: { role: "ADMIN", isActive: true }, select: { id: true, email: true, emailAvisos: true } })
  const extra = (process.env.EMAIL_AVISOS_ADMIN ?? "").split(/[,;\s]+/).filter(Boolean)
  return { ids: admins.map((a) => a.id), emails: [...admins.map((a) => a.emailAvisos || a.email), ...extra] }
}
const horaBr = (iso: string | Date) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })
const site = () => process.env.APP_URL?.replace(/\/$/, "") || "https://frtwhats.com"

// ─── Relatório do dia (18h, dias úteis): push + e-mail para os administradores ──
export async function relatorioDoDiaSeHora(): Promise<void> {
  const agora = new Date(Date.now() - FUSO_MS)
  const diaSemana = agora.getUTCDay()
  if (diaSemana === 0 || diaSemana === 6 || agora.getUTCHours() !== 18) return
  const dia = agora.toISOString().slice(0, 10)
  if (!(await redis.setNx(`auditoria:relatorio:${dia}`, "1", 26 * 60 * 60))) return
  const linhas = await auditarRetornos(dia)
  if (!linhas.length) return
  const resumo = resumirPorAgente(linhas)
  const naoFeitos = linhas.filter((l) => l.situacao === "nao_feito")
  const { ids, emails } = await destinosAdmin()
  const total = (k: keyof Omit<ResumoAgente, "agenteId" | "agente">) => resumo.reduce((s, r) => s + r[k], 0)
  await sendPushToUsers(ids, {
    title: `📋 Retornos de hoje: ${total("no_horario")} no horário · ${total("atrasado")} atrasados · ${total("nao_feito")} não feitos`,
    body: naoFeitos.length ? `Não feitos: ${resumo.filter((r) => r.nao_feito).map((r) => `${r.agente} (${r.nao_feito})`).join(", ")}` : "Todos os retornos do dia foram feitos. 👏",
    tag: `auditoria-${dia}`,
    url: `/admin/auditoria-retornos?dia=${dia}`,
  }).catch(() => {})
  const texto = [
    `Auditoria dos retornos de ${dia.split("-").reverse().join("/")}`,
    "",
    ...resumo.map((r) => `${r.agente}: ${r.total} retornos · ${r.no_horario} no horário · ${r.atrasado} atrasados · ${r.nao_feito} NÃO FEITOS · ${r.pendente} pendentes`),
    "",
    naoFeitos.length ? "Retornos NÃO feitos:" : "Nenhum retorno deixou de ser feito.",
    ...naoFeitos.map((l) => `- ${horaBr(l.horario)} · ${l.cliente} · ${l.agente}${l.urgente ? " · URGENTE" : ""}`),
    "",
    `Ver no painel: ${site()}/admin/auditoria-retornos?dia=${dia}`,
  ].join("\n")
  await enviarEmail(emails, `📋 Auditoria dos retornos ${dia.split("-").reverse().join("/")}: ${total("nao_feito")} não feitos`, texto).catch(() => false)
}

// ─── 2º nível: 1 h de atraso → cobertura (outra pessoa do mesmo setor) + admin por e-mail ──
// Só retornos do MAX (cliente esperando), já avisados no 1º nível (30 min), sem conclusão e sem
// ninguém da equipe ter escrito para o cliente. Uma vez por retorno.
export async function coberturaDeAtrasados(): Promise<void> {
  const agora = Date.now()
  const lista = await prisma.contactReminder.findMany({
    where: {
      doneAt: null, note: { startsWith: "🤖" },
      escalonadoAt: { lte: new Date(agora - 30 * 60_000) },
      dueAt: { lte: new Date(agora - 60 * 60_000), gte: new Date(agora - 24 * 60 * 60 * 1000) },
      contact: { deletedAt: null },
    },
    take: 30,
    select: { id: true, dueAt: true, note: true, userId: true, user: { select: { name: true, department: true } }, contact: { select: { id: true, name: true } } },
  })
  if (!lista.length) return
  const { ids: adminIds, emails } = await destinosAdmin()
  for (const r of lista) {
    if (!(await redis.setNx(`auditoria:cobertura:${r.id}`, "1", 3 * 24 * 60 * 60))) continue
    const escreveu = await prisma.message.findFirst({
      where: { contactId: r.contact.id, direction: MessageDirection.OUTBOUND, agentId: { not: null }, viaAtendente: false, isBroadcast: false, createdAt: { gte: new Date(r.dueAt.getTime() - 30 * 60_000) } },
      select: { id: true },
    })
    if (escreveu) continue
    // Cobertura: quem do mesmo setor tem MENOS retornos abertos (nunca a própria pessoa).
    const colegas = r.user.department
      ? await prisma.user.findMany({ where: { isActive: true, department: r.user.department, id: { not: r.userId } }, select: { id: true, name: true } })
      : []
    let cobertura: { id: string; name: string } | null = null
    let menor = Infinity
    for (const c of colegas) {
      const n = await prisma.contactReminder.count({ where: { userId: c.id, doneAt: null } })
      if (n < menor) { menor = n; cobertura = c }
    }
    if (cobertura) {
      await prisma.contactReminder.update({
        where: { id: r.id },
        data: { userId: cobertura.id, cienteAt: null, note: `${r.note}\n↪ Passado para ${cobertura.name} (cobertura): ${r.user.name} não fez em 1 h.`.slice(0, 2000) },
      })
      sendPushToUsers([cobertura.id], {
        title: "🚨 Retorno passado para você (cobertura)",
        body: `${r.contact.name} esperava retorno às ${horaBr(r.dueAt)} e ainda não foi atendido. Faça agora.`,
        tag: `cobertura-${r.id}`, url: `/admin/chats?contact=${r.contact.id}`,
      }).catch(() => {})
    }
    const quem = cobertura ? `passado para ${cobertura.name}` : "sem outra pessoa no setor para cobrir"
    sendPushToUsers(adminIds, {
      title: `🚨 Retorno 1 h atrasado: ${r.user.name}`,
      body: `${r.contact.name} (${horaBr(r.dueAt)}) — ${quem}.`,
      tag: `cobertura-${r.id}`, url: `/admin/chats?contact=${r.contact.id}`,
    }).catch(() => {})
    void enviarEmail(emails, `🚨 Retorno 1 h atrasado: ${r.contact.name} (${r.user.name})`,
      `O cliente ${r.contact.name} esperava retorno às ${horaBr(r.dueAt)}, com ${r.user.name}, e ninguém da equipe falou com ele em 1 hora.\n\nSituação: ${quem}.\n\nConversa: ${site()}/admin/chats?contact=${r.contact.id}`).catch(() => false)
  }
}
