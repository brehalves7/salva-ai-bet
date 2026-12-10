import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { resolveRole } from "@/lib/admin";
import type { Access } from "@/lib/billing/access";
import { accessSelect, paidAccessDenied, resolveAccess } from "@/lib/billing/server";

export type ApiUser = {
  id: string;
  email: string;
  role: "USER" | "ADMIN";
  /** Acesso avaliado em tempo real (bloqueio D+1 já gravado quando vence). */
  access: Access;
};

type SessionResult =
  | { ok: true; user: ApiUser }
  | { ok: false; response: NextResponse };

/**
 * Lê a sessão do Better Auth a partir dos headers da requisição e
 * carrega do banco os campos de plano usados nas regras de acesso.
 */
export async function requireApiUser(headers: Headers): Promise<SessionResult> {
  const session = await auth.api.getSession({ headers });

  if (!session?.user?.id) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Não autenticado. Faça login para continuar." },
        { status: 401 }
      ),
    };
  }

  const row = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { ...accessSelect, email: true },
  });

  if (!row) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Usuário da sessão não encontrado." },
        { status: 401 }
      ),
    };
  }

  return {
    ok: true,
    user: { id: row.id, email: row.email, role: row.role, access: await resolveAccess(row) },
  };
}

/**
 * Sessão válida + role ADMIN (com promoção via ADMIN_EMAIL). 401 sem sessão, 403 sem permissão.
 */
export async function requireApiAdmin(headers: Headers): Promise<SessionResult> {
  const session = await requireApiUser(headers);
  if (!session.ok) return session;

  const role = await resolveRole(session.user);
  if (role !== "ADMIN") {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Acesso restrito ao Super Admin." },
        { status: 403 }
      ),
    };
  }
  return {
    ok: true,
    user: { ...session.user, role, access: { ...session.user.access, hasPaidAccess: true } },
  };
}

/**
 * Sessão válida + acesso pago (PAID em dia, teste no prazo ou admin).
 * 403 com a mensagem padrão de bloqueio/upgrade quando falta o plano.
 */
export async function requireApiPaidUser(headers: Headers): Promise<SessionResult> {
  const session = await requireApiUser(headers);
  if (!session.ok) return session;
  if (session.user.access.hasPaidAccess) return session;
  if ((await resolveRole(session.user)) === "ADMIN") return session;
  return { ok: false, response: paidAccessDenied(session.user.access) };
}

export function jsonError(message: string, status: number, extra?: object) {
  return NextResponse.json({ error: message, ...extra }, { status });
}
