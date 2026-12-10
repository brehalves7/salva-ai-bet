import { z } from "zod";
import type { Prisma, Role } from "@prisma/client";
import prisma from "@/lib/prisma";
import { isEnvAdminEmail } from "@/lib/admin";
import { evaluateAccess, startOfBrToday } from "@/lib/billing/access";
import {
  BILLING_CYCLES,
  CYCLE_DAYS,
  DEFAULT_CYCLE_PRICE,
  PLANS,
  SUBSCRIPTION_STATUSES,
  monthlyRevenue,
} from "@/lib/billing/plans";
import { sweepOverdueSubscriptions } from "@/lib/billing/server";
import { getSportsApiUsageToday } from "@/lib/sports-providers/service";
import type { AdminOverviewView, AdminUserView } from "@/lib/view-types";

/**
 * Leituras e mutações do Super Admin. MRR por `monthlyRevenue`
 * (src/lib/billing/plans.ts), o mesmo do CRM: só PAID + ACTIVE, anual ÷ 12.
 * Antes de ler, a varredura D+1 grava o bloqueio de quem venceu sem renovar.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const OVERDUE_PREFIX = "Inadimplência";

// ─── Overview ─────────────────────────────────────────────────────────────────

export async function getAdminOverview(): Promise<AdminOverviewView> {
  await sweepOverdueSubscriptions();
  const now = new Date();
  const trialActive = { trialEndsAt: { gte: now } } satisfies Prisma.UserWhereInput;
  const notInTrial = {
    OR: [{ trialEndsAt: null }, { trialEndsAt: { lt: now } }],
  } satisfies Prisma.UserWhereInput;

  const [
    totalUsers,
    totalBets,
    paying,
    blockedOverdue,
    blockedTotal,
    freeUsers,
    trialUsers,
    canceledUsers,
    expiringSoon,
    usage,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.bet.count(),
    prisma.user.findMany({
      where: { plan: "PAID", subscriptionStatus: "ACTIVE" },
      select: { plan: true, subscriptionStatus: true, billingCycle: true, planPrice: true },
    }),
    prisma.user.count({
      where: { subscriptionStatus: "BLOCKED", blockReason: { startsWith: OVERDUE_PREFIX } },
    }),
    prisma.user.count({ where: { subscriptionStatus: "BLOCKED" } }),
    prisma.user.count({ where: { subscriptionStatus: "FREE", ...notInTrial } }),
    prisma.user.count({
      where: { subscriptionStatus: { in: ["FREE", "CANCELED"] }, ...trialActive },
    }),
    prisma.user.count({ where: { subscriptionStatus: "CANCELED", ...notInTrial } }),
    prisma.user.count({
      where: {
        plan: "PAID",
        subscriptionStatus: "ACTIVE",
        currentPeriodEnd: { gte: startOfBrToday(now), lt: new Date(startOfBrToday(now).getTime() + 3 * DAY_MS) },
      },
    }),
    getSportsApiUsageToday(),
  ]);

  let mrr = 0;
  let mrrFromAnnual = 0;
  for (const user of paying) {
    const amount = monthlyRevenue(user);
    mrr += amount;
    if (user.billingCycle === "ANNUAL") mrrFromAnnual += amount;
  }

  return {
    totalUsers,
    activeSubscribers: paying.length,
    blockedOverdue,
    blockedManual: blockedTotal - blockedOverdue,
    freeUsers,
    trialUsers,
    canceledUsers,
    expiringSoon,
    mrr: Math.round(mrr * 100) / 100,
    mrrFromAnnual: Math.round(mrrFromAnnual * 100) / 100,
    totalBets,
    apiQuota: usage.map((u) => ({
      ...u,
      label: u.provider === "API_FOOTBALL" ? "API-Football" : "BALLDONTLIE",
    })),
    generatedAt: now.toISOString(),
  };
}

// ─── Lista de clientes ────────────────────────────────────────────────────────

const userSelect = {
  id: true,
  name: true,
  email: true,
  linkCode: true,
  role: true,
  plan: true,
  subscriptionStatus: true,
  billingCycle: true,
  planPrice: true,
  currentPeriodEnd: true,
  blockedAt: true,
  blockReason: true,
  trialEndsAt: true,
  lastInteractionAt: true,
  createdAt: true,
  _count: { select: { bets: true } },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

function toAdminUserView(user: UserRow, now = new Date()): AdminUserView {
  // Papel fora da avaliação: o admin vê o estado comercial real do cliente.
  const access = evaluateAccess({ ...user, role: null }, now);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    linkCode: user.linkCode,
    role: user.role,
    plan: user.plan,
    subscriptionStatus: access.effectiveStatus,
    accessState: access.state,
    billingCycle: user.billingCycle,
    planPrice: user.planPrice,
    currentPeriodEnd: access.currentPeriodEnd,
    blockedAt: access.blockedAt,
    blockReason: access.blockReason,
    mrrAmount: monthlyRevenue({ ...user, subscriptionStatus: access.effectiveStatus }),
    isEnvAdmin: isEnvAdminEmail(user.email),
    trialEndsAt: user.trialEndsAt?.toISOString() ?? null,
    lastInteractionAt: user.lastInteractionAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
    betsTotal: user._count.bets,
  };
}

export const listUsersQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  plan: z.enum(PLANS, { error: "Plano inválido (FREE ou PAID)." }).optional(),
  status: z.enum(SUBSCRIPTION_STATUSES, { error: "Status inválido." }).optional(),
  role: z.enum(["USER", "ADMIN"], { error: "Role inválida (USER ou ADMIN)." }).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(1000).default(50),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export async function listAdminUsers(query: ListUsersQuery) {
  await sweepOverdueSubscriptions();
  const where: Prisma.UserWhereInput = {};
  if (query.plan) where.plan = query.plan;
  if (query.status) where.subscriptionStatus = query.status;
  if (query.role) where.role = query.role;
  if (query.q) {
    where.OR = [
      { name: { contains: query.q, mode: "insensitive" } },
      { email: { contains: query.q, mode: "insensitive" } },
      { linkCode: { contains: query.q, mode: "insensitive" } },
    ];
  }

  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: userSelect,
    }),
  ]);

  const now = new Date();
  return {
    users: users.map((user) => toAdminUserView(user, now)),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

// ─── Ações sobre o cliente ────────────────────────────────────────────────────

const priceSchema = z
  .number({ error: "Preço inválido." })
  .min(0, { error: "Preço não pode ser negativo." })
  .max(100_000, { error: "Preço acima do limite." });

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: "Data inválida (use AAAA-MM-DD)." });

const cycleSchema = z.enum(BILLING_CYCLES, { error: "Ciclo inválido (MONTHLY ou ANNUAL)." });

/**
 * Body do PATCH /api/admin/users/[id], por `action`:
 * - ACTIVATE: ativa ou renova o pago (+1 ciclo a partir do vencimento em dia, ou de hoje) e tira o bloqueio.
 * - BLOCK: bloqueio manual com motivo. UNBLOCK: volta para ACTIVE (PAID) ou FREE.
 * - SET_FREE / CANCEL: rebaixa para o Free (CANCEL marca como cancelado).
 * - EXTEND_TRIAL: "liberar acesso" por N dias de teste (tira bloqueio).
 * - UPDATE: role, ciclo, preço e vencimento manuais.
 */
