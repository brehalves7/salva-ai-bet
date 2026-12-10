import prisma from "@/lib/prisma";
import { evaluateAccess } from "@/lib/billing/access";
import { monthlyRevenue, planDisplayName } from "@/lib/billing/plans";
import { sweepOverdueSubscriptions } from "@/lib/billing/server";
import type { SubscriberView } from "@/lib/view-types";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Todos os usuários com papel USER para o CRM Admin.
 * MRR pela regra única de `monthlyRevenue` (src/lib/billing/plans.ts): só PAID + ACTIVE,
 * plano anual dividido por 12 (mesma conta do painel Super Admin).
 */
export async function getCrmSubscribers(): Promise<SubscriberView[]> {
  await sweepOverdueSubscriptions();
  const now = new Date();
  const since30d = new Date(now.getTime() - 30 * DAY_MS);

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
    const access = evaluateAccess({ ...user, role: null }, now);

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      linkCode: user.linkCode ?? "—",
      whatsappPhone: user.whatsappPhone,
      telegramId: user.telegramId,
      accessState: access.state,
      planName:
        user.plan === "PAID"
          ? planDisplayName(user.plan, user.billingCycle)
          : access.state === "TRIAL"
            ? "Trial 7 Dias"
            : sub?.planName ?? "Free",
      mrrAmount: monthlyRevenue({ ...user, subscriptionStatus: access.effectiveStatus }),
      betsLast30d: user._count.bets,
      lastInteractionAt: (user.lastInteractionAt ?? user.createdAt).toISOString(),
      trialEndsAt: user.trialEndsAt?.toISOString() ?? null,
    };
  });
}
