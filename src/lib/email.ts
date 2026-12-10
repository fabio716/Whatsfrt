// ═══════════════════════════════════════════════════════════════════════════
// Envio de e-mail (SMTP). Sem SMTP_HOST/SMTP_USER/SMTP_PASS configurados, não
// envia e não quebra nada (o aviso continua dentro do sistema).
// Senha só no .env do servidor (read -s), nunca no git.
// ═══════════════════════════════════════════════════════════════════════════
import nodemailer from "nodemailer"

export function emailConfigurado(): boolean {
  return Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim())
}

let transporte: nodemailer.Transporter | null = null
function smtp(): nodemailer.Transporter {
  if (!transporte) {
    const porta = Number(process.env.SMTP_PORT) || 465
    transporte = nodemailer.createTransport({
      host: process.env.SMTP_HOST!.trim(),
      port: porta,
      secure: porta === 465,
      auth: { user: process.env.SMTP_USER!.trim(), pass: process.env.SMTP_PASS! },
      // Tempo máximo em cada etapa: nada fica pendurado (o painel espera a resposta).
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 20_000,
    })
  }
  return transporte
}

const escapar = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!)

// Envia para uma lista (sem repetir). true = saiu.
export async function enviarEmail(para: string[], assunto: string, texto: string): Promise<boolean> {
  const destinos = [...new Set(para.map((e) => e.trim().toLowerCase()).filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)))]
  if (!emailConfigurado() || destinos.length === 0) return false
  try {
    await smtp().sendMail({
      from: process.env.SMTP_FROM?.trim() || `FRTWhats <${process.env.SMTP_USER!.trim()}>`,
      to: destinos.join(", "),
      subject: assunto.slice(0, 180),
      text: texto,
      html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5;white-space:pre-wrap">${escapar(texto)}</div>`,
    })
    return true
  } catch (err) {
    console.error("[EMAIL] falha ao enviar:", err instanceof Error ? err.message : err)
    return false
  }
}

// Teste do painel: confere o login no servidor e envia um e-mail. null = deu certo; senão, o motivo.
export async function testarEmail(para: string): Promise<string | null> {
  if (!emailConfigurado()) return "O e-mail (SMTP) não está configurado no servidor."
  try {
    await smtp().verify()
    console.log(`[EMAIL] login no SMTP ok (${process.env.SMTP_HOST})`)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`[EMAIL] login no SMTP falhou (${process.env.SMTP_HOST}):`, msg)
    transporte = null // próxima tentativa recria a conexão (ex.: depois de trocar o servidor)
    return `O servidor de e-mail (${process.env.SMTP_HOST}) recusou ou não respondeu: ${msg}`
  }
  const ok = await enviarEmail([para], "✅ Teste de e-mail do FRTWhats", "Se você recebeu este e-mail, os avisos de proposta do site (MAX) estão funcionando.")
  return ok ? null : "O login funcionou, mas o envio falhou. Veja o registro do servidor."
}
