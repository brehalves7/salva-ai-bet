import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import { addDeposit, getAvulsoBankrollId, lockAvulso } from "@/lib/avulso-server";
import { ONBOARDING_EVENT, getPlayStyle, playStyleSchema } from "@/lib/onboarding";

/** GET /api/onboarding/style — estilo de jogo atual (null se nunca respondeu). */
export async function GET(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  return NextResponse.json({ playStyle: await getPlayStyle(session.user.id) });
}

/**
 * PUT /api/onboarding/style — grava o estilo de jogo:
 * - AVULSO { firstDeposit? }: sem unidade; aportes e % no banco. Saldo inicial e
 *   unidade da banca ficam intactos para quando voltar à Banca Definida.
 * - BANCA { bankrollAmount, unitValue }: saldo inicial = banca, 1u = stake
 *   (as unidades das apostas da banca são recalculadas). Os aportes do Avulso continuam salvos.
 * - SKIP: só registra que pulou (pode escolher depois).
 */
export async function PUT(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const userId = session.user.id;

  const parsed = playStyleSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Dados inválidos.", 400);
  const input = parsed.data;

  try {
    await prisma.$transaction(async (tx) => {
      await lockAvulso(tx, userId);
      const bankroll = await tx.bankroll.findFirst({
        where: { userId },
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      });
      const avulsoBankrollId = (await getAvulsoBankrollId(userId, tx)) ?? bankroll?.id ?? null;

      if (input.style === "BANCA" && bankroll) {
        await tx.bankroll.update({
          where: { id: bankroll.id },
          data: {
            initialBalance: new Prisma.Decimal(input.bankrollAmount),
            unitValue: new Prisma.Decimal(input.unitValue),
          },
        });
        await tx.$executeRaw`UPDATE "Bet" SET "units" = ROUND("stake" / ${input.unitValue}::numeric, 2) WHERE "bankrollId" = ${bankroll.id}`;
      }
      if (input.style === "AVULSO" && input.firstDeposit) {
        await addDeposit(tx, userId, Math.round(input.firstDeposit * 100) / 100);
      }
      await tx.crmLog.create({
        data: {
          userId,
          event: ONBOARDING_EVENT,
          metadata:
            input.style === "SKIP"
              ? { style: null, skipped: true }
              : input.style === "AVULSO"
                ? { style: "AVULSO", bankrollId: avulsoBankrollId }
                : { ...input },
        },
      });
    });

    return NextResponse.json({ playStyle: await getPlayStyle(userId) });
  } catch (error) {
    console.error("[api/onboarding/style PUT] Error:", error);
    return jsonError("Erro interno ao salvar o estilo de jogo.", 500);
  }
}
