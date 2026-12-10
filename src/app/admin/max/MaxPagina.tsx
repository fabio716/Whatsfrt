"use client"

import Mascote from "@/components/ui/Mascote"

// Moldura das telas do MAX: título, explicação curta e volta para o Painel do MAX.
export default function MaxPagina({ titulo, descricao, children }: Readonly<{ titulo: string; descricao: string; children: React.ReactNode }>) {
  return (
    <main className="min-h-full bg-zinc-50 font-sans">
      <header className="border-b border-zinc-200 bg-white px-4 py-5 md:px-8">
        <a href="/admin/max" className="text-[12px] font-semibold text-zinc-400 hover:text-zinc-700">← Painel do MAX</a>
        <div className="mt-1 flex items-center gap-3">
          <Mascote className="h-10 w-10 rounded-xl" humor="feliz" />
          <div>
            <h1 className="text-xl font-semibold text-zinc-900 md:text-2xl">{titulo}</h1>
            <p className="mt-0.5 max-w-2xl text-[12.5px] text-zinc-500">{descricao}</p>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-6 md:px-8">{children}</div>
    </main>
  )
}
