"use client"

import { useState, useSyncExternalStore } from "react"
import { usePathname, useRouter } from "next/navigation"
import { APP_VERSION } from "@/lib/version"
import { EVENTO_ABRIR_NOVIDADES } from "./Novidades"
import { EVENTO_CHAMAR, EVENTO_PREFS, gravarPrefs, lerPrefs } from "./MascoteVivo"
import type { NotifyPrefs } from "./GlobalNotifier"
import Mascote from "@/components/ui/Mascote"
import AusenciaControle from "./AusenciaControle"


type Role = "ADMIN" | "AGENT"

interface NavItem {
  href: string
  label: string
  roles: readonly Role[]
  icon: React.ReactNode
}

// Grupos abertos do menu (lembrados no navegador). Servidor: nada aberto além do padrão.
const CHAVE_GRUPOS = "nav_grupos_abertos"
const EVENTO_GRUPOS = "nav:grupos"
function lerGrupos(): string { try { return localStorage.getItem(CHAVE_GRUPOS) ?? "" } catch { return "" } }
function assinarGrupos(cb: () => void): () => void {
  window.addEventListener(EVENTO_GRUPOS, cb); window.addEventListener("storage", cb)
  return () => { window.removeEventListener(EVENTO_GRUPOS, cb); window.removeEventListener("storage", cb) }
}
function alternarGrupo(titulo: string): void {
  const atual = lerGrupos().split("|").filter(Boolean)
  const novo = atual.includes(titulo) ? atual.filter((t) => t !== titulo) : [...atual, titulo]
  try { localStorage.setItem(CHAVE_GRUPOS, novo.join("|")) } catch { /* ok */ }
  window.dispatchEvent(new Event(EVENTO_GRUPOS))
}

interface NavGroup {
  title: string
  items: NavItem[]
}

