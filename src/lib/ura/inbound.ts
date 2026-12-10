// ═══════════════════════════════════════════════════════════════════════════
// URA inbound handler. Antes vivia inline em /api/webhooks/evolution; agora
// é chamado pelo worker da fila para que o webhook responda em ms e a URA
// rode em background (sobrevivendo a restart).
//
// Comportamento idêntico ao da versão anterior — só a forma de execução muda
// (queue worker em vez de await inline).
// ═══════════════════════════════════════════════════════════════════════════

import { prisma } from "@/lib/prisma"
import { ChatStatus, MessageDirection, MessageStatus } from "@/generated/prisma/enums"
import { broadcast } from "@/lib/sse-emitter"
import { sendText as sendWhatsAppText } from "@/lib/whatsapp"
import { getUraConfigCached } from "@/lib/ura"
import { isBusinessHour } from "@/lib/businessHours"
import { avisarDonaDoLead, distribuirLeadDoSite, ehLeadDoSite } from "@/lib/leadSite"
import { markWaitingForAgent, assignAgent } from "@/lib/serviceTracking"
import { BusinessHoursValidator } from "@/lib/ura/businessHours"
import { tentarAtendenteVirtual, avisarFerias } from "@/lib/atendenteVirtual"
import { feriasParaContato } from "@/lib/ferias"
import {
  markAwaitingSubMenu,
  getAwaitingSubMenu,
  clearAwaitingSubMenu,
  getAgentsForSubMenu,
  buildSubMenu,
  pickAgentByDigit,
  SUB_MENU_BY_DEPARTMENT,
} from "@/lib/ura/subMenuFlow"

interface ContactSnapshot {
  id: string
  whatsappId: string
  name: string
  profilePhotoUrl: string | null
  chatStatus: ChatStatus
  assignedUserId: string | null
}

async function sendUraMessage(contact: ContactSnapshot, text: string): Promise<void> {
  // Usa dispatcher (Z-API ou Evolution conforme env) e captura messageId
  // para que ticks ✓/✓✓/✓✓ azul funcionem nas mensagens da URA também.
  const result = await sendWhatsAppText(contact.whatsappId, text)
  const saved = await prisma.message.create({
    data: {
      body: text,
      direction: MessageDirection.OUTBOUND,
      status: result.ok ? MessageStatus.SENT : MessageStatus.FAILED,
      contactId: contact.id,
      ...(result.messageId ? { whatsappKeyId: result.messageId } : {}),
    },
  })
  broadcast({
    type: "new_message",
    data: {
      id: saved.id, body: saved.body, direction: saved.direction,
      status: saved.status, createdAt: saved.createdAt.toISOString(),
      agentId: null, contactId: contact.id, contact,
    },
  })
}

