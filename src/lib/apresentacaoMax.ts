// ═══════════════════════════════════════════════════════════════════════════
// Apresentação "MAX Atendimento" (página pública /max-atendimento).
// O MAX narra cada cena com a voz dele (ElevenLabs, via /api/site/voz?id=apres-N).
// Estas falas são FIXAS: entram em FALAS_FIXAS do vozMax, então ninguém consegue
// usar a voz para falar outra coisa. Cada fala é gerada uma vez e fica em cache.
// `fala` = o que a voz lê (escrito como se fala); `legenda` = o que aparece na tela.
// ═══════════════════════════════════════════════════════════════════════════

export type CenaApresentacao = { id: string; fala: string; legenda: string }

// Cena dos recursos: um recurso por tela, rapidinho, no ritmo da fala (cada tela
// entra quando o MAX diz o nome dela). Telas ilustrativas, sem dado real.
export type RecursoMontagem = { falado: string; titulo: string; linha: string; icone: string; pose: string; camisa?: boolean }
export const RECURSOS_MONTAGEM: RecursoMontagem[] = [
  { falado: "retorno com alarme", titulo: "Retorno com alarme", linha: "14:00 · ligar para o Marcos", icone: "⏰", pose: "06-apontando-para-baixo" },
  { falado: "gerente virtual", titulo: "Gerente virtual", linha: "“Carla, o retorno do Marcos venceu.”", icone: "🧑‍💼", pose: "07-pensando" },
  { falado: "fila por setor", titulo: "Fila por setor", linha: "Vendas 3 · Suporte 2 · Financeiro 1", icone: "🗂️", pose: "04-joinha-piscando" },
  { falado: "equipe ao vivo", titulo: "Equipe ao vivo", linha: "4 atendendo agora", icone: "🟢", pose: "10-de-plantao" },
  { falado: "copiloto do atendente", titulo: "Copiloto do atendente", linha: "Resposta sugerida, pronta para enviar", icone: "✍️", pose: "04-joinha-piscando" },
  { falado: "suporte técnico", titulo: "Suporte técnico N1 e N2", linha: "Passo a passo → técnico com o caso resumido", icone: "🛠️", pose: "08-assistencia-tecnica" },
  { falado: "ofertas e cupons", titulo: "Ofertas e cupons", linha: "Cupom certo para quem pediu", icone: "🎟️", pose: "02-coracao" },
  { falado: "meta de vendas", titulo: "Meta de vendas", linha: "O MAX tem meta, e corre atrás", icone: "🎯", pose: "05-ajuda-com-a-meta" },
  { falado: "camisa do time", titulo: "Veste a camisa", linha: "Cliente torcedor? O MAX veste a camisa do time", icone: "⚽", pose: "03-comemoracao", camisa: true },
  { falado: "relatório do dia", titulo: "Relatório do dia", linha: "128 conversas · 96% no prazo", icone: "📊", pose: "04-joinha-piscando" },
  { falado: "avaliações", titulo: "Avaliações", linha: "★★★★★ 4,8 de nota", icone: "⭐", pose: "02-coracao" },
  { falado: "conferência de spam", titulo: "Conferência de spam", linha: "Nada importante vai para o lixo", icone: "🛡️", pose: "07-pensando" },
  { falado: "treinamento", titulo: "Treinamento", linha: "Atendente novo aprende com o MAX", icone: "🎓", pose: "05-ajuda-com-a-meta" },
  { falado: "URA por setor", titulo: "URA por setor", linha: "1 Vendas · 2 Suporte · 3 Financeiro", icone: "☎️", pose: "10-de-plantao" },
]

const FALA_RECURSOS = `São mais de trinta recursos. ${RECURSOS_MONTAGEM.map((r) => r.falado).join(", ")}. E o que for específico do seu negócio, a gente personaliza.`
// Em que ponto da fala (0 a 1) cada recurso é dito; a última marca é o "E o que for específico".
export const MARCAS_RECURSOS: number[] = [
  ...RECURSOS_MONTAGEM.map((r) => FALA_RECURSOS.indexOf(r.falado) / FALA_RECURSOS.length),
  FALA_RECURSOS.indexOf("E o que for") / FALA_RECURSOS.length,
]

