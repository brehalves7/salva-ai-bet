import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import { paidAccessDenied } from "@/lib/billing/server";
import { MAX_BANKROLLS, createBankrollSchema, firstZodMessage } from "@/lib/bankrolls";
import { listBankrolls, toBankrollView } from "@/lib/queries/bets";

/** GET /api/bankrolls — bancas do usuário (a padrão primeiro). */
export async function GET(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;

  try {
    const bankrolls = await listBankrolls(session.user.id);
    return NextResponse.json({ bankrolls });
  } catch (error) {
    console.error("[api/bankrolls GET] Error:", error);
    return jsonError("Erro interno ao listar as bancas.", 500);
  }
}

/**
 * POST /api/bankrolls — cria uma banca própria ou de tipster.
 * Body: { name, type?, tipsterName?, subscriptionCost?, initialBalance, unitValue, isDefault? }
 * Banca PERSONAL não tem tipster nem custo de VIP.
 */
export async function POST(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const userId = session.user.id;

  const parsed = createBankrollSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(firstZodMessage(parsed.error), 400);
  const input = parsed.data;
  const isTipster = input.type === "TIPSTER";

  // Plano Free fica com 1 banca; a partir da segunda é recurso pago (MULTI_BANKROLL).
  if (!session.user.access.hasPaidAccess && session.user.role !== "ADMIN") {
    const existing = await prisma.bankroll.count({ where: { userId } });
    if (existing >= 1) return paidAccessDenied(session.user.access);
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const count = await tx.bankroll.count({ where: { userId } });
      if (count >= MAX_BANKROLLS) return null;

      // A primeira banca é sempre a padrão; pedir isDefault tira o selo das outras.
      const makeDefault = input.isDefault || count === 0;
      if (makeDefault) {
        await tx.bankroll.updateMany({ where: { userId }, data: { isDefault: false } });
      }

      return tx.bankroll.create({
        data: {
          userId,
          name: input.name,
          type: input.type,
          tipsterName: isTipster ? input.tipsterName ?? input.name : null,
          subscriptionCost: new Prisma.Decimal(isTipster ? input.subscriptionCost : 0),
          initialBalance: new Prisma.Decimal(input.initialBalance),
          unitValue: new Prisma.Decimal(input.unitValue),
          isDefault: makeDefault,
        },
      });
    });

    if (!created) return jsonError(`Limite de ${MAX_BANKROLLS} bancas atingido. Exclua uma para criar outra.`, 409);
    return NextResponse.json({ ok: true, bankroll: toBankrollView(created) }, { status: 201 });
  } catch (error) {
    console.error("[api/bankrolls POST] Error:", error);
    return jsonError("Erro interno ao criar a banca.", 500);
  }
}
