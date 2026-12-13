"use client"

// ═══════════════════════════════════════════════════════════════════════════
// Certificado do treinamento do WhatsApp oficial — visual tecnológico.
// Um único HTML (folha A4 deitada, 1123×794) serve para a tela (dentro de um
// iframe, reduzido para caber) e para imprimir / salvar em PDF.
// ═══════════════════════════════════════════════════════════════════════════

// Foto fixa do MAX segurando o diploma (uma imagem só, não se mexe).
const MAX_CERTIFICADO = "/max/certificado-max.webp"

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c)
const dataBr = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" })

// Código curto para conferir o certificado (o mesmo nome + data dá sempre o mesmo código).
export function codigoVerificacao(nome: string, data: string): string {
  let h = 2166136261
  for (const c of `${nome}|${data.slice(0, 19)}`) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0 }
  const ano = new Date(data).getFullYear()
  return `FRT-WA-${ano}-${h.toString(36).toUpperCase().padStart(7, "0").slice(0, 7)}`
}

export function htmlCertificado(nome: string, data: string, origem: string, imprimir: boolean): string {
  const max = origem + MAX_CERTIFICADO
  const codigo = codigoVerificacao(nome, data)
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Certificado - ${esc(nome)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Montserrat:wght@300;500;700;800&family=Great+Vibes&display=swap" rel="stylesheet">
<style>
@page{size:A4 landscape;margin:0}
*{box-sizing:border-box}html,body{margin:0;padding:0;background:#030b1a}
body{font-family:Montserrat,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.f{position:relative;width:1123px;height:794px;overflow:hidden;color:#e8f1ff;transform-origin:0 0;
 background:radial-gradient(ellipse at 75% 20%,#0f3a74 0%,#0a2348 38%,#050f24 75%,#030b1a 100%)}
.grade{position:absolute;inset:0;background-image:linear-gradient(rgba(56,189,248,.07) 1px,transparent 1px),linear-gradient(90deg,rgba(56,189,248,.07) 1px,transparent 1px);background-size:38px 38px}
.borda{position:absolute;inset:22px;border:1px solid rgba(52,211,153,.45);border-radius:18px}
.borda:after{content:"";position:absolute;inset:8px;border:1px solid rgba(56,189,248,.18);border-radius:12px}
.canto{position:absolute;width:70px;height:70px;border-color:#34d399;border-style:solid}
.c1{top:14px;left:14px;border-width:3px 0 0 3px;border-radius:18px 0 0 0}.c2{top:14px;right:14px;border-width:3px 3px 0 0;border-radius:0 18px 0 0}
.c3{bottom:14px;left:14px;border-width:0 0 3px 3px;border-radius:0 0 0 18px}.c4{bottom:14px;right:14px;border-width:0 3px 3px 0;border-radius:0 0 18px 0}
.circ{position:absolute;opacity:.55}
.topo{position:absolute;top:58px;left:0;right:0;text-align:center}
.marca{display:inline-flex;align-items:center;gap:10px;font-weight:800;letter-spacing:.32em;font-size:14px;color:#a7f3d0}
.marca i{display:inline-block;width:34px;height:2px;background:linear-gradient(90deg,transparent,#34d399)}.marca i.r{background:linear-gradient(90deg,#34d399,transparent)}
.prog{margin-top:6px;font-size:11px;letter-spacing:.42em;color:#7dd3fc;font-weight:500}
.titulo{position:absolute;top:118px;left:0;right:0;text-align:center}
.titulo h1{margin:0;font-size:64px;font-weight:300;letter-spacing:.38em;color:#fff;text-indent:.38em;text-shadow:0 0 28px rgba(56,189,248,.35)}
.titulo p{margin:4px 0 0;font-size:15px;letter-spacing:.3em;color:#93c5fd;font-weight:500}
.corpo{position:absolute;top:262px;left:270px;right:200px;text-align:center}
.conf{font-size:13px;letter-spacing:.3em;color:#94a3b8;font-weight:500}
.nome{margin:10px 0 6px;font-size:46px;font-weight:800;line-height:1.1;background:linear-gradient(90deg,#34d399,#22d3ee 55%,#60a5fa);-webkit-background-clip:text;background-clip:text;color:transparent}
.linha{height:2px;width:420px;margin:0 auto 18px;background:linear-gradient(90deg,transparent,#34d399,#22d3ee,transparent)}
.desc{font-size:15px;line-height:1.65;color:#cbd5e1;max-width:600px;margin:0 auto}
.desc b{color:#fff}
.info{position:absolute;top:520px;left:290px;right:215px;display:flex;gap:14px;justify-content:center}
.card{flex:1;border:1px solid rgba(56,189,248,.28);background:rgba(15,40,80,.55);border-radius:12px;padding:10px 12px;text-align:center}
.card s{display:block;text-decoration:none;font-size:9.5px;letter-spacing:.24em;color:#7dd3fc;font-weight:700}
.card b{display:block;margin-top:4px;font-size:13.5px;color:#fff;font-weight:700;white-space:nowrap}
.max{position:absolute;left:46px;bottom:60px;width:270px;filter:drop-shadow(0 10px 24px rgba(34,211,238,.35))}
.selo{position:absolute;right:62px;top:250px;width:150px;height:150px}
.ass{position:absolute;bottom:66px;display:flex;gap:70px;right:110px}
.a{width:230px;text-align:center}.a .m{font-family:'Great Vibes','Segoe Script','Brush Script MT',cursive;font-size:44px;color:#a7f3d0;line-height:1;height:46px}
.a .l{height:1px;background:linear-gradient(90deg,transparent,#7dd3fc,transparent);margin:6px 0 6px}
.a .n{font-size:12px;font-weight:700;color:#fff;letter-spacing:.08em}.a .c{font-size:10.5px;color:#94a3b8;letter-spacing:.1em}
.verif{position:absolute;bottom:34px;left:0;right:0;text-align:center;font-size:10px;letter-spacing:.2em;color:#64748b}
</style></head><body><div class="f" id="f">
<div class="grade"></div><div class="borda"></div><div class="canto c1"></div><div class="canto c2"></div><div class="canto c3"></div><div class="canto c4"></div>
<svg class="circ" style="top:34px;right:38px" width="200" height="107" viewBox="0 0 300 160" fill="none" stroke="#34d399" stroke-width="1.5"><path d="M300 30H210l-30 30H120"/><path d="M300 70H240l-20 20H160l-20 20H60"/><path d="M300 110h-40l-20 20h-80"/><circle cx="120" cy="60" r="4" fill="#34d399"/><circle cx="60" cy="110" r="4" fill="#22d3ee" stroke="#22d3ee"/><circle cx="160" cy="130" r="4" fill="#34d399"/></svg>
<div class="topo"><div class="marca"><i></i>FRT AUTOMAÇÃO<i class="r"></i></div><div class="prog">PROGRAMA DE CAPACITAÇÃO</div></div>
<div class="titulo"><h1>CERTIFICADO</h1><p>DE CONCLUSÃO DE TREINAMENTO</p></div>
<div class="corpo"><div class="conf">CONFERIDO A</div><div class="nome">${esc(nome)}</div><div class="linha"></div>
<div class="desc">por concluir com aproveitamento o treinamento <b>WhatsApp Oficial da FRT</b>, com prática em regra das 24 horas, uso de modelos aprovados pela Meta, transmissão com aprovação e boas práticas para proteger o número da empresa.</div></div>
<div class="info"><div class="card"><s>CONCLUÍDO EM</s><b>${esc(new Date(data).toLocaleDateString("pt-BR"))}</b></div><div class="card"><s>CONTEÚDO</s><b>8 módulos práticos</b></div><div class="card"><s>CÓDIGO</s><b>${esc(codigo)}</b></div></div>
<img class="max" src="${max}" alt="MAX entregando o certificado">
<svg class="selo" viewBox="0 0 160 160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34d399"/><stop offset="1" stop-color="#22d3ee"/></linearGradient><path id="cc" d="M80 80 m-58 0 a58 58 0 1 1 116 0 a58 58 0 1 1 -116 0"/></defs>
<polygon points="80,4 146,42 146,118 80,156 14,118 14,42" fill="rgba(6,30,60,.85)" stroke="url(#g)" stroke-width="3"/>
<polygon points="80,18 134,49 134,111 80,142 26,111 26,49" fill="none" stroke="rgba(125,211,252,.35)" stroke-width="1"/>
<text font-family="Montserrat,Arial" font-size="9.5" font-weight="700" letter-spacing="3" fill="#a7f3d0"><textPath href="#cc">WHATSAPP OFICIAL • META • CERTIFICADO •</textPath></text>
<circle cx="80" cy="80" r="30" fill="url(#g)"/><path d="M66 81l10 10 19-21" fill="none" stroke="#04203d" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>
<div class="ass"><div class="a"><div class="m">Max</div><div class="l"></div><div class="n">MAX</div><div class="c">ASSISTENTE VIRTUAL • FRT</div></div>
<div class="a"><div class="m" style="font-family:Montserrat,Arial;font-size:15px;font-weight:800;letter-spacing:.3em;color:#7dd3fc;padding-top:18px">FRT</div><div class="l"></div><div class="n">FRT AUTOMAÇÃO</div><div class="c">DIREÇÃO</div></div></div>
<div class="verif">CÓDIGO DE VERIFICAÇÃO ${esc(codigo)} • EMITIDO PELO WHATSFRT</div>
</div>
<script>
${imprimir
    ? "window.onload=function(){setTimeout(function(){window.print()},700)}"
    : "function z(){var f=document.getElementById('f');var s=window.innerWidth/1123;f.style.transform='scale('+s+')';document.body.style.height=(794*s)+'px'}window.addEventListener('resize',z);z()"}
</script></body></html>`
}

// Na tela: o mesmo certificado, reduzido para caber na largura disponível.
export function Certificado({ nome, data }: { nome: string; data: string }) {
  const html = htmlCertificado(nome, data, typeof window === "undefined" ? "" : window.location.origin, false)
  return (
    <div className="mx-auto w-full max-w-xl overflow-hidden rounded-xl shadow-2xl ring-1 ring-sky-900/40" style={{ aspectRatio: "1123 / 794" }}>
      <iframe title="Certificado" srcDoc={html} className="h-full w-full border-0" sandbox="allow-scripts" />
    </div>
  )
}

// Abre o certificado sozinho numa janela para imprimir ou salvar em PDF.
export function imprimirCertificado(nome: string, data: string) {
  const w = window.open("", "_blank", "width=1180,height=860")
  if (!w) { alert("Libere as janelas (pop-up) do navegador para imprimir o certificado."); return }
  w.document.write(htmlCertificado(nome, data, window.location.origin, true))
  w.document.close()
}