export const userActionSchema = z.discriminatedUnion(
  "action",
  [
    z
      .object({
        action: z.literal("ACTIVATE"),
        billingCycle: cycleSchema.optional(),
        planPrice: priceSchema.optional(),
        /** Vencimento explícito; sem ele soma 30 (mensal) ou 365 (anual) dias. */
        currentPeriodEnd: dateOnly.optional(),
      })
      .strict(),
    z
      .object({
        action: z.literal("BLOCK"),
        reason: z
          .string({ error: "Informe o motivo do bloqueio." })
          .trim()
          .min(3, { error: "Informe o motivo do bloqueio." })
          .max(200, { error: "Motivo com no máximo 200 caracteres." }),
      })
      .strict(),
    z.object({ action: z.literal("UNBLOCK") }).strict(),
    z.object({ action: z.literal("SET_FREE") }).strict(),
    z.object({ action: z.literal("CANCEL") }).strict(),
    z
      .object({
        action: z.literal("EXTEND_TRIAL"),
        days: z
          .number({ error: "Dias inválidos." })
          .int({ error: "Dias inválidos." })
          .min(1, { error: "Libere ao menos 1 dia." })
          .max(365, { error: "Máximo de 365 dias." }),
      })
      .strict(),
    z
      .object({
        action: z.literal("UPDATE"),
        role: z.enum(["USER", "ADMIN"], { error: "Role inválida (USER ou ADMIN)." }).optional(),
        billingCycle: cycleSchema.optional(),
        planPrice: priceSchema.nullable().optional(),
        currentPeriodEnd: dateOnly.nullable().optional(),
      })
      .strict()
      .refine((v) => Object.entries(v).some(([key, value]) => key !== "action" && value !== undefined), {
        message: "Informe ao menos um campo para alterar.",
      }),
  ],
  { error: "Ação inválida." }
);

export type UserActionInput = z.infer<typeof userActionSchema>;

export class AdminUpdateError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** "AAAA-MM-DD" -> meio-dia de Brasília desse dia (o D+1 compara por dia civil). */
const fromDateOnly = (value: string) => new Date(`${value}T15:00:00.000Z`);

const CLEAR_BLOCK = { blockedAt: null, blockReason: null } as const;