// Agrupamos por assunto (Atendimento, Equipe, MAX, Vendas e marketing, Relatórios,
// Configuração). Os grupos recolhem: só fica aberto o da tela atual e o Atendimento,
// e o que a pessoa abrir fica lembrado.
const NAV_GROUPS: NavGroup[] = [
  {
    title: "Atendimento",
    items: [
      {
        href: "/admin/chats",
        label: "Chats",
        roles: ["ADMIN", "AGENT"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
        ),
      },
      {
        href: "/admin/fila",
        label: "Fila de espera",
        roles: ["ADMIN", "AGENT"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        ),
      },
      {
        href: "/admin/mensagens",
        label: "Mensagens",
        roles: ["ADMIN", "AGENT"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M21 12a8 8 0 01-11.7 7.1L4 20l1-4.3A8 8 0 1121 12z" />
          </svg>
        ),
      },
      {
        href: "/admin/mensagens?novo=1",
        label: "Falar com Equipe",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        ),
      },
      {
        href: "/admin/clientes",
        label: "Clientes",
        roles: ["AGENT"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
        ),
      },
    ],
  },
  {
    title: "Equipe",
    items: [
      {
        href: "/admin/visao",
        label: "Central de agentes",
        roles: ["ADMIN"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">🛰️</span>,
      },
      {
        href: "/admin/equipe-ao-vivo",
        label: "Equipe ao vivo",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        ),
      },
      {
        href: "/admin/retornos",
        label: "Retornos da equipe",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l2.5 2.5M21 12a9 9 0 11-4.2-7.6M21 4v5h-5" />
          </svg>
        ),
      },
      {
        href: "/admin/gerente",
        label: "Gerente virtual",
        roles: ["ADMIN"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">🧑‍💼</span>,
      },
      {
        href: "/admin/avaliacoes",
        label: "Avaliações",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.196-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
          </svg>
        ),
      },
      {
        href: "/admin/avisos",
        label: "Avisos",
        roles: ["ADMIN", "AGENT"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">📢</span>,
      },
      {
        href: "/admin/tarefas",
        label: "Tarefas",
        roles: ["ADMIN", "AGENT"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">📝</span>,
      },
    ],
  },
  {
    title: "🤖 MAX",
    items: [
      {
        href: "/admin/max",
        label: "Painel do MAX",
        roles: ["ADMIN"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">🤖</span>,
      },
      {
        href: "/admin/max/site",
        label: "Ofertas e promoções",
        roles: ["ADMIN"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">🏷️</span>,
      },
      {
        href: "/admin/max/rodizio",
        label: "Rodízio do site",
        roles: ["ADMIN"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">🔄</span>,
      },
      {
        href: "/admin/conversas-site",
        label: "Conversas do site",
        roles: ["ADMIN"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">💬</span>,
      },
      {
        href: "/admin/max/whatsapp",
        label: "MAX no WhatsApp",
        roles: ["ADMIN"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">📱</span>,
      },
      {
        href: "/admin/max/ferias",
        label: "Férias",
        roles: ["ADMIN"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">🏖️</span>,
      },
      {
        href: "/admin/max/assistencia",
        label: "Assistência",
        roles: ["ADMIN"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">🔧</span>,
      },
      {
        href: "/admin/mascote",
        label: "Treinar o MAX",
        roles: ["ADMIN"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">🤖</span>,
      },
      {
        href: "/admin/copiloto",
        label: "Base de conhecimento",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l1.7 4.6L18 9.3l-4.3 1.7L12 15.6l-1.7-4.6L6 9.3l4.3-1.7L12 3zM19 14l.85 2.3L22 17.2l-2.15.85L19 20.3l-.85-2.25L16 17.2l2.15-.9L19 14z" />
          </svg>
        ),
      },
    ],
  },
  {
    title: "Vendas e marketing",
    items: [
      {
        href: "/admin/transmissao",
        label: "Transmissão",
        roles: ["ADMIN", "AGENT"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
          </svg>
        ),
      },
      {
        href: "/admin/modelos",
        label: "Modelos de mensagem",
        roles: ["ADMIN"],
        icon: <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">📋</span>,
      },
      {
        href: "/admin/respostas-rapidas",
        label: "Respostas Rápidas",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
        ),
      },
      {
        href: "/admin/contatos",
        label: "Contatos",
        roles: ["ADMIN", "AGENT"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
        ),
      },
      {
        href: "/admin/importar",
        label: "Adicionar contato",
        roles: ["ADMIN", "AGENT"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0-12L8 8m4-4l4 4" />
          </svg>
        ),
      },
    ],
  },
  {
    title: "Relatórios",
    items: [
      {
        href: "/admin/relatorio",
        label: "Relatório do dia",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 17V9m4 8V5m4 12v-6M4 19h16" />
          </svg>
        ),
      },
      {
        href: "/admin/dashboard",
        label: "Visão geral",
        roles: ["ADMIN", "AGENT"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
            <rect x="14" y="14" width="7" height="7" rx="1" />
          </svg>
        ),
      },
      {
        href: "/admin/metrics",
        label: "Métricas",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
          </svg>
        ),
      },
    ],
  },
  {
    title: "Configuração",
    items: [
      {
        href: "/admin/users",
        label: "Equipe",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        ),
      },
      {
        href: "/admin/ura",
        label: "URA",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
          </svg>
        ),
      },
      {
        href: "/admin/connect",
        label: "Conexão WhatsApp",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
          </svg>
        ),
      },
      {
        href: "/admin/status",
        label: "Status",
        roles: ["ADMIN"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <circle cx="12" cy="12" r="9" strokeDasharray="4 3" />
            <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
          </svg>
        ),
      },
      {
        href: "/admin/manual",
        label: "Manual",
        roles: ["ADMIN", "AGENT"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
          </svg>
        ),
      },
      {
        href: "/admin/perfil",
        label: "Meu perfil",
        roles: ["ADMIN", "AGENT"],
        icon: (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
        ),
      },
    ],
  },
]

export default function AdminNav({
  userRole,
  isOpen = false,
  onNavigate,
  badges = {},
  prefs,
  onPrefsChange,
}: Readonly<{
  userRole: Role
  isOpen?: boolean
  onNavigate?: () => void
  // Contagem de não lidas por href — mostra bolinha vermelha no item.
  badges?: Record<string, number>
  prefs?: NotifyPrefs | null
  onPrefsChange?: (patch: Partial<NotifyPrefs>) => void
}>) {
  const pathname = usePathname()
  const router = useRouter()
  const [showPrefs, setShowPrefs] = useState(false)

  // Liga/desliga o mascote vivo (preferência de cada pessoa, neste navegador).
  const mascoteDesligado = useSyncExternalStore(
    (aviso) => { window.addEventListener(EVENTO_PREFS, aviso); return () => window.removeEventListener(EVENTO_PREFS, aviso) },
    () => lerPrefs().desligado,
    () => false,
  )

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" })
    router.push("/login")
  }

  const gruposAbertos = useSyncExternalStore(assinarGrupos, lerGrupos, () => "").split("|").filter(Boolean)
  const itemAtivo = (href: string) => { const p = href.split("?")[0]; return pathname === p || pathname.startsWith(`${p}/`) }

  // Filtra cada grupo pelos itens visíveis ao role atual. Grupo vazio some.
  const visibleGroups = NAV_GROUPS
    .map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(userRole)) }))
    .filter((g) => g.items.length > 0)

  return (
    <nav
      className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-shrink-0 flex-col border-r border-zinc-100 bg-white transition-transform duration-200 md:static md:z-auto md:w-56 md:translate-x-0 ${
        isOpen ? "translate-x-0" : "-translate-x-full"
      }`}
    >
      {/* Brand */}
      <div className="flex h-14 items-center gap-2.5 border-b border-zinc-100 px-4">
        <Mascote className="h-9 w-9 rounded-xl" />
        <span className="text-[13px] font-semibold tracking-tight text-zinc-800">WhatsFRT</span>
      </div>

      {/* Nav groups */}
      <div className="flex-1 overflow-y-auto px-2 py-3">
        {visibleGroups.map((group, gi) => {
          // Aberto: Atendimento, o grupo da tela atual, ou o que a pessoa abriu.
          const temAtivo = group.items.some((i) => itemAtivo(i.href))
          const aberto = group.title === "Atendimento" || temAtivo || gruposAbertos.includes(group.title)
          return (
          <div key={group.title} className={gi > 0 ? "mt-3" : ""}>
            <button
              type="button"
              onClick={() => { if (!temAtivo && group.title !== "Atendimento") alternarGrupo(group.title) }}
              aria-expanded={aberto}
              className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-600"
            >
              <span>{group.title}</span>
              {group.title !== "Atendimento" && !temAtivo && <span aria-hidden className="text-[11px]">{aberto ? "▾" : "▸"}</span>}
            </button>
            {aberto && (
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const itemPath = item.href.split("?")[0]
                const isActive = pathname === itemPath || pathname.startsWith(`${itemPath}/`)
                return (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
                      isActive
                        ? "bg-zinc-900 text-white"
                        : "text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800"
                    }`}
                  >
                    {item.icon}
                    <span className="flex-1">{item.label}</span>
                    {(badges[itemPath] ?? 0) > 0 && (
                      <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
                        {badges[itemPath] > 99 ? "99+" : badges[itemPath]}
                      </span>
                    )}
                  </a>
                )
              })}
            </div>
            )}
          </div>
          )
        })}
      </div>

      {/* Footer — preferências de aviso + logout */}
      <div className="border-t border-zinc-100 px-2 py-3">
        {prefs && onPrefsChange && (
          <>
            {showPrefs && (
              <div className="mb-2 rounded-xl border border-zinc-200 bg-zinc-50 p-2.5">
                <p className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Avisar sobre
                </p>
                {([
                  ["internal", "💬 Mensagens da equipe"],
                  ["clients", "🟢 Mensagens de clientes"],
                  ["sound", "🔊 Som de aviso"],
                ] as const).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onPrefsChange({ [key]: !prefs[key] })}
                    className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1.5 text-left text-[12px] text-zinc-600 hover:bg-white"
                  >
                    <span className="flex-1">{label}</span>
                    <span className={`relative h-4 w-7 flex-shrink-0 rounded-full transition-colors ${prefs[key] ? "bg-emerald-500" : "bg-zinc-300"}`}>
                      <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${prefs[key] ? "left-3.5" : "left-0.5"}`} />
                    </span>
                  </button>
                ))}
                <p className="mt-1 px-1 text-[10px] leading-snug text-zinc-400">
                  Vale só neste computador/navegador.
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowPrefs((v) => !v)}
              className="mb-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-800"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0a3 3 0 11-6 0" />
              </svg>
              <span className="flex-1 text-left">Notificações</span>
              <span className="text-[10px] text-zinc-400">{showPrefs ? "▾" : "▸"}</span>
            </button>
          </>
        )}
        <button
          type="button"
          role="switch"
          aria-checked={!mascoteDesligado}
          onClick={() => gravarPrefs({ ...lerPrefs(), desligado: !mascoteDesligado })}
          className="mb-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-800"
        >
          <span aria-hidden className="flex h-4 w-4 items-center justify-center text-[13px] leading-none">🤖</span>
          <span className="flex-1 text-left">MAX</span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${mascoteDesligado ? "bg-zinc-200 text-zinc-600" : "bg-emerald-500 text-white"}`}>
            {mascoteDesligado ? "DESLIGADO" : "LIGADO"}
          </span>
        </button>
        {!mascoteDesligado && userRole === "ADMIN" && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event(EVENTO_CHAMAR))}
            className="mb-1 ml-9 rounded-md px-2 py-1 text-[11.5px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-50"
          >
            ▶ Chamar agora
          </button>
        )}
        <AusenciaControle />
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event(EVENTO_ABRIR_NOVIDADES))}
          className="mb-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-800"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l1.9 4.6L19 8.2l-3.8 3.4 1.1 5L12 14.1 7.7 16.6l1.1-5L5 8.2l5.1-.6L12 3z" />
          </svg>
          Novidades
        </button>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-500"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
          Sair
        </button>
        <p className="mt-2 px-3 text-[10px] font-medium text-zinc-300">
          WhatsFRT v{APP_VERSION}
        </p>
      </div>
    </nav>
  )
}
