import { NextRequest, NextResponse } from "next/server";
import { logServerError } from "@/lib/log";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import {
  BetValidationError,
  betInclude,
  isSelectionStatus,
  recalculateBet,
} from "@/lib/bets";
import { parseJsonBody, selectionStatusBodySchema } from "@/lib/bet-input";

/**
 * PATCH /api/selections/[id] — liquida uma seleção isolada.
 * Body: { status: PENDING | GREEN | RED | VOID | HALF_GREEN | HALF_RED }
 * Retorna o bilhete pai já recalculado.
 */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/selections/[id]">) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const { id } = await ctx.params;

  try {
    const selection = await prisma.betSelection.findFirst({
      where: { id, bet: { userId: session.user.id } },
      select: { id: true, betId: true },
    });
    if (!selection) return jsonError("Seleção não encontrada.", 404);

    const body = await parseJsonBody(req, selectionStatusBodySchema);
    if (!isSelectionStatus(body.status)) {
      throw new BetValidationError("Informe um status válido para a seleção.");
    }
    const status = body.status;

    const bet = await prisma.$transaction(async (tx) => {
      await tx.betSelection.update({ where: { id }, data: { status } });
      await recalculateBet(tx, selection.betId);
      return tx.bet.findUniqueOrThrow({ where: { id: selection.betId }, include: betInclude });
    });

    return NextResponse.json({ ok: true, bet });
  } catch (error) {
    if (error instanceof BetValidationError) return jsonError(error.message, error.status);
    logServerError("[api/selections/[id] PATCH]", error);
    return jsonError("Erro interno ao liquidar seleção.", 500);
  }
}
