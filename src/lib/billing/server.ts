import { cache } from "react";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import {
  accessDeniedMessage,
  evaluateAccess,
  overdueBlockReason,
  startOfBrToday,
  type Access,
  type AccessInput,
  type MessageChannel,
} from "@/lib/billing/access";

/**
 * Autorização no servidor: avalia o acesso em tempo real e, quando um plano
 * PAID passou do vencimento (D+1), grava BLOCKED + `blockedAt` + `blockReason`
 * e registra `CrmLog` `SUBSCRIPTION_BLOCKED_OVERDUE`. Idempotente.
 */

export const accessSelect = {
  id: true,
  role: true,
  plan: true,
  subscriptionStatus: true,
  billingCycle: true,
  currentPeriodEnd: true,
  trialEndsAt: true,
  blockedAt: true,
  blockReason: true,
} satisfies Prisma.UserSelect;

export type AccessRow = AccessInput & { id: string };

async function persistOverdueBlock(userId: string, periodEnd: Date | null, now: Date) {
  const reason = periodEnd ? overdueBlockReason(periodEnd) : "Inadimplência (bloqueio D+1).";
  // updateMany com o status no filtro evita gravar duas vezes em requisições paralelas.
  const { count } = await prisma.user.updateMany({
    where: { id: userId, plan: "PAID", subscriptionStatus: "ACTIVE" },
    data: { subscriptionStatus: "BLOCKED", blockedAt: now, blockReason: reason },
  });
  if (count > 0) {
    await prisma.crmLog.create({
      data: {
        userId,
        event: "SUBSCRIPTION_BLOCKED_OVERDUE",
        metadata: { currentPeriodEnd: periodEnd?.toISOString() ?? null, reason },
      },
    });
  }
}

/** Avalia o acesso de uma linha já carregada (com os campos de `accessSelect`). */
export async function resolveAccess(row: AccessRow, now: Date = new Date()): Promise<Access> {
  const access = evaluateAccess(row, now);
  if (access.needsAutoBlock) {
    const end = row.currentPeriodEnd ? new Date(row.currentPeriodEnd) : null;
    await persistOverdueBlock(row.id, end, now);
  }
  return access;
}

/** Acesso do usuário, deduplicado por request (layouts + pages). */
export const getUserAccess = cache(async (userId: string): Promise<Access | null> => {
  const row = await prisma.user.findUnique({ where: { id: userId }, select: accessSelect });
  return row ? resolveAccess(row) : null;
});

/**
 * Varredura em lote: bloqueia todo PAID + ACTIVE com vencimento antes de hoje
 * (Brasília). Roda ao abrir o /admin para os cards e a tabela já saírem certos.
 */
export async function sweepOverdueSubscriptions(now: Date = new Date()): Promise<number> {
  const overdue = await prisma.user.findMany({
    where: {
      plan: "PAID",
      subscriptionStatus: "ACTIVE",
      currentPeriodEnd: { lt: startOfBrToday(now) },
    },
    select: { id: true, currentPeriodEnd: true },
    take: 500,
  });
  for (const user of overdue) {
    await persistOverdueBlock(user.id, user.currentPeriodEnd, now);
  }
  return overdue.length;
}

/** Resposta 403 padrão das APIs quando falta acesso pago. */
export function paidAccessDenied(access: Access, channel: MessageChannel = "web"): NextResponse {
  return NextResponse.json(
    {
      error: accessDeniedMessage(access, channel),
      code: access.state === "BLOCKED" ? "PLAN_BLOCKED" : "PLAN_REQUIRED",
      accessState: access.state,
      currentPeriodEnd: access.currentPeriodEnd,
      blockReason: access.blockReason,
    },
    { status: 403 }
  );
}
