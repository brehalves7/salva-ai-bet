import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import type { PlanStatus } from "@prisma/client";
import { auth } from "@/lib/auth";
import { resolveRole } from "@/lib/admin";

export type ApiUser = {
  id: string;
  email: string;
  role: "USER" | "ADMIN";
  planStatus: PlanStatus;
  trialEndsAt: Date | null;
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

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, email: true, role: true, planStatus: true, trialEndsAt: true },
  });

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Usuário da sessão não encontrado." },
        { status: 401 }
      ),
    };
  }

  return { ok: true, user };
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
  return { ok: true, user: { ...session.user, role } };
}

/**
 * Mesma regra do webhook n8n: ACTIVE, ou TRIAL dentro do prazo.
 */
export function hasActivePlan(user: ApiUser): boolean {
  if (user.planStatus === "ACTIVE") return true;
  if (user.planStatus !== "TRIAL") return false;
  return user.trialEndsAt === null || user.trialEndsAt.getTime() >= Date.now();
}

export function inactivePlanResponse(user: ApiUser): NextResponse {
  return NextResponse.json(
    {
      error:
        "Assinatura inativa ou período de teste expirado. Regularize seu plano no painel.",
      planStatus: user.planStatus,
    },
    { status: 403 }
  );
}

export function jsonError(message: string, status: number, extra?: object) {
  return NextResponse.json({ error: message, ...extra }, { status });
}
