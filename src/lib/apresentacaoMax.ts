// ═══════════════════════════════════════════════════════════════════════════
// Apresentação "MAX Atendimento" (página pública /max-atendimento).
// O MAX narra cada cena com a voz dele (ElevenLabs, via /api/site/voz?id=apres-N).
// Estas falas são FIXAS: entram em FALAS_FIXAS do vozMax, então ninguém consegue
// usar a voz para falar outra coisa. Cada fala é gerada uma vez e fica em cache.
// `fala` = o que a voz lê (escrito como se fala); `legenda` = o que aparece na tela.
// ═══════════════════════════════════════════════════════════════════════════


// Cena dos recursos: um recurso por tela, no ritmo da fala (cada tela
// entra quando o MAX diz o nome dela). Telas ilustrativas, sem dado real.
export type RecursoMontagem = { falado: string; frase: string; titulo: string; linha: string; icone: string; pose: string; camisa?: boolean }
export const RECURSOS_MONTAGEM: RecursoMontagem[] = [
  { falado: "Retorno com alarme", frase: "ninguém é esquecido", titulo: "Retorno com alarme", linha: "14:00 · ligar para o Marcos", icone: "⏰", pose: "06-apontando-para-baixo" },
  { falado: "Gerente virtual", frase: "eu cobro a equipe por você", titulo: "Gerente virtual", linha: "“Carla, o retorno do Marcos venceu.”", icone: "🧑‍💼", pose: "07-pensando" },
  { falado: "Fila por setor", frase: "cada assunto no lugar certo", titulo: "Fila por setor", linha: "Vendas 3 · Suporte 2 · Financeiro 1", icone: "🗂️", pose: "04-joinha-piscando" },
  { falado: "Copiloto do atendente", frase: "a resposta já vem pronta", titulo: "Copiloto do atendente", linha: "Resposta sugerida, pronta para enviar", icone: "✍️", pose: "04-joinha-piscando" },
  { falado: "Meta de vendas", frase: "eu corro atrás junto", titulo: "Meta de vendas", linha: "O MAX tem meta, e corre atrás", icone: "🎯", pose: "05-ajuda-com-a-meta" },
  { falado: "Relatório do dia", frase: "o resumo chega sozinho", titulo: "Relatório do dia", linha: "128 conversas · 96% no prazo", icone: "📊", pose: "10-de-plantao" },
]

const FALA_RECURSOS = `São mais de trinta recursos. Olha alguns. ${RECURSOS_MONTAGEM.map((r) => `${r.falado}: ${r.frase}.`).join(" ")} E o que for específico do seu negócio, a gente personaliza.`
// Em que ponto da fala (0 a 1) cada recurso é dito; a última marca é o "E o que for específico".
export const MARCAS_RECURSOS: number[] = [
  ...RECURSOS_MONTAGEM.map((r) => FALA_RECURSOS.indexOf(r.falado) / FALA_RECURSOS.length),
  FALA_RECURSOS.indexOf("E o que for") / FALA_RECURSOS.length,
]

// Cada cena tem um nome (chave): a página escolhe o visual, o título e as reações do
// MAX pelo nome, então dá para mudar a ordem só aqui. `marcas`: trechos da fala em que
// algo acontece na tela (o ponto, de 0 a 1, é calculado sozinho).
export type ChaveCena =
  | "oi" | "somos" | "oferecemos" | "funciona" | "dor" | "prova" | "vende" | "suporte"
  | "equipe" | "pausa" | "controle" | "marketing" | "seguro" | "recursos" | "convite"

