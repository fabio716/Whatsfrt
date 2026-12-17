import { getUraConfigCached } from "@/lib/ura"

// ═══════════════════════════════════════════════════════════════════════════
// Almoço da FRT: nenhum retorno pode ficar marcado nesse intervalo.
// Vale o almoço cadastrado no expediente (tela da URA); dia aberto sem almoço
// cadastrado usa o padrão da FRT, 11:30 às 13:00. Horário de Brasília.
// ═══════════════════════════════════════════════════════════════════════════

const FUSO_MS = 3 * 60 * 60 * 1000
const PADRAO = { inicio: "11:30", fim: "13:00" }

interface DiaExpediente {
  dayOfWeek: number
  isClosed: boolean
  hasLunchBreak: boolean
  lunchStart: string
  lunchEnd: string
}

function minutos(hhmm: string): number {
  const [h = "0", m = "0"] = hhmm.split(":")
  return parseInt(h, 10) * 60 + parseInt(m, 10)
}

export interface Almoco { inicio: string; fim: string; voltaEm: Date }

// Se o instante cai no almoço daquele dia, devolve o intervalo e a hora da volta; senão null.
export async function caiNoAlmoco(d: Date): Promise<Almoco | null> {
  const cfg = await getUraConfigCached()
  const dias = (cfg.businessHours ?? []) as DiaExpediente[]
  const l = new Date(d.getTime() - FUSO_MS) // relógio de Brasília
  const dia = dias.find((x) => x.dayOfWeek === l.getUTCDay())
  if (dia?.isClosed) return null
  const faixa = dia?.hasLunchBreak && dia.lunchStart && dia.lunchEnd ? { inicio: dia.lunchStart, fim: dia.lunchEnd } : PADRAO
  const min = l.getUTCHours() * 60 + l.getUTCMinutes()
  const ini = minutos(faixa.inicio), fim = minutos(faixa.fim)
  if (min < ini || min >= fim) return null
  const voltaEm = new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate(), 0, fim) + FUSO_MS)
  return { inicio: faixa.inicio, fim: faixa.fim, voltaEm }
}

// Para agendamento automático: se cair no almoço, passa para a volta (ex.: 13:00).
export async function foraDoAlmoco(d: Date): Promise<Date> {
  return (await caiNoAlmoco(d))?.voltaEm ?? d
}

// Mensagem para quem tentou marcar no almoço.
export function avisoAlmoco(a: Almoco): string {
  return `Horário de almoço da FRT (${a.inicio} às ${a.fim}): não dá para marcar retorno nesse intervalo. Escolha a partir das ${a.fim}.`
}
