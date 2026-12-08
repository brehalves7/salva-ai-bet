import prisma from "@/lib/prisma";
import type { SubscriberView } from "@/lib/view-types";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Valor mensal de uma assinatura. Planos anuais são gravados com o valor do
 * período inteiro, então dividimos por 12 para compor o MRR.
 */
function monthlyAmount(planName: string, amount: number): number {
  return /anual|annual|yearly/i.test(planName)
    ? Number((amount / 12).toFixed(2))
    : amount;
}

/**
 * Todos os usuários com papel USER para o CRM Admin.
 * MRR conta só contas ACTIVE com assinatura ACTIVE mais recente.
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
    const isPaying =
      user.planStatus === "ACTIVE" && sub?.status === "ACTIVE";

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      linkCode: user.linkCode ?? "—",
      whatsappPhone: user.whatsappPhone,
      telegramId: user.telegramId,
      planStatus: user.planStatus,
      planName:
        sub?.planName ?? (user.planStatus === "TRIAL" ? "Trial 7 Dias" : "—"),
      mrrAmount: isPaying ? monthlyAmount(sub.planName, Number(sub.amount)) : 0,
      betsLast30d: user._count.bets,
      lastInteractionAt: (user.lastInteractionAt ?? user.createdAt).toISOString(),
      trialEndsAt: user.trialEndsAt?.toISOString() ?? null,
    };
  });
}
