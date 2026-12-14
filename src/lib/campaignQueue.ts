import { prisma } from "@/lib/prisma"
import { sendText, sendMedia, activeProvider } from "@/lib/whatsapp"
import { sendMetaTemplateTexto } from "@/lib/meta"
import { MessageDirection, MessageStatus } from "@/generated/prisma/enums"
import { broadcast } from "@/lib/sse-emitter"
import { redis } from "@/lib/redis"
import { LIMITES_SEGUROS, inicioDoDiaBr, ritmoTransmissao } from "@/lib/bloqueioTransmissao"

// ═══════════════════════════════════════════════════════════════════════════
// Campaign Queue com Proteções Avançadas
// ═══════════════════════════════════════════════════════════════════════════

interface CampaignStats {
  sent: number
  failed: number
  blocked: number
  total: number
  errorRate: number
  deliveryRate: number
}

function humanDelay(minSec: number, maxSec: number): Promise<void> {
  const ms = Math.floor(Math.random() * (maxSec - minSec) * 1000) + minSec * 1000
  return new Promise((r) => setTimeout(r, ms))
}

// ─── Ritmo GLOBAL das transmissões ──────────────────────────────────────────
// Cada transmissão já espera 45–120 s entre um envio e outro, mas duas ou três
// transmissões rodando ao mesmo tempo somavam os envios: o número disparava 2 ou
// 3 vezes mais rápido. Aqui todas passam pela mesma "catraca": um envio de
// transmissão por vez, com o intervalo mínimo contado a partir do último envio
// de QUALQUER transmissão.
const CHAVE_VEZ = "transmissao:vez"
const CHAVE_ULTIMO = "transmissao:ultimo-envio"

async function esperarVezGlobal(): Promise<void> {
  for (;;) {
    if ((await redis.incr(CHAVE_VEZ)) === 1) {
      await redis.expire(CHAVE_VEZ, 600) // trava esquecida (reinício no meio) se solta sozinha
      const ultimo = Number((await redis.get(CHAVE_ULTIMO)) ?? 0)
      const falta = ultimo + ritmoTransmissao().delayMin * 1000 - Date.now()
      if (falta > 0) await new Promise((r) => setTimeout(r, falta))
      return
    }
    await new Promise((r) => setTimeout(r, 5_000))
  }
}

async function liberarVezGlobal(): Promise<void> {
  await redis.set(CHAVE_ULTIMO, String(Date.now()))
  await redis.del(CHAVE_VEZ)
}

// Envios de transmissão FEITOS hoje (horário de Brasília), somando todas as transmissões.
export async function enviosDeTransmissaoHoje(): Promise<number> {
  return prisma.campaignLog.count({ where: { sentAt: { gte: inicioDoDiaBr() } } })
}

async function getCampaignStats(campaignId: string): Promise<CampaignStats> {
  const logs = await prisma.campaignLog.findMany({
    where: { campaignId },
    select: { status: true, sentAt: true, blockedByContact: true },
  })

  const total = logs.length
  // A message counts as "sent" once it left the system, even if it later
  // transitioned to DELIVERED/READ via receipts.
  const sent = logs.filter((l) => l.sentAt !== null).length
  const failed = logs.filter((l) => l.status === "FAILED").length
  const blocked = logs.filter((l) => l.blockedByContact).length

  return {
    sent,
    failed,
    blocked,
    total,
    errorRate: total > 0 ? (failed / total) * 100 : 0,
    deliveryRate: total > 0 ? (sent / total) * 100 : 0,
  }
}

async function shouldPauseCampaign(campaignId: string, stats: CampaignStats): Promise<boolean> {
  // Pausa se taxa de erro > 20%
  if (stats.errorRate > 20) {
    console.warn(`[Campaign ${campaignId}] Taxa de erro alta: ${stats.errorRate.toFixed(1)}%`)
    return true
  }

  // Pausa se taxa de bloqueio > 5%
  const blockRate = stats.total > 0 ? (stats.blocked / stats.total) * 100 : 0
  if (blockRate > 5) {
    console.warn(`[Campaign ${campaignId}] Taxa de bloqueio alta: ${blockRate.toFixed(1)}%`)
    return true
  }

  return false
}

async function checkRateLimits(campaignId: string): Promise<boolean> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { maxPerDay: true, maxPerHour: true, createdAt: true },
  })

  if (!campaign) return false

  const now = new Date()
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000)
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000)

  const sentLastHour = await prisma.campaignLog.count({
    where: {
      campaignId,
      sentAt: { gte: hourAgo },
    },
  })

  const sentLastDay = await prisma.campaignLog.count({
    where: {
      campaignId,
      sentAt: { gte: dayAgo },
    },
  })

  if (sentLastHour >= campaign.maxPerHour) {
    console.warn(`[Campaign ${campaignId}] Limite por hora atingido: ${sentLastHour}/${campaign.maxPerHour}`)
    return false
  }

  if (sentLastDay >= campaign.maxPerDay) {
    console.warn(`[Campaign ${campaignId}] Limite por dia atingido: ${sentLastDay}/${campaign.maxPerDay}`)
    return false
  }

  return true
}

