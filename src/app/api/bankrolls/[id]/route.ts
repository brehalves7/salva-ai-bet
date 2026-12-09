import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import { BetValidationError } from "@/lib/settlement";

/**
 * PATCH /api/bankrolls/[id] — configura a banca do usuário.
 * Body (todos opcionais): { name, initialBalance, unitValue, recalculateUnits }.
 * Com `recalculateUnits: true`, as unidades (`units`) de todas as apostas da
 * banca são recalculadas pelo novo valor da unidade (stake / unitValue).
 */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/bankrolls/[id]">) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const { id } = await ctx.params;

  try {
    const bankroll = await prisma.bankroll.findFirst({
      where: { id, userId: session.user.id },
    });
    if (!bankroll) return jsonError("Banca não encontrada.", 404);

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) throw new BetValidationError("Dados inválidos.");

    const data: Prisma.BankrollUpdateInput = {};

    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name) throw new BetValidationError("Dê um nome para a banca.");
      if (name.length > 60) throw new BetValidationError("O nome da banca pode ter até 60 caracteres.");
      data.name = name;
    }

    if (body.initialBalance !== undefined) {
      const value = Number(body.initialBalance);
      if (!Number.isFinite(value) || value < 0) {
        throw new BetValidationError("O saldo inicial deve ser um valor igual ou maior que zero.");
      }
      if (value > 9_999_999_999) throw new BetValidationError("Saldo inicial acima do limite permitido.");
      data.initialBalance = new Prisma.Decimal(value);
    }

    let unitValue: number | null = null;
    if (body.unitValue !== undefined) {
      unitValue = Number(body.unitValue);
      if (!Number.isFinite(unitValue) || unitValue <= 0) {
        throw new BetValidationError("O valor da unidade (1u) deve ser maior que zero.");
      }
      if (unitValue > 99_999_999) throw new BetValidationError("Valor da unidade acima do limite permitido.");
      data.unitValue = new Prisma.Decimal(unitValue);
    }

    const recalculate = body.recalculateUnits === true && unitValue !== null;

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.bankroll.update({ where: { id }, data });
      if (recalculate) {
        await tx.$executeRaw`UPDATE "Bet" SET "units" = ROUND("stake" / ${unitValue}::numeric, 2) WHERE "bankrollId" = ${id}`;
      }
      return result;
    });

    return NextResponse.json({
      ok: true,
      bankroll: {
        id: updated.id,
        name: updated.name,
        initialBalance: Number(updated.initialBalance),
        unitValue: Number(updated.unitValue),
        currency: updated.currency,
      },
      unitsRecalculated: recalculate,
    });
  } catch (error) {
    if (error instanceof BetValidationError) return jsonError(error.message, error.status);
    console.error("[api/bankrolls/[id] PATCH] Error:", error);
    return jsonError("Erro interno ao salvar a banca.", 500);
  }
}
