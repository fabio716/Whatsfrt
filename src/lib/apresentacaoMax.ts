// ═══════════════════════════════════════════════════════════════════════════
// Apresentação "MAX Atendimento" (página pública /max-atendimento).
// O MAX narra cada cena com a voz dele (ElevenLabs, via /api/site/voz?id=apres-N).
// Estas falas são FIXAS: entram em FALAS_FIXAS do vozMax, então ninguém consegue
// usar a voz para falar outra coisa. Cada fala é gerada uma vez e fica em cache.
// `fala` = o que a voz lê (escrito como se fala); `legenda` = o que aparece na tela.
// ═══════════════════════════════════════════════════════════════════════════

export type CenaApresentacao = { id: string; fala: string; legenda: string }

const CENAS_BASE: { fala: string; legenda?: string }[] = [
  { fala: "Oi! Eu sou o MAX. O Fabio me pediu para te mostrar, em três minutos, como eu trabalho. Deixa o som ligado!" },
  { fala: "Me diz uma coisa: quantos clientes ficaram sem resposta na sua empresa ontem? Venda perdida não faz barulho. O cliente só compra de outro." },
  {
    fala: "Eu nasci dentro da FRT Automação. Em sete dos últimos oito meses, o faturamento online cresceu mais de mil por cento sobre o mesmo mês do ano passado. Eu faço parte dessa virada.",
    legenda: "Eu nasci dentro da FRT Automação. Em 7 dos últimos 8 meses, o faturamento online cresceu mais de 1.000% sobre o mesmo mês do ano passado. Eu faço parte dessa virada.",
  },
  {
    fala: "Eu atendo vinte e quatro horas, no WhatsApp e no site. De madrugada, no domingo, no feriado.",
    legenda: "Eu atendo 24 horas, no WhatsApp e no site. De madrugada, no domingo, no feriado.",
  },
  { fala: "No site, eu ajudo o cliente a escolher o produto certo e tiro a dúvida na hora. Na sua empresa, eu aprendo o seu catálogo, do seu jeito." },
  { fala: "E quando o cliente chega com defeito, no WhatsApp ou no site, eu viro assistência técnica. Pergunto o modelo, peço a foto e passo o passo a passo. Se não resolver, chamo o técnico com o caso já resumido. Ninguém precisa perguntar tudo de novo." },
  { fala: "Mas o meu trabalho mais importante é com a sua equipe. Prometeu retorno às duas? Eu marco. Passou da hora? Eu cobro. O que está parado pisca na tela." },
  { fala: "E você não precisa morar no WhatsApp. Vê a equipe ao vivo, recebe o resumo do dia e só é chamado no que é urgente." },
  { fala: "Promoção, ninguém dispara para todo mundo. A equipe monta, você vê o custo e aprova. Só vai para quem já conversou com a empresa. Sem fatura surpresa e sem número bloqueado." },
  {
    fala: "Tudo na conexão oficial do WhatsApp, dentro das regras da Meta e da lei de proteção de dados.",
    legenda: "Tudo na conexão oficial do WhatsApp, dentro das regras da Meta e da LGPD.",
  },
  {
    fala: "São mais de trinta recursos. E o que for específico do seu negócio, a gente personaliza.",
    legenda: "São mais de 30 recursos. E o que for específico do seu negócio, a gente personaliza.",
  },
  {
    fala: "Agora, o convite: vamos escolher cinco empresas deste grupo para usar tudo isso por trinta dias, sem custo. Quer uma vaga? Toque no botão e fale com o Fabio. Ou converse comigo agora mesmo!",
    legenda: "Agora, o convite: vamos escolher 5 empresas deste grupo para usar tudo isso por 30 dias, sem custo. Quer uma vaga? Toque no botão e fale com o Fabio. Ou converse comigo agora mesmo!",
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
  "abriu", "comecou", "fim", "vaga", "conversa", "repetiu",
  ...CENAS_APRESENTACAO.map((c) => `viu-${c.id}`),
] as const
