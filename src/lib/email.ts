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
      connectionTimeout: 15_000,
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