export async function applyAdminUserAction(
  targetId: string,
  input: UserActionInput,
  adminId: string
): Promise<AdminUserView> {
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: userSelect });
  if (!target) throw new AdminUpdateError("Usuário não encontrado.", 404);

  const now = new Date();
  const data: Prisma.UserUpdateInput = {};

  switch (input.action) {
    case "ACTIVATE": {
      const cycle = input.billingCycle ?? target.billingCycle ?? "MONTHLY";
      // Renovação em dia soma a partir do vencimento atual; vencido/bloqueado soma a partir de hoje.
      const inGoodStanding =
        target.plan === "PAID" &&
        target.subscriptionStatus === "ACTIVE" &&
        target.currentPeriodEnd !== null &&
        target.currentPeriodEnd > now;
      const base = inGoodStanding ? target.currentPeriodEnd!.getTime() : now.getTime();
      Object.assign(data, {
        plan: "PAID",
        subscriptionStatus: "ACTIVE",
        billingCycle: cycle,
        planPrice:
          input.planPrice ??
          (input.billingCycle && input.billingCycle !== target.billingCycle ? null : target.planPrice) ??
          DEFAULT_CYCLE_PRICE[cycle],
        currentPeriodEnd: input.currentPeriodEnd
          ? fromDateOnly(input.currentPeriodEnd)
          : new Date(base + CYCLE_DAYS[cycle] * DAY_MS),
        ...CLEAR_BLOCK,
      } satisfies Prisma.UserUpdateInput);
      break;
    }
    case "BLOCK":
      if (target.role === "ADMIN") throw new AdminUpdateError("Contas admin não podem ser bloqueadas.", 422);
      Object.assign(data, { subscriptionStatus: "BLOCKED", blockedAt: now, blockReason: input.reason });
      break;
    case "UNBLOCK": {
      if (target.subscriptionStatus !== "BLOCKED") {
        throw new AdminUpdateError("Este cliente não está bloqueado.", 422);
      }
      // Desbloquear um pago vencido sem renovar o bloquearia de novo no D+1: use Ativar/Renovar.
      const stillPaid =
        target.plan === "PAID" && target.currentPeriodEnd !== null && target.currentPeriodEnd >= startOfBrToday(now);
      Object.assign(data, { subscriptionStatus: stillPaid ? "ACTIVE" : "FREE", ...CLEAR_BLOCK });
      if (!stillPaid) Object.assign(data, { plan: "FREE" });
      break;
    }
    case "SET_FREE":
      Object.assign(data, {
        plan: "FREE",
        subscriptionStatus: "FREE",
        billingCycle: null,
        planPrice: null,
        currentPeriodEnd: null,
        ...CLEAR_BLOCK,
      });
      break;
    case "CANCEL":
      Object.assign(data, { plan: "FREE", subscriptionStatus: "CANCELED", planPrice: null, ...CLEAR_BLOCK });
      break;
    case "EXTEND_TRIAL": {
      const base = Math.max(now.getTime(), target.trialEndsAt?.getTime() ?? 0);
      Object.assign(data, { trialEndsAt: new Date(base + input.days * DAY_MS) });
      // Liberar acesso tira o bloqueio; o cliente segue no Free com teste.
      if (target.subscriptionStatus === "BLOCKED") {
        Object.assign(data, { plan: "FREE", subscriptionStatus: "FREE", ...CLEAR_BLOCK });
      }
      break;
    }
    case "UPDATE": {
      if (input.role === "USER" && target.role === "ADMIN") {
        if (target.id === adminId) {
          throw new AdminUpdateError("Você não pode remover o seu próprio acesso de admin.", 422);
        }
        if (isEnvAdminEmail(target.email)) {
          throw new AdminUpdateError(
            "Este e-mail está em ADMIN_EMAIL no .env; tire-o de lá para rebaixar a conta.",
            422
          );
        }
      }
      if (input.role !== undefined) data.role = input.role as Role;
      if (input.billingCycle !== undefined) data.billingCycle = input.billingCycle;
      if (input.planPrice !== undefined) data.planPrice = input.planPrice;
      if (input.currentPeriodEnd !== undefined) {
        data.currentPeriodEnd = input.currentPeriodEnd ? fromDateOnly(input.currentPeriodEnd) : null;
      }
      break;
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id: target.id }, data, select: userSelect });
    await tx.crmLog.create({
      data: {
        userId: target.id,
        event: "ADMIN_USER_UPDATED",
        metadata: {
          adminId,
          action: input.action,
          changes: input,
          before: {
            role: target.role,
            plan: target.plan,
            subscriptionStatus: target.subscriptionStatus,
            billingCycle: target.billingCycle,
            planPrice: target.planPrice,
            currentPeriodEnd: target.currentPeriodEnd?.toISOString() ?? null,
            blockReason: target.blockReason,
            trialEndsAt: target.trialEndsAt?.toISOString() ?? null,
          },
        } as Prisma.InputJsonValue,
      },
    });
    return user;
  });

  return toAdminUserView(updated, now);
}
