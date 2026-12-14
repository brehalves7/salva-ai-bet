import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { logServerError } from "@/lib/log";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import {
  BetValidationError,
  betInclude,
  manualSettlement,
  parseSelections,
  recalculateBet,
  round2,
  settlementToData,
} from "@/lib/bets";
import { betBodySchema, parseJsonBody } from "@/lib/bet-input";
import { calculateUnits, classifyBetType } from "@/lib/utils";
import { getAvulsoBankrollId, hasBetWeight, lockAvulso, removeBetWeight, saveBetWeight } from "@/lib/avulso-server";

async function findOwnedBet(id: string, userId: string) {
  return prisma.bet.findFirst({ where: { id, userId }, include: betInclude });
}

/** GET /api/bets/[id] — detalhe do bilhete com seleções. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/bets/[id]">) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;

  const { id } = await ctx.params;
  const bet = await findOwnedBet(id, session.user.id);
  if (!bet) return jsonError("Aposta não encontrada.", 404);
  return NextResponse.json({ bet });
}

/**
 * PATCH /api/bets/[id] — edita o bilhete.
 * Body (todos opcionais): { stake, totalOdd, bookmaker, receiptUrl, bankrollId,
 * isBetBuilder, selections[] }. Enviar `selections` substitui todas as seleções.
 * units, potentialReturn, type e status/retorno/lucro são recalculados.
 */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/bets/[id]">) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const { user } = session;
  const { id } = await ctx.params;

  try {
    const existing = await findOwnedBet(id, user.id);
    if (!existing) return jsonError("Aposta não encontrada.", 404);

    const body = await parseJsonBody(req, betBodySchema);

    const stake = body.stake !== undefined ? Number(body.stake) : existing.stake.toNumber();
    if (!Number.isFinite(stake) || stake <= 0) throw new BetValidationError("stake deve ser > 0.");

    const totalOdd =
      body.totalOdd !== undefined ? Number(body.totalOdd) : existing.totalOdd.toNumber();
    if (!Number.isFinite(totalOdd) || totalOdd < 1) {
      throw new BetValidationError("totalOdd deve ser >= 1.");
    }

    let bankroll = existing.bankroll;
    if (typeof body.bankrollId === "string" && body.bankrollId !== existing.bankrollId) {
      const found = await prisma.bankroll.findFirst({
        where: { id: body.bankrollId, userId: user.id },
        select: { id: true, name: true, unitValue: true, currency: true },
      });
      if (!found) return jsonError("Banca não encontrada para este usuário.", 404);
      bankroll = found;
    }

    const newSelections =
      body.selections !== undefined ? parseSelections(body.selections) : null;
    const selectionCount = newSelections?.length ?? existing.selections.length;
    const isBetBuilder =
      body.isBetBuilder !== undefined
        ? Boolean(body.isBetBuilder)
        : existing.type === "CRIAR_APOSTA";

    const data: Prisma.BetUpdateInput = {
      bankroll: { connect: { id: bankroll.id } },
      type: classifyBetType(selectionCount, isBetBuilder),
      stake: new Prisma.Decimal(stake),
      units: new Prisma.Decimal(calculateUnits(stake, bankroll.unitValue.toNumber())),
      totalOdd: new Prisma.Decimal(totalOdd),
      potentialReturn: new Prisma.Decimal(round2(stake * totalOdd)),
    };
    if (body.bookmaker !== undefined) {
      data.bookmaker = typeof body.bookmaker === "string" ? body.bookmaker.trim() || null : null;
    }
    if (body.receiptUrl !== undefined) {
      data.receiptUrl = typeof body.receiptUrl === "string" ? body.receiptUrl.trim() || null : null;
    }

    const bet = await prisma.$transaction(async (tx) => {
      await lockAvulso(tx, user.id);
      const avulsoId = await getAvulsoBankrollId(user.id, tx);
      const isAvulso = avulsoId === bankroll.id;
      const moved = bankroll.id !== existing.bankrollId;
      if (isAvulso) data.units = null;
      if (newSelections) {
        await tx.betSelection.deleteMany({ where: { betId: id } });
        data.selections = { create: newSelections };
      }
      // Em CASHOUT o lucro depende do retorno informado, então ajusta pela nova stake.
      if (existing.status === "CASHOUT") {
        data.profit = new Prisma.Decimal(round2(existing.returnAmount.toNumber() - stake));
      }
      await tx.bet.update({ where: { id }, data });
      // Editar bilhete anterior ao Avulso não o puxa para os aportes de agora.
      if (await hasBetWeight(tx, user.id, id) ? isAvulso || !moved : isAvulso && moved) {
        await saveBetWeight(tx, user.id, id, stake);
      } else if (moved) await removeBetWeight(tx, user.id, id);

      // Meio Green/Red definido manualmente (sem perna "meio") não pode ser
      // sobrescrito pelo cálculo das pernas: recalcula só os valores.
      const legStatuses = (newSelections ?? existing.selections).map((s) => s.status);
      const hasHalfLeg = legStatuses.some((s) => s === "HALF_GREEN" || s === "HALF_RED");
      const hasPendingLeg = legStatuses.some((s) => s === undefined || s === "PENDING");
      if (
        (existing.status === "HALF_GREEN" || existing.status === "HALF_RED") &&
        !hasHalfLeg &&
        !hasPendingLeg
      ) {
        const result = manualSettlement({ status: existing.status, stake, totalOdd });
        await tx.bet.update({ where: { id }, data: settlementToData(result) });
      } else {
        await recalculateBet(tx, id);
      }
      return tx.bet.findUniqueOrThrow({ where: { id }, include: betInclude });
    });

    return NextResponse.json({ ok: true, bet });
  } catch (error) {
    if (error instanceof BetValidationError) return jsonError(error.message, error.status);
    logServerError("[api/bets/[id] PATCH]", error);
    return jsonError("Erro interno ao editar aposta.", 500);
  }
}

/** DELETE /api/bets/[id] — exclui o bilhete e suas seleções (cascade). */
export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/bets/[id]">) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const { id } = await ctx.params;

  try {
    const result = await prisma.bet.deleteMany({ where: { id, userId: session.user.id } });
    if (result.count === 0) return jsonError("Aposta não encontrada.", 404);

    await prisma.crmLog.create({
      data: { userId: session.user.id, event: "BET_DELETED_WEB", metadata: { betId: id } },
    });

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (error) {
    logServerError("[api/bets/[id] DELETE]", error);
    return jsonError("Erro interno ao excluir aposta.", 500);
  }
}