// Estados que o loop deve INTERROMPER se encontrar (setados por fora, via
// pausar/cancelar manual). Diferente do PENDING+pausedAt automático (rate
// limit), que quem retoma é o campaignResumer.
async function wasStoppedExternally(campaignId: string): Promise<boolean> {
  const c = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { status: true } })
  return c?.status === "PAUSED" || c?.status === "CANCELLED"
}

export async function processCampaign(campaignId: string): Promise<void> {
  try {
    const current = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { status: true } })
    // Não reativa campanha que a vendedora pausou/cancelou de propósito —
    // só PENDING (nova ou auto-pausada por rate-limit) pode iniciar/retomar.
    // Aguardando aprovação/recusada nunca envia.
    if (!current || (current.status !== "PENDING" && current.status !== "PROCESSING")) return

    await prisma.campaign.update({
      where: { id: campaignId },
      data: { status: "PROCESSING", pausedAt: null },
    })

    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { messageText: true, mediaUrl: true, mediaType: true, delayMin: true, delayMax: true, createdById: true, templateName: true, templateLang: true, templateParams: true },
    })

    if (!campaign) return

    // Quem pediu "SAIR"/"parar" depois que a transmissão foi criada sai da
    // fila antes de começar (apagar não conta como falha nas estatísticas).
    const tirados = await prisma.campaignLog.deleteMany({
      where: { campaignId, status: "PENDING", contact: { optOutAt: { not: null } } },
    })
    if (tirados.count > 0) console.log(`[Campaign ${campaignId}] ${tirados.count} contato(s) pediram pra não receber — retirados`)

    // Conferência de novo na hora do envio (a transmissão pode ter esperado
    // aprovação): quem não mandou mensagem para a FRT nos últimos 30 dias —
    // ou nunca conversou — sai da fila e NÃO recebe.
    const desde = new Date(Date.now() - LIMITES_SEGUROS.diasConversa * 86_400_000)
    const semConversa = await prisma.campaignLog.deleteMany({
      where: { campaignId, status: "PENDING", contact: { messages: { none: { direction: MessageDirection.INBOUND, createdAt: { gte: desde } } } } },
    })
    if (semConversa.count > 0) console.warn(`[Campaign ${campaignId}] ${semConversa.count} contato(s) sem conversa nos últimos ${LIMITES_SEGUROS.diasConversa} dias — retirados (não recebem)`)

    const logs = await prisma.campaignLog.findMany({
      where: { campaignId, status: "PENDING" },
      include: { contact: { select: { id: true, whatsappId: true, name: true } } },
    })

    console.log(`[Campaign ${campaignId}] Processando ${logs.length} mensagens`)

    for (const log of logs) {
      // Pausa/cancelamento manual (botão na tela) — para o loop sem
      // sobrescrever o status que a pessoa já escolheu.
      if (await wasStoppedExternally(campaignId)) {
        console.log(`[Campaign ${campaignId}] Interrompida manualmente`)
        return
      }

      // Verifica limites de rate
      const canSend = await checkRateLimits(campaignId)
      if (!canSend) {
        console.log(`[Campaign ${campaignId}] Rate limit atingido. Pausando...`)
        await prisma.campaign.update({
          where: { id: campaignId },
          data: { status: "PENDING", pausedAt: new Date() },
        })
        return
      }

      // Verifica saúde da campanha
      const stats = await getCampaignStats(campaignId)
      const shouldPause = await shouldPauseCampaign(campaignId, stats)
      if (shouldPause) {
        await prisma.campaign.update({
          where: { id: campaignId },
          data: {
            status: "FAILED",
            pausedAt: new Date(),
            errorCount: stats.failed,
            deliveryRate: stats.deliveryRate,
          },
        })
        console.error(`[Campaign ${campaignId}] Campanha pausada por segurança`)
        return
      }

      // Teto diário GLOBAL pelo envio de verdade (não pelo dia em que a transmissão foi criada):
      // passou de 100 hoje, para e o retomador tenta de novo depois (no dia seguinte libera).
      if ((await enviosDeTransmissaoHoje()) >= LIMITES_SEGUROS.maxPorDia) {
        console.warn(`[Campaign ${campaignId}] Teto diário de ${LIMITES_SEGUROS.maxPorDia} envios de transmissão atingido. Pausando até amanhã.`)
        await prisma.campaign.update({ where: { id: campaignId }, data: { status: "PENDING", pausedAt: new Date() } })
        return
      }

      // Um envio de transmissão por vez, no sistema todo.
      await esperarVezGlobal()
      if (await wasStoppedExternally(campaignId)) { await redis.del(CHAVE_VEZ); return }

      // Personaliza mensagem com nome do contato
      const personalizedMessage = campaign.messageText.replace(/\{nome\}/gi, log.contact.name)

      try {
        // Envia pelo dispatcher (lib/whatsapp), que respeita o provedor ativo
        // (Z-API ou Evolution). Antes o disparo era cravado na Evolution, o que
        // fazia TODA transmissao falhar quando o provedor conectado era a Z-API.
        const hasMedia = Boolean(campaign.mediaUrl && campaign.mediaType)
        // API oficial: manda o MODELO aprovado ("{nome}" nos campos vira o nome do cliente).
        const porModelo = Boolean(campaign.templateName) && activeProvider() === "meta"
        const r = porModelo
          ? await sendMetaTemplateTexto(
              log.contact.whatsappId,
              campaign.templateName as string,
              campaign.templateLang ?? "pt_BR",
              campaign.templateParams.map((v) => v.replace(/\{nome\}/gi, log.contact.name)),
            )
          : hasMedia
          ? await sendMedia({
              whatsappId: log.contact.whatsappId,
              filename: (campaign.mediaUrl as string).replace(/^\/api\/media\//, ""),
              mimetype: campaign.mediaType as string,
              caption: personalizedMessage,
              fileName: (campaign.mediaUrl as string).split("/").pop() ?? undefined,
            })
          : await sendText(log.contact.whatsappId, personalizedMessage)
        const ok = r.ok
        const messageId = r.messageId
        await prisma.campaignLog.update({
          where: { id: log.id },
          data: {
            status: ok ? "SENT" : "FAILED",
            sentAt: ok ? new Date() : null,
            messageKeyId: messageId,
            errorMsg: ok ? null : (r.errorMsg ?? "Falha no envio"),
          },
        })

        if (ok) {
          // Grava a mensagem da transmissão no HISTÓRICO do chat do contato.
          // Sem isso, quando o cliente respondia, o agente via só a resposta
          // "do nada", sem saber de qual campanha veio a conversa.
          try {
            const saved = await prisma.message.create({
              data: {
                body: personalizedMessage,
                direction: MessageDirection.OUTBOUND,
                status: MessageStatus.SENT,
                contactId: log.contact.id,
                agentId: campaign.createdById ?? null,
                isBroadcast: true,
                ...(messageId ? { whatsappKeyId: messageId } : {}),
                ...(hasMedia ? { mediaUrl: campaign.mediaUrl, mediaType: campaign.mediaType } : {}),
              },
            })
            const contactFull = await prisma.contact.findUnique({
              where: { id: log.contact.id },
              select: { id: true, whatsappId: true, name: true, profilePhotoUrl: true, chatStatus: true, assignedUserId: true },
            })
            if (contactFull) {
              broadcast({
                type: "new_message",
                data: {
                  id: saved.id, body: saved.body, direction: saved.direction,
                  status: saved.status, createdAt: saved.createdAt.toISOString(),
                  agentId: saved.agentId, contactId: saved.contactId,
                  mediaUrl: saved.mediaUrl, mediaType: saved.mediaType,
                  contact: contactFull,
                },
              }, contactFull.assignedUserId)
            }
          } catch (err) {
            // Duplicata de whatsappKeyId (retry) ou afim — não derruba a campanha.
            console.warn(`[Campaign ${campaignId}] mensagem enviada mas não gravada no chat:`, err instanceof Error ? err.message : err)
          }
          console.log(`[Campaign ${campaignId}] ✓ Enviado para ${log.contact.name}`)
        } else {
          console.warn(`[Campaign ${campaignId}] ✗ Falha ao enviar para ${log.contact.name}`)
        }
      } catch (err) {
        await prisma.campaignLog.update({
          where: { id: log.id },
          data: {
            status: "FAILED",
            errorMsg: err instanceof Error ? err.message : "Erro desconhecido",
          },
        })
        console.error(`[Campaign ${campaignId}] Erro ao enviar para ${log.contact.name}:`, err)
      }

      await liberarVezGlobal()

      // Delay humanizado configurável
      await humanDelay(campaign.delayMin, campaign.delayMax)
    }

    // Atualiza estatísticas finais
    const finalStats = await getCampaignStats(campaignId)
    await prisma.campaign.update({
      where: { id: campaignId },
      data: {
        status: "COMPLETED",
        errorCount: finalStats.failed,
        deliveryRate: finalStats.deliveryRate,
      },
    })

    console.log(`[Campaign ${campaignId}] ✓ Concluída - ${finalStats.sent}/${finalStats.total} enviadas`)
  } catch (err) {
    await prisma.campaign
      .update({ where: { id: campaignId }, data: { status: "FAILED" } })
      .catch(() => null)
    console.error("[campaignQueue] fatal error:", err)
  }
}