export async function handleInboundForUra(
  whatsappId: string,
  inboundText: string,
  // true = o atendente virtual já tentou e não conseguiu; segue o fluxo normal.
  semAtendenteVirtual = false,
): Promise<void> {
  // Pega o estado atual do contato — pode ter mudado desde o webhook (agente
  // assumiu, etc). Sempre buscar fresco antes de mexer.
  const contact = await prisma.contact.findUnique({
    where: { whatsappId },
    select: {
      id: true, whatsappId: true, name: true, profilePhotoUrl: true,
      chatStatus: true, assignedUserId: true,
    },
  })
  if (!contact) return

  // Tem agente? URA não faz nada. (Cliente do site que já tem vendedora: a tela DELA
  // trava com "atender agora", no horário — a carteira é respeitada.)
  if (contact.assignedUserId !== null) {
    if (ehLeadDoSite(inboundText)) {
      const cfgLead = await getUraConfigCached()
      if ((cfgLead.isActive ? isBusinessHour(cfgLead) : "OPEN") === "OPEN") await avisarDonaDoLead(contact.id, contact.assignedUserId, inboundText)
    }
    return
  }

  if (contact.whatsappId.endsWith("@g.us")) return
  const digits = contact.whatsappId.replace("@s.whatsapp.net", "")
  if (digits.length > 13) return

  // Cliente do SITE (veio pelo MAX) no horário de atendimento: sem menu da URA, vai
  // direto para a próxima vendedora do rodízio, com a tela dela travada ("atender agora").
  if (
    ehLeadDoSite(inboundText) &&
    (contact.chatStatus === ChatStatus.IDLE || contact.chatStatus === ChatStatus.IN_URA || contact.chatStatus === ChatStatus.WAITING_AGENT)
  ) {
    const cfgLead = await getUraConfigCached()
    const aberto = (cfgLead.isActive ? isBusinessHour(cfgLead) : "OPEN") === "OPEN"
    if (aberto && !(await feriasParaContato(contact.whatsappId)) && (await distribuirLeadDoSite(contact, inboundText))) return
  }

  // FÉRIAS COLETIVAS: não há equipe nem fila para escolher. O assistente virtual conversa
  // (informa as férias, a volta e o envio dos pedidos, e agenda o retorno); se ele não puder,
  // o cliente recebe o aviso fixo de férias. O menu da URA não é enviado no período.
  if (await feriasParaContato(contact.whatsappId)) {
    if (!semAtendenteVirtual) {
      const assumiu = await tentarAtendenteVirtual(contact, "FERIAS", () => avisarFerias(contact))
      if (assumiu) return
    }
    await avisarFerias(contact)
    return
  }

  // Fora do expediente (noite, fim de semana, almoço): o atendente virtual
  // conversa com o cliente no lugar do aviso automático. Se estiver desligado
  // ou falhar, cai no fluxo de sempre logo abaixo.
  if (
    !semAtendenteVirtual &&
    (contact.chatStatus === ChatStatus.IDLE || contact.chatStatus === ChatStatus.WAITING_AGENT)
  ) {
    const cfgAv = await getUraConfigCached()
    const expediente = cfgAv.isActive ? isBusinessHour(cfgAv) : "OPEN"
    if (expediente !== "OPEN") {
      const assumiu = await tentarAtendenteVirtual(
        contact,
        expediente === "LUNCH" ? "ALMOCO" : "NOITE",
        () => handleInboundForUra(whatsappId, inboundText, true),
      )
      if (assumiu) return
    }
  }

  // Mensagem só de mídia (áudio/foto/vídeo/doc sem caption) NÃO dispara URA.
  // Quem manda áudio quer falar com humano, não escolher menu. Manda direto
  // pra fila de WAITING_AGENT pra um agente assumir e ouvir.
  //
  // MAS: se o cliente já está NO MEIO do menu (IN_URA, aguardando ele digitar
  // uma opção — ex: mandou o print do carrinho como referência antes de
  // escolher o setor), NÃO pula pra fila aqui. Isso já causou um bug real:
  // cliente mandava uma imagem e, 2-3s depois, o número da opção — mas como
  // o contato já tinha virado WAITING_AGENT (sem departamento) por causa da
  // imagem, o dígito seguinte era descartado (não existe tratamento de opção
  // em WAITING_AGENT) e o cliente ficava sem setor, preso na fila geral.
  if (!inboundText.trim()) {
    if (contact.chatStatus === ChatStatus.IDLE) {
      await prisma.contact.update({
        where: { id: contact.id },
        data: {
          chatStatus: ChatStatus.WAITING_AGENT,
          waitingAgentSince: new Date(),
        },
      })
    }
    return
  }

  const cfg = await getUraConfigCached()
  if (!cfg.isActive) return

  // digit → opção completa (label + targetDepartment) pra rotear ao setor certo.
  const optionMap = Object.fromEntries(cfg.options.map((o) => [o.digit, o]))

  if (contact.chatStatus === ChatStatus.IDLE) {
    const bizStatus = isBusinessHour(cfg)

    if (bizStatus === "CLOSED") {
      if (cfg.outOfOfficeMessage) {
        // Dizer que está fechado sem dizer até quando deixa o cliente no
        // escuro. Mesmo texto que o contato COM vendedora recebe (webhook),
        // pra ninguém ter duas experiências diferentes.
        const { nextOpenTime } = await BusinessHoursValidator.check()
        const volta = BusinessHoursValidator.formatNextOpenTime(nextOpenTime)
        await sendUraMessage(
          contact,
          `${cfg.outOfOfficeMessage}\n\n🕐 Voltamos ${volta} e entraremos em contato com você.`,
        )
      }
      return
    }
    if (bizStatus === "LUNCH") {
      if (cfg.lunchMessage) await sendUraMessage(contact, cfg.lunchMessage)
      return
    }

    await prisma.contact.update({ where: { id: contact.id }, data: { chatStatus: ChatStatus.IN_URA } })
    await sendUraMessage(contact, cfg.greetingText)
    return
  }

  if (contact.chatStatus === ChatStatus.IN_URA) {
    // ─── Sub-fluxo: aguardando escolha do atendente ────────────────────────
    // Setado logo apos o cliente escolher setor com sub-menu (Vendas ou
    // Assistencia). Proxima msg dele deve ser o numero. Se acertar, atribui
    // direto (cliente escolheu, pula fila). Se errar, mostra menu de novo.
    const awaitingDepartments = await getAwaitingSubMenu(contact.whatsappId)
    if (awaitingDepartments) {
      // Reconstroi a config do sub-menu a partir do primeiro dept guardado.
      // Tolerante a menu antigo (guardado antes de um departamento entrar na lista).
      const cfgKey = Object.keys(SUB_MENU_BY_DEPARTMENT).find((k) =>
        awaitingDepartments.every(
          (d) => SUB_MENU_BY_DEPARTMENT[k].departments.includes(d),
        ),
      )
      const subCfg = cfgKey ? SUB_MENU_BY_DEPARTMENT[cfgKey] : null
      const agents = await getAgentsForSubMenu(awaitingDepartments)
      if (agents.length === 0 || !subCfg) {
        // Ninguem ativo agora ou config sumiu — cai na fila padrao do 1o dept.
        await clearAwaitingSubMenu(contact.whatsappId)
        await markWaitingForAgent(contact.id, awaitingDepartments[0])
        await sendUraMessage(
          contact,
          "✅ Recebido!\nUm de nossos atendentes já vai te responder. 🙏",
        )
        return
      }
      // "0" = voltar: abandona o sub-menu e mostra de novo o menu principal.
      if (inboundText.trim() === "0") {
        await clearAwaitingSubMenu(contact.whatsappId)
        await sendUraMessage(contact, cfg.greetingText)
        return
      }
      const picked = pickAgentByDigit(agents, inboundText)
      if (!picked) {
        await sendUraMessage(
          contact,
          "⚠️ Não entendi. Por favor, escolha o número da opção:\n\n" +
          buildSubMenu(agents, subCfg),
        )
        return
      }
      await clearAwaitingSubMenu(contact.whatsappId)
      await assignAgent(contact.id, picked.id)
      const prefix = subCfg.prefixByDept?.[picked.department] ?? ""
      await sendUraMessage(
        contact,
        `✅ Você escolheu *${prefix}${picked.name}*.\nJá vai te responder. 🙏`,
      )
      // Notifica o agente escolhido via SSE (chat abre em tempo real).
      broadcast({
        type: "new_message",
        data: {
          id: `ura-route-${contact.id}-${Date.now()}`,
          body: "[URA] Cliente te escolheu no menu",
          direction: MessageDirection.INBOUND,
          status: MessageStatus.DELIVERED,
          createdAt: new Date().toISOString(),
          agentId: null,
          contactId: contact.id,
          contact: { ...contact, assignedUserId: picked.id, chatStatus: ChatStatus.IN_SERVICE },
        },
      }, picked.id)
      return
    }

    const option = inboundText.trim()
    const chosen = optionMap[option]
    if (chosen) {
      // Setores com sub-menu (Vendas, Assistencia): cliente escolhe qual
      // atendente. Demais setores: vao direto pra Fila de espera.
      const subCfg = SUB_MENU_BY_DEPARTMENT[chosen.targetDepartment]
      if (subCfg) {
        const agents = await getAgentsForSubMenu(subCfg.departments)
        if (agents.length === 0) {
          // Sem agente cadastrado — cai direto na fila do setor.
          await markWaitingForAgent(contact.id, chosen.targetDepartment)
          await sendUraMessage(
            contact,
            `✅ Você selecionou *${chosen.label}*.\nUm de nossos atendentes já vai te responder. 🙏`,
          )
          return
        }
        await markAwaitingSubMenu(contact.whatsappId, subCfg.departments)
        await sendUraMessage(contact, buildSubMenu(agents, subCfg))
        return
      }

      // Demais setores: sempre vai pra Fila de espera com o setor escolhido.
      await markWaitingForAgent(contact.id, chosen.targetDepartment)
      await sendUraMessage(
        contact,
        `✅ Você selecionou *${chosen.label}*.\nUm de nossos atendentes já vai te responder. 🙏`,
      )
    } else {
      await sendUraMessage(contact, `⚠️ Opção inválida. Por favor, escolha:\n\n${cfg.greetingText}`)
    }
  }
  // WAITING_AGENT / IN_SERVICE: nada a fazer.
}
