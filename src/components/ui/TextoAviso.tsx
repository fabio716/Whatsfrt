import { blocosDoTexto } from "@/lib/textoAviso"

// Mostra o texto de um aviso com títulos, listas e parágrafos (ver blocosDoTexto).
export default function TextoAviso({ texto, tamanho = "grande" }: { texto: string; tamanho?: "grande" | "pequeno" }) {
  const g = tamanho === "grande"
  return (
    <div className={g ? "space-y-2.5 text-[15px] leading-relaxed text-zinc-700" : "space-y-1.5 text-[13px] leading-snug text-zinc-600"}>
      {blocosDoTexto(texto).map((b, i) => {
        if (b.tipo === "titulo") return <p key={i} className={`font-bold text-zinc-900 ${g ? "pt-2 text-[15.5px]" : "pt-1 text-[13px]"}`}>{b.texto}</p>
        if (b.tipo === "lista") return <ul key={i} className="list-disc space-y-1 pl-5">{b.itens.map((it, j) => <li key={j}>{it}</li>)}</ul>
        return <p key={i}>{b.texto}</p>
      })}
    </div>
  )
}