const CENAS_BASE: { chave: ChaveCena; fala: string; legenda?: string; marcas?: string[] }[] = [
  { chave: "oi", fala: "Oi! Eu sou o MAX, da FRT. Vou te mostrar como a sua empresa pode falar melhor com clientes, funcionários e fornecedores. Deixa o som ligado!" },
  {
    chave: "somos",
    fala: "O MAX Atendimento é a central de WhatsApp da sua empresa. Um número oficial, a equipe toda atendendo junto, e eu, uma inteligência artificial, trabalhando com vocês vinte e quatro horas.",
    legenda: "O MAX Atendimento é a central de WhatsApp da sua empresa. Um número oficial, a equipe toda atendendo junto, e eu, uma inteligência artificial, trabalhando com vocês 24 horas.",
    marcas: ["Um número oficial", "a equipe toda", "e eu,"],
  },
  {
    chave: "oferecemos",
    fala: "Eu ofereço três coisas: atender todo mundo na hora, organizar a sua equipe e vender mais. Tudo no WhatsApp da sua empresa.",
    marcas: ["atender", "organizar", "vender mais", "Tudo no"],
  },
  {
    chave: "funciona",
    fala: "Funciona assim. O cliente manda mensagem. Eu respondo na hora, de dia ou de madrugada. Se ele precisar de uma pessoa, eu agendo o retorno e passo para o setor certo, com o resumo. A equipe responde pelo painel, no mesmo número. E você acompanha tudo, ao vivo.",
    marcas: ["O cliente manda", "Eu respondo", "Se ele precisar", "A equipe responde", "E você acompanha"],
  },
  { chave: "dor", fala: "Agora me diz: quantos clientes ficaram sem resposta na sua empresa ontem? Venda perdida não faz barulho. O cliente só compra de outro." },
  {
    chave: "prova",
    fala: "Eu nasci na FRT. Em sete dos últimos oito meses, o faturamento online cresceu mais de mil por cento. E sim: eu tenho meta, e trabalho para bater.",
    legenda: "Eu nasci na FRT. Em 7 dos últimos 8 meses, o faturamento online cresceu mais de 1.000%. E sim: eu tenho meta, e trabalho para bater.",
    marcas: ["E sim"],
  },
  {
    chave: "vende",
    fala: "No WhatsApp, eu ajudo o cliente a escolher o produto certo. Pediu desconto? Eu negocio do jeito que a sua empresa me ensinar, sem sair dando tudo. E, se o papo esquentar, até visto a camisa do time dele. No site, a mesma coisa.",
    marcas: ["Pediu desconto", "até visto", "No site,"],
  },
  { chave: "suporte", fala: "Precisa de suporte técnico, no WhatsApp ou no site? Eu atendo: pergunto o modelo, peço a foto e passo o passo a passo. Se não resolver, chamo o técnico com o caso já resumido." },
  { chave: "equipe", fala: "Mas o meu trabalho mais importante é com a sua equipe. Prometeu retorno às duas? Eu marco. Passou da hora? Eu cobro. O que está parado pisca na tela." },
  {
    chave: "pausa",
    fala: "O atendente apertou pausar para um café? Eu assumo as conversas dele. Quando ele volta, devolvo tudo como estava. Ninguém para, e nenhum cliente espera.",
    marcas: ["Eu assumo", "Quando ele volta", "Ninguém para"],
  },
  { chave: "controle", fala: "E você não precisa morar no WhatsApp. Vê a equipe ao vivo, recebe o resumo do dia e só é chamado no que é urgente." },
  { chave: "marketing", fala: "E a lista de transmissão? Calma: nada é enviado sem você aprovar o custo antes. E só vai para quem já conversou com a empresa. Sem fatura surpresa e sem número bloqueado." },
  {
    chave: "seguro",
    fala: "Tudo na conexão oficial do WhatsApp, dentro das regras da Meta e da lei de proteção de dados.",
    legenda: "Tudo na conexão oficial do WhatsApp, dentro das regras da Meta e da LGPD.",
  },
  {
    chave: "recursos",
    fala: FALA_RECURSOS,
    // P2-8: a legenda é o próprio texto falado (com "30" em algarismos), para andar junto com a voz.
    legenda: FALA_RECURSOS.replace("trinta", "30"),
  },
  {
    chave: "convite",
    fala: "Agora, o convite: vamos selecionar cinco empresas aqui do grupo para testar tudo isso por trinta dias, sem custo. Ficou interessado? Toque no botão verde e preencha o formulário. Se a sua empresa for escolhida, a FRT fala com você.",
    legenda: "Agora, o convite: vamos selecionar 5 empresas aqui do grupo para testar tudo isso por 30 dias, sem custo. Ficou interessado? Toque no botão verde e preencha o formulário. Se a sua empresa for escolhida, a FRT fala com você.",
    marcas: ["Toque no botão"],
  },
]

export type CenaApresentacao = { id: string; chave: ChaveCena; fala: string; legenda: string; marcas: number[] }

export const CENAS_APRESENTACAO: CenaApresentacao[] = CENAS_BASE.map((c) => ({
  id: `apres-${c.chave}`,
  chave: c.chave,
  fala: c.fala,
  legenda: c.legenda ?? c.fala,
  marcas: (c.marcas ?? []).map((m) => {
    const k = c.fala.indexOf(m)
    if (k < 0) throw new Error(`apresentacaoMax: marca "${m}" não está na fala da cena ${c.chave}`)
    return k / c.fala.length
  }),
}))

// Para o vozMax: id → texto falado.
export const FALAS_APRESENTACAO: Record<string, string> = Object.fromEntries(CENAS_APRESENTACAO.map((c) => [c.id, c.fala]))

// Eventos anônimos que a página pode contar (sem dado pessoal).
export const EVENTOS_APRESENTACAO = [
  "abriu", "comecou", "fim", "interesse", "enviou", "repetiu",
  ...CENAS_APRESENTACAO.map((c) => `viu-${c.id}`),
] as const