const CENAS_BASE: { fala: string; legenda?: string }[] = [
  { fala: "Oi! Eu sou o MAX. Hoje quero te apresentar algo que vai mudar a forma da sua empresa falar com clientes, funcionários e fornecedores. Deixa o som ligado!" },
  { fala: "Me diz uma coisa: quantos clientes ficaram sem resposta na sua empresa ontem? Venda perdida não faz barulho. O cliente só compra de outro." },
  {
    fala: "Eu nasci dentro da FRT Automação. Em sete dos últimos oito meses, o faturamento online cresceu mais de mil por cento sobre o mesmo mês do ano passado. Eu faço parte dessa virada. E sim: eu tenho meta, e trabalho para bater.",
    legenda: "Eu nasci dentro da FRT Automação. Em 7 dos últimos 8 meses, o faturamento online cresceu mais de 1.000% sobre o mesmo mês do ano passado. Eu faço parte dessa virada. E sim: eu tenho meta, e trabalho para bater.",
  },
  {
    fala: "Eu atendo vinte e quatro horas, no WhatsApp e no site. De madrugada, no domingo, no feriado.",
    legenda: "Eu atendo 24 horas, no WhatsApp e no site. De madrugada, no domingo, no feriado.",
  },
  { fala: "No site, eu ajudo o cliente a escolher o produto certo e tiro a dúvida na hora. Se o papo esquentar, eu até visto a camisa do time dele. Tudo para garantir a venda! Na sua empresa, eu aprendo o seu catálogo, do seu jeito." },
  { fala: "E quando o cliente precisa de suporte técnico, no WhatsApp ou no site, eu atendo. Pergunto o modelo, peço a foto e passo o passo a passo. Se não resolver, chamo o técnico com o caso já resumido. Ninguém precisa perguntar tudo de novo." },
  { fala: "Mas o meu trabalho mais importante é com a sua equipe. Prometeu retorno às duas? Eu marco. Passou da hora? Eu cobro. O que está parado pisca na tela." },
  { fala: "E você não precisa morar no WhatsApp. Vê a equipe ao vivo, recebe o resumo do dia e só é chamado no que é urgente." },
  { fala: "E o marketing, a lista de transmissão? Calma: nada é enviado sem você aprovar o custo antes. A equipe monta, você vê quanto vai custar e aprova. Só vai para quem já conversou com a empresa. Sem fatura surpresa e sem número bloqueado." },
  {
    fala: "Tudo na conexão oficial do WhatsApp, dentro das regras da Meta e da lei de proteção de dados.",
    legenda: "Tudo na conexão oficial do WhatsApp, dentro das regras da Meta e da LGPD.",
  },
  {
    fala: FALA_RECURSOS,
    legenda: "São mais de 30 recursos, um em cada tela. E o que for específico do seu negócio, a gente personaliza.",
  },
  {
    fala: "Agora, o convite: vamos escolher cinco empresas deste grupo para usar tudo isso por trinta dias, sem custo. Tem interesse? Toque no botão e me conte um pouco da sua empresa. A nossa equipe analisa cada pedido.",
    legenda: "Agora, o convite: vamos escolher 5 empresas deste grupo para usar tudo isso por 30 dias, sem custo. Tem interesse? Toque no botão e me conte um pouco da sua empresa. A nossa equipe analisa cada pedido.",
  },
]

export const CENAS_APRESENTACAO: CenaApresentacao[] = CENAS_BASE.map((c, i) => ({
  id: `apres-${i + 1}`,
  fala: c.fala,
  legenda: c.legenda ?? c.fala,
}))

// Para o vozMax: id → texto falado.
export const FALAS_APRESENTACAO: Record<string, string> = Object.fromEntries(CENAS_APRESENTACAO.map((c) => [c.id, c.fala]))

// Eventos anônimos que a página pode contar (sem dado pessoal).
export const EVENTOS_APRESENTACAO = [
  "abriu", "comecou", "fim", "interesse", "enviou", "repetiu",
  ...CENAS_APRESENTACAO.map((c) => `viu-${c.id}`),
] as const
