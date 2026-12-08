import { NextRequest, NextResponse } from "next/server";
import type { BetStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import {
  BetValidationError,
  betInclude,
  isBetStatus,
  isSelectionStatus,
  manualSettlement,
  recalculateBet,
  settlementToData,
} from "@/lib/bets";

/**
 * PATCH /api/bets/[id]/settle — liquida o bilhete.
 * Body:
 *   selections?: [{ id, status }]  → liquida perna a perna (Raio-X);
 *                                     o status do bilhete é derivado das pernas.
 *   status?: BetStatus | "AUTO"     → força o status do bilhete (ex.: CASHOUT, GREEN).
 *                                     "AUTO" volta a derivar das seleções.
 *   cashoutReturn?: number          → obrigatório quando status = CASHOUT.
 */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/bets/[id]/settle">) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const { id } = await ctx.params;

  try {
    const bet = await prisma.bet.findFirst({
      where: { id, userId: session.user.id },
      include: { selections: { select: { id: true } } },
    });
    if (!bet) return jsonError("Aposta não encontrada.", 404);

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new BetValidationError("Body JSON inválido.");

    const updates: { id: string; status: BetStatus }[] = [];
    if (body.selections !== undefined) {
      if (!Array.isArray(body.selections)) {
        throw new BetValidationError("selections deve ser uma lista de { id, status }.");
      }
      const ownIds = new Set(bet.selections.map((s) => s.id));
      for (const raw of body.selections as Record<string, unknown>[]) {
        if (typeof raw?.id !== "string" || !ownIds.has(raw.id)) {
          throw new BetValidationError(`Seleção ${String(raw?.id)} não pertence a esta aposta.`);
        }
        if (!isSelectionStatus(raw.status)) {
          throw new BetValidationError(`Status inválido para a seleção ${raw.id}.`);
        }
        updates.push({ id: raw.id, status: raw.status });
      }
    }

    const manualStatus = body.status;
    if (manualStatus !== undefined && manualStatus !== "AUTO" && !isBetStatus(manualStatus)) {
      throw new BetValidationError("status inválido.");
    }
    if (updates.length === 0 && manualStatus === undefined) {
      throw new BetValidationError("Informe selections e/ou status.");
    }

    const updated = await prisma.$transaction(async (tx) => {
      for (const u of updates) {
        await tx.betSelection.update({ where: { id: u.id }, data: { status: u.status } });
      }

      if (manualStatus === undefined || manualStatus === "AUTO") {
        if (manualStatus === "AUTO" && bet.status === "CASHOUT") {
          await tx.bet.update({ where: { id }, data: { status: "PENDING" } });
        }
        await recalculateBet(tx, id);
      } else {
        const cashoutReturn =
          body.cashoutReturn !== undefined ? Number(body.cashoutReturn) : undefined;
        const result = manualSettlement({
          status: manualStatus as BetStatus,
          stake: bet.stake.toNumber(),
          totalOdd: bet.totalOdd.toNumber(),
          cashoutReturn,
        });
        await tx.bet.update({ where: { id }, data: settlementToData(result) });
      }

      return tx.bet.findUniqueOrThrow({ where: { id }, include: betInclude });
    });

    return NextResponse.json({ ok: true, bet: updated });
  } catch (error) {
    if (error instanceof BetValidationError) return jsonError(error.message, error.status);
    console.error("[api/bets/[id]/settle PATCH] Error:", error);
    return jsonError("Erro interno ao liquidar aposta.", 500);
  }
}
