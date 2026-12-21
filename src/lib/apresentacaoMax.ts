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
  { falado: "Retorno com alarme", frase: "ninguém esquece o cliente", titulo: "Retorno com alarme", linha: "14:00 · ligar para o Marcos", icone: "⏰", pose: "06-apontando-para-baixo" },
  { falado: "Gerente virtual", frase: "eu cobro a equipe por você", titulo: "Gerente virtual", linha: "“Carla, o retorno do Marcos venceu.”", icone: "🧑‍💼", pose: "07-pensando" },
  { falado: "Fila por setor", frase: "cada assunto vai para a pessoa certa", titulo: "Fila por setor", linha: "Vendas 3 · Suporte 2 · Financeiro 1", icone: "🗂️", pose: "04-joinha-piscando" },
  { falado: "Equipe ao vivo", frase: "você vê quem está atendendo agora", titulo: "Equipe ao vivo", linha: "4 atendendo agora", icone: "🟢", pose: "10-de-plantao" },
  { falado: "Copiloto do atendente", frase: "a resposta já vem sugerida", titulo: "Copiloto do atendente", linha: "Resposta sugerida, pronta para enviar", icone: "✍️", pose: "04-joinha-piscando" },
  { falado: "Meta de vendas", frase: "eu corro atrás junto com a equipe", titulo: "Meta de vendas", linha: "O MAX tem meta, e corre atrás", icone: "🎯", pose: "05-ajuda-com-a-meta" },
  { falado: "Camisa do time", frase: "cliente torcedor? Eu visto a camisa", titulo: "Veste a camisa", linha: "O MAX veste a camisa do time do cliente", icone: "⚽", pose: "03-comemoracao", camisa: true },
  { falado: "Relatório do dia", frase: "o resumo chega no fim do expediente", titulo: "Relatório do dia", linha: "128 conversas · 96% no prazo", icone: "📊", pose: "04-joinha-piscando" },
  { falado: "Avaliações", frase: "o cliente dá nota e você acompanha", titulo: "Avaliações", linha: "★★★★★ 4,8 de nota", icone: "⭐", pose: "02-coracao" },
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
  { chave: "oi", fala: "Oi! Eu sou o MAX, da FRT. Hoje quero te apresentar algo que vai mudar a forma da sua empresa falar com clientes, funcionários e fornecedores. Deixa o som ligado!" },
  {
    chave: "somos",
    fala: "O MAX Atendimento é a central de WhatsApp da sua empresa. Um número oficial, a equipe toda atendendo junto, e eu, uma inteligência artificial, trabalhando com vocês vinte e quatro horas.",
    legenda: "O MAX Atendimento é a central de WhatsApp da sua empresa. Um número oficial, a equipe toda atendendo junto, e eu, uma inteligência artificial, trabalhando com vocês 24 horas.",
    marcas: ["Um número oficial", "a equipe toda", "e eu,"],
  },
  {
    chave: "oferecemos",
    fala: "O que eu ofereço são três coisas. Primeiro: atender todo mundo, na hora. Segundo: organizar a sua equipe. Terceiro: vender mais. Tudo num lugar só, no WhatsApp da sua empresa.",
    marcas: ["Primeiro", "Segundo", "Terceiro", "Tudo num lugar"],
  },
  {
    chave: "funciona",
    fala: "Funciona assim. O cliente manda mensagem no WhatsApp da sua empresa. Eu respondo na hora, de dia ou de madrugada. Se o cliente precisar mesmo de uma pessoa, eu já agendo o retorno no horário que ele preferir e passo para o setor certo, com o resumo da conversa. A sua equipe responde pelo painel, todo mundo no mesmo número. E você acompanha tudo, ao vivo.",
    marcas: ["O cliente manda", "Eu respondo", "Se o cliente precisar", "A sua equipe", "E você acompanha"],
  },
  { chave: "dor", fala: "Agora me diz uma coisa: quantos clientes ficaram sem resposta na sua empresa ontem? Venda perdida não faz barulho. O cliente só compra de outro." },
  {
    chave: "prova",
    fala: "Eu nasci dentro da FRT Automação. Em sete dos últimos oito meses, o faturamento online cresceu mais de mil por cento sobre o mesmo mês do ano passado. Eu faço parte dessa virada. E sim: eu tenho meta, e trabalho para bater.",
    legenda: "Eu nasci dentro da FRT Automação. Em 7 dos últimos 8 meses, o faturamento online cresceu mais de 1.000% sobre o mesmo mês do ano passado. Eu faço parte dessa virada. E sim: eu tenho meta, e trabalho para bater.",
    marcas: ["E sim"],
  },
  {
    chave: "vende",
    fala: "No WhatsApp, eu ajudo o cliente a escolher o produto certo. Pediu desconto? Eu negocio do jeito que a sua empresa me ensinar: não saio dando tudo, ofereço o que faz sentido para fechar. E, se o papo esquentar, até visto a camisa do time dele. No site da sua empresa, a mesma coisa.",
    marcas: ["Pediu desconto", "até visto", "No site da sua"],
  },
  { chave: "suporte", fala: "E quando o cliente precisa de suporte técnico, no WhatsApp ou no site, eu atendo. Pergunto o modelo, peço a foto e passo o passo a passo. Se não resolver, chamo o técnico com o caso já resumido. Ninguém precisa perguntar tudo de novo." },
  { chave: "equipe", fala: "Mas o meu trabalho mais importante é com a sua equipe. Prometeu retorno às duas? Eu marco. Passou da hora? Eu cobro. O que está parado pisca na tela." },
  {
    chave: "pausa",
    fala: "E quando o atendente aperta pausar, para tomar um café ou ir ao banheiro, eu assumo as conversas dele. Quando ele volta, devolvo tudo do jeito que estava. Assim ninguém para, e nenhum cliente fica esperando.",
    marcas: ["eu assumo", "Quando ele volta", "Assim ninguém"],
  },
  { chave: "controle", fala: "E você não precisa morar no WhatsApp. Vê a equipe ao vivo, recebe o resumo do dia e só é chamado no que é urgente." },
  { chave: "marketing", fala: "E o marketing, a lista de transmissão? Calma: nada é enviado sem você aprovar o custo antes. A equipe monta, você vê quanto vai custar e aprova. Só vai para quem já conversou com a empresa. Sem fatura surpresa e sem número bloqueado." },
  {
    chave: "seguro",
    fala: "Tudo na conexão oficial do WhatsApp, dentro das regras da Meta e da lei de proteção de dados.",
    legenda: "Tudo na conexão oficial do WhatsApp, dentro das regras da Meta e da LGPD.",
  },
  {
    chave: "recursos",
    fala: FALA_RECURSOS,
    legenda: "São mais de 30 recursos. Olha alguns, um em cada tela. E o que for específico do seu negócio, a gente personaliza.",
  },
  {
    chave: "convite",
    fala: "Agora, o convite: vamos escolher cinco empresas deste grupo para usar tudo isso por trinta dias, sem custo. Ficou interessado em fazer o teste piloto? Toque no botão verde e preencha o formulário. Se a sua empresa for uma das escolhidas, nós, da FRT, falamos com você.",
    legenda: "Agora, o convite: vamos escolher 5 empresas deste grupo para usar tudo isso por 30 dias, sem custo. Ficou interessado em fazer o teste piloto? Toque no botão verde e preencha o formulário. Se a sua empresa for uma das escolhidas, nós, da FRT, falamos com você.",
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
