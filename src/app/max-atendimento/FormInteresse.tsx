"use client"

import { useState } from "react"

// Formulário "Tenho interesse" da apresentação do MAX Atendimento.
// Vai para /api/apresentacao/interesse, que manda por e-mail para a FRT analisar.
// Só envia com a autorização marcada (LGPD).

const FUNCIONARIOS = ["1 a 5", "6 a 20", "21 a 50", "51 a 200", "Mais de 200"]

type Estado = "preenchendo" | "enviando" | "enviado"

export default function FormInteresse({ onFechar, onEnviado }: { onFechar: () => void; onEnviado: () => void }) {
  const [estado, setEstado] = useState<Estado>("preenchendo")
  const [erro, setErro] = useState("")
  const [usaSolucao, setUsaSolucao] = useState<"" | "nao" | "sim">("")

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErro("")
    const f = new FormData(e.currentTarget)
    const v = (k: string) => String(f.get(k) ?? "").trim()
    const dados = {
      nome: v("nome"), whatsapp: v("whatsapp"), empresa: v("empresa"), ramo: v("ramo"), site: v("site"),
      funcionarios: v("funcionarios"), usaSolucao, qualSolucao: v("qualSolucao"), desenvolvedorSite: v("desenvolvedorSite"),
      consentimento: f.get("consentimento") === "on", sobrenome: v("sobrenome"),
    }
    if (dados.nome.length < 2) return setErro("Informe o seu nome.")
    if (dados.whatsapp.replace(/\D/g, "").length < 10) return setErro("Informe um WhatsApp com DDD.")
    if (dados.empresa.length < 2) return setErro("Informe o nome da empresa.")
    if (dados.ramo.length < 2) return setErro("Conte o ramo da empresa.")
    if (!dados.funcionarios) return setErro("Escolha a quantidade de funcionários.")
    if (!usaSolucao) return setErro("Diga se já usa alguma solução parecida.")
    if (usaSolucao === "sim" && dados.qualSolucao.length < 2) return setErro("Diga qual solução vocês usam hoje.")
    if (!dados.consentimento) return setErro("Marque a autorização para entrarmos em contato.")
    setEstado("enviando")
    try {
      const r = await fetch("/api/apresentacao/interesse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) })
      const j = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string } | null
      if (!r.ok || !j?.ok) { setEstado("preenchendo"); return setErro(j?.erro || "Não consegui enviar agora. Tente de novo em instantes.") }
      setEstado("enviado")
      onEnviado()
    } catch {
      setEstado("preenchendo")
      setErro("Sem conexão agora. Confira a internet e tente de novo.")
    }
  }

  return (
    <div className="ma-form-fundo" role="dialog" aria-modal="true" aria-labelledby="ma-form-titulo">
      <div className="ma-form">
        {estado === "enviado" ? (
          <div className="ma-form-ok">
            <img src="/max/animated/03-comemoracao.webp" alt="" aria-hidden="true" />
            <h2 id="ma-form-titulo">Recebido!</h2>
            <p>Se a sua empresa for uma das escolhidas para o teste piloto, nós, da FRT, falamos com você pelo WhatsApp.</p>
            <button type="button" className="ma-botao ma-botao-vaga" onClick={onFechar}>Fechar</button>
          </div>
        ) : (
          <form onSubmit={enviar} noValidate>
            <div className="ma-form-topo">
              <h2 id="ma-form-titulo">Tenho interesse</h2>
              <button type="button" className="ma-form-fechar" onClick={onFechar} aria-label="Fechar">×</button>
            </div>
            <p className="ma-form-sub">Preencha para concorrer ao teste piloto de 30 dias. São 5 vagas.</p>

            <label>Seu nome<input name="nome" autoComplete="name" maxLength={80} required /></label>
            <label>WhatsApp com DDD<input name="whatsapp" type="tel" inputMode="tel" autoComplete="tel" placeholder="(11) 99999-9999" maxLength={20} required /></label>
            <label>Empresa<input name="empresa" autoComplete="organization" maxLength={120} required /></label>
            <label>Ramo<input name="ramo" placeholder="Ex.: distribuidora, loja, indústria" maxLength={120} required /></label>
            <label>Site <small>(se tiver)</small><input name="site" inputMode="url" placeholder="www.suaempresa.com.br" maxLength={160} /></label>
            <label>Quantidade de funcionários
              <select name="funcionarios" defaultValue="" required>
                <option value="" disabled>Escolha</option>
                {FUNCIONARIOS.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </label>
            <fieldset>
              <legend>Já usa alguma solução parecida?</legend>
              <div className="ma-form-opcoes">
                <button type="button" className={usaSolucao === "nao" ? "ma-marcado" : ""} onClick={() => setUsaSolucao("nao")} aria-pressed={usaSolucao === "nao"}>Não</button>
                <button type="button" className={usaSolucao === "sim" ? "ma-marcado" : ""} onClick={() => setUsaSolucao("sim")} aria-pressed={usaSolucao === "sim"}>Sim</button>
              </div>
            </fieldset>
            {usaSolucao === "sim" && <label>Qual?<input name="qualSolucao" maxLength={120} autoFocus /></label>}
            <label>Quem desenvolveu o site? <small>(se souber)</small><input name="desenvolvedorSite" placeholder="Agência, plataforma ou pessoa" maxLength={120} /></label>
            {/* Campo escondido: só robô preenche. */}
            <input name="sobrenome" className="ma-form-isca" tabIndex={-1} autoComplete="off" aria-hidden="true" />

            <label className="ma-form-lgpd">
              <input type="checkbox" name="consentimento" />
              <span>Autorizo a FRT Automação a guardar estes dados e a falar comigo pelo WhatsApp sobre o teste do MAX Atendimento (LGPD).</span>
            </label>

            {erro && <p className="ma-form-erro" role="alert">{erro}</p>}
            <button type="submit" className="ma-botao ma-botao-vaga" disabled={estado === "enviando"}>
              {estado === "enviando" ? "Enviando…" : "Enviar"}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
