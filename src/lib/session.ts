import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { resolveRole } from "@/lib/admin";

/**
 * Sessão atual (deduplicada por request). A proteção de rotas fica nos layouts;
 * as pages usam isto para obter o userId e como checagem defensiva, já que
 * layout e page renderizam em paralelo no App Router.
 */
export const getCurrentSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});

export async function requireUser() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  return session.user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if ((await resolveRole(user)) !== "ADMIN") redirect("/dashboard");
  return { ...user, role: "ADMIN" as const };
}
