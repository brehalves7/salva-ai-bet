import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import { ONBOARDING_EVENT, getPlayStyle, playStyleSchema } from "@/lib/onboarding";

/** GET /api/onboarding/style — estilo de jogo atual (null se nunca respondeu). */
export async function GET(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  return NextResponse.json({ playStyle: await getPlayStyle(session.user.id) });
}

/**
 * PUT /api/onboarding/style — grava o estilo e ajusta a banca padrão:
 * - AVULSO { typicalStake }: saldo inicial 0 (o painel mostra só o resultado
 *   acumulado) e 1u = a entrada típica do dia.
 * - BANCA { bankrollAmount, unitValue }: saldo inicial = banca, 1u = stake.
 * - SKIP: só registra que pulou (pode escolher depois).
 * As unidades das apostas já salvas na banca são recalculadas pelo novo 1u.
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
      if (input.style !== "SKIP") {
        const bankroll = await tx.bankroll.findFirst({
          where: { userId },
          orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
        });
        if (bankroll) {
          const initialBalance = input.style === "BANCA" ? input.bankrollAmount : 0;
          const unitValue = input.style === "BANCA" ? input.unitValue : input.typicalStake;
          await tx.bankroll.update({
            where: { id: bankroll.id },
            data: {
              initialBalance: new Prisma.Decimal(initialBalance),
              unitValue: new Prisma.Decimal(unitValue),
            },
          });
          await tx.$executeRaw`UPDATE "Bet" SET "units" = ROUND("stake" / ${unitValue}::numeric, 2) WHERE "bankrollId" = ${bankroll.id}`;
        }
      }
      await tx.crmLog.create({
        data: {
          userId,
          event: ONBOARDING_EVENT,
          metadata: input.style === "SKIP" ? { style: null, skipped: true } : { ...input },
        },
      });
    });

    return NextResponse.json({ playStyle: await getPlayStyle(userId) });
  } catch (error) {
    console.error("[api/onboarding/style PUT] Error:", error);
    return jsonError("Erro interno ao salvar o estilo de jogo.", 500);
  }
}
