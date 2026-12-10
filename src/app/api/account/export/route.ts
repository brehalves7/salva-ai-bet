import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";

/**
 * GET /api/account/export — LGPD art. 18, II e V (acesso e portabilidade).
 * Devolve em JSON todos os dados pessoais do titular logado. Nunca inclui hash
 * de senha, tokens de sessão/OAuth nem dados de outros usuários.
 */
export async function GET(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const userId = session.user.id;

  try {
    const [user, bankrolls, bets, bettingProfile, subscriptions, sessions, crmLogs] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          emailVerified: true,
          image: true,
          role: true,
          whatsappPhone: true,
          telegramId: true,
          linkCode: true,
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
          updatedAt: true,
        },
      }),
      prisma.bankroll.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
      prisma.bet.findMany({
        where: { userId },
        include: { selections: true },
        orderBy: { createdAt: "asc" },
      }),
      prisma.userBettingProfile.findUnique({ where: { userId } }),
      prisma.subscription.findMany({
        where: { userId },
        select: {
          id: true,
          gateway: true,
          planName: true,
          amount: true,
          status: true,
          currentPeriodEnd: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.session.findMany({
        where: { userId },
        select: { createdAt: true, expiresAt: true, ipAddress: true, userAgent: true },
        orderBy: { createdAt: "desc" },
      }),
      prisma.crmLog.findMany({
        where: { userId },
        select: { event: true, metadata: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
    ]);

    if (!user) return jsonError("Usuário não encontrado.", 404);

    const exportedAt = new Date();
    const payload = {
      exportedAt: exportedAt.toISOString(),
      notice:
        "Exportação dos seus dados pessoais no Salva Aí Bet (LGPD, art. 18). Senhas e tokens de acesso não são exportados.",
      user,
      bankrolls,
      bets,
      bettingProfile,
      subscriptions,
      sessions,
      activityLog: crmLogs,
    };

    await prisma.crmLog.create({ data: { userId, event: "LGPD_DATA_EXPORTED" } });

    const filename = `salva-ai-bet-meus-dados-${exportedAt.toISOString().slice(0, 10)}.json`;
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[api/account/export GET] Error:", error);
    return jsonError("Erro interno ao exportar seus dados.", 500);
  }
}
