import prisma from "@/lib/prisma";
import { PLAN_LABELS, monthlyRevenue } from "@/lib/plans";
import type { SubscriberView } from "@/lib/view-types";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Todos os usuários com papel USER para o CRM Admin.
 * MRR pela regra única de `monthlyRevenue` (src/lib/plans.ts): só contas ACTIVE,
 * plano anual dividido por 12 (mesma conta do painel Super Admin).
 */
export async function getCrmSubscribers(): Promise<SubscriberView[]> {
  const since30d = new Date(Date.now() - 30 * DAY_MS);

  const users = await prisma.user.findMany({
    where: { role: "USER" },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      email: true,
      linkCode: true,
      whatsappPhone: true,
      telegramId: true,
      planStatus: true,
      plan: true,
      planPrice: true,
      trialEndsAt: true,
      lastInteractionAt: true,
      createdAt: true,
      subscriptions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { planName: true, amount: true, status: true },
      },
      _count: {
        select: { bets: { where: { createdAt: { gte: since30d } } } },
      },
    },
  });

  return users.map((user) => {
    const sub = user.subscriptions[0];

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      linkCode: user.linkCode ?? "—",
      whatsappPhone: user.whatsappPhone,
      telegramId: user.telegramId,
      planStatus: user.planStatus,
      planName:
        user.plan !== "FREE"
          ? PLAN_LABELS[user.plan]
          : sub?.planName ?? (user.planStatus === "TRIAL" ? "Trial 7 Dias" : "—"),
      mrrAmount: monthlyRevenue({
        planStatus: user.planStatus,
        plan: user.plan,
        planPrice: user.planPrice,
        subscription: sub
          ? { planName: sub.planName, amount: Number(sub.amount), status: sub.status }
          : null,
      }),
      betsLast30d: user._count.bets,
      lastInteractionAt: (user.lastInteractionAt ?? user.createdAt).toISOString(),
      trialEndsAt: user.trialEndsAt?.toISOString() ?? null,
    };
  });
}
