import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { verifySessionToken, COOKIE_NAME } from "@/lib/auth"
import AuditoriaRetornos from "./AuditoriaRetornos"

export const dynamic = "force-dynamic"
export const metadata = { title: "Auditoria de retornos · WhatsFRT" }

export default async function Pagina() {
  const token = (await cookies()).get(COOKIE_NAME)?.value
  const session = token ? await verifySessionToken(token) : null
  if (!session) redirect("/login")
  if (session.role !== "ADMIN") redirect("/admin/agenda-retornos")
  return <AuditoriaRetornos />
}
