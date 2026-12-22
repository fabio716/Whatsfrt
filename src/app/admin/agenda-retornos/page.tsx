import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { verifySessionToken, COOKIE_NAME } from "@/lib/auth"
import AgendaRetornos from "./AgendaRetornos"

export const dynamic = "force-dynamic"

export const metadata = { title: "Agenda de retornos · WhatsFRT" }

export default async function AgendaRetornosPage() {
  const cookieStore = await cookies()
  const token = cookieStore.get(COOKIE_NAME)?.value
  const session = token ? await verifySessionToken(token) : null
  if (!session) redirect("/login")
  if (session.role !== "ADMIN") redirect("/admin/chats")

  return <AgendaRetornos />
}
