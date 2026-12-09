import { z } from "zod";
import type { Plan, PlanStatus, Prisma, Role } from "@prisma/client";
import prisma from "@/lib/prisma";
import { isEnvAdminEmail } from "@/lib/admin";
import { DEFAULT_PLAN_PRICE, PLANS, PLAN_STATUSES, monthlyRevenue } from "@/lib/plans";
import { getSportsApiUsageToday } from "@/lib/sports-providers/service";
import type { AdminOverviewView, AdminUserView } from "@/lib/view-types";

/**
 * Leituras e mutações do Super Admin (Etapa 3C).
 * O MRR usa `monthlyRevenue` (src/lib/plans.ts), o mesmo do CRM: anual / 12.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const latestSubscription = {
  orderBy: { createdAt: "desc" },
  take: 1,
  select: { planName: true, amount: true, status: true },
} satisfies Prisma.User$subscriptionsArgs;

type SubRow = { planName: string; amount: Prisma.Decimal; status: PlanStatus };

const subView = (sub: SubRow | undefined) =>
  sub ? { planName: sub.planName, amount: Number(sub.amount), status: sub.status } : null;

// ─── Overview ─────────────────────────────────────────────────────────────────

export async function getAdminOverview(): Promise<AdminOverviewView> {
  const [totalUsers, statusGroups, totalBets, activeUsers, usage] = await Promise.all([
    prisma.user.count(),
    prisma.user.groupBy({ by: ["planStatus"], _count: { _all: true } }),
    prisma.bet.count(),
    prisma.user.findMany({
      where: { planStatus: "ACTIVE" },
      select: {
        planStatus: true,
        plan: true,
        planPrice: true,
        subscriptions: latestSubscription,
      },
    }),
    getSportsApiUsageToday(),
  ]);

  const countStatus = (...statuses: PlanStatus[]) =>
    statusGroups
      .filter((g) => statuses.includes(g.planStatus))
      .reduce((acc, g) => acc + g._count._all, 0);

  let mrr = 0;
  let mrrFromAnnual = 0;
  for (const user of activeUsers) {
    const amount = monthlyRevenue({ ...user, subscription: subView(user.subscriptions[0]) });
    mrr += amount;
    if (user.plan === "ANNUAL") mrrFromAnnual += amount;
  }

  return {
    totalUsers,
    activeSubscribers: countStatus("ACTIVE"),
    trialUsers: countStatus("TRIAL"),
    inactiveUsers: countStatus("PAST_DUE", "CANCELED", "INACTIVE"),
    mrr: Math.round(mrr * 100) / 100,
    mrrFromAnnual: Math.round(mrrFromAnnual * 100) / 100,
    totalBets,
    apiQuota: usage.map((u) => ({
      ...u,
      label: u.provider === "API_FOOTBALL" ? "API-Football" : "BALLDONTLIE",
    })),
    generatedAt: new Date().toISOString(),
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
  planStatus: true,
  planPrice: true,
  trialEndsAt: true,
  lastInteractionAt: true,
  createdAt: true,
  subscriptions: latestSubscription,
  _count: { select: { bets: true } },
} satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof userSelect }>;

function toAdminUserView(user: UserRow): AdminUserView {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    linkCode: user.linkCode,
    role: user.role,
    plan: user.plan,
    planStatus: user.planStatus,
    planPrice: user.planPrice,
    mrrAmount: monthlyRevenue({ ...user, subscription: subView(user.subscriptions[0]) }),
    isEnvAdmin: isEnvAdminEmail(user.email),
    trialEndsAt: user.trialEndsAt?.toISOString() ?? null,
    lastInteractionAt: user.lastInteractionAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
    betsTotal: user._count.bets,
  };
}

export const listUsersQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  plan: z.enum(PLANS, { error: "Plano inválido (FREE, PRO ou ANNUAL)." }).optional(),
  status: z.enum(PLAN_STATUSES, { error: "Status inválido." }).optional(),
  role: z.enum(["USER", "ADMIN"], { error: "Role inválida (USER ou ADMIN)." }).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(1000).default(50),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export async function listAdminUsers(query: ListUsersQuery) {
  const where: Prisma.UserWhereInput = {};
  if (query.plan) where.plan = query.plan;
  if (query.status) where.planStatus = query.status;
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

  return {
    users: users.map(toAdminUserView),
    total,
    page: query.page,
    pageSize: query.pageSize,
  };
}

// ─── Edição de cliente ────────────────────────────────────────────────────────

export const updateUserSchema = z
  .object({
    plan: z.enum(PLANS, { error: "Plano inválido (FREE, PRO ou ANNUAL)." }).optional(),
    planStatus: z.enum(PLAN_STATUSES, { error: "Status inválido." }).optional(),
    role: z.enum(["USER", "ADMIN"], { error: "Role inválida (USER ou ADMIN)." }).optional(),
    planPrice: z
      .number({ error: "Preço inválido." })
      .min(0, { error: "Preço não pode ser negativo." })
      .max(100_000, { error: "Preço acima do limite." })
      .nullable()
      .optional(),
    /** "Liberar acesso": volta para TRIAL e soma N dias ao fim do teste. */
    extendTrialDays: z
      .number({ error: "Dias inválidos." })
      .int({ error: "Dias inválidos." })
      .min(1, { error: "Libere ao menos 1 dia." })
      .max(365, { error: "Máximo de 365 dias." })
      .optional(),
  })
  .strict()
  .refine((v) => Object.values(v).some((value) => value !== undefined), {
    message: "Informe ao menos um campo para alterar.",
  })
  .refine((v) => !(v.extendTrialDays && v.planStatus && v.planStatus !== "TRIAL"), {
    message: "Liberar dias de teste só combina com o status TRIAL.",
  });

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export class AdminUpdateError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function updateAdminUser(
  targetId: string,
  input: UpdateUserInput,
  adminId: string
): Promise<AdminUserView> {
  const target = await prisma.user.findUnique({
    where: { id: targetId },
    select: {
      id: true,
      email: true,
      role: true,
      plan: true,
      planStatus: true,
      planPrice: true,
      trialEndsAt: true,
    },
  });
  if (!target) throw new AdminUpdateError("Usuário não encontrado.", 404);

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

  const data: Prisma.UserUpdateInput = {};
  const plan: Plan = input.plan ?? target.plan;

  if (input.plan !== undefined) data.plan = input.plan;
  if (plan === "FREE") {
    if (target.planPrice !== null || input.plan !== undefined) data.planPrice = null;
  } else if (input.planPrice !== undefined) {
    data.planPrice = input.planPrice;
  } else if (input.plan !== undefined && input.plan !== target.plan) {
    data.planPrice = DEFAULT_PLAN_PRICE[plan];
  } else if (target.planPrice === null) {
    data.planPrice = DEFAULT_PLAN_PRICE[plan];
  }

  if (input.planStatus !== undefined) data.planStatus = input.planStatus;
  if (input.role !== undefined) data.role = input.role as Role;

  if (input.extendTrialDays) {
    const base = Math.max(Date.now(), target.trialEndsAt?.getTime() ?? 0);
    data.planStatus = "TRIAL";
    data.trialEndsAt = new Date(base + input.extendTrialDays * DAY_MS);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({ where: { id: target.id }, data, select: userSelect });
    await tx.crmLog.create({
      data: {
        userId: target.id,
        event: "ADMIN_USER_UPDATED",
        metadata: {
          adminId,
          changes: input,
          before: {
            role: target.role,
            plan: target.plan,
            planStatus: target.planStatus,
            planPrice: target.planPrice,
            trialEndsAt: target.trialEndsAt?.toISOString() ?? null,
          },
        } as Prisma.InputJsonValue,
      },
    });
    return user;
  });

  return toAdminUserView(updated);
}
