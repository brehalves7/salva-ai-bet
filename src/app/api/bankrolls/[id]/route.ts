import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import { firstZodMessage, updateBankrollSchema } from "@/lib/bankrolls";
import { toBankrollView } from "@/lib/queries/bets";

/**
 * PATCH /api/bankrolls/[id] — edita a banca do usuário.
 * Body (todos opcionais): { name, type, tipsterName, subscriptionCost,
 * initialBalance, unitValue, isDefault, recalculateUnits }.
 * Com `recalculateUnits: true`, as unidades (`units`) de todas as apostas da
 * banca são recalculadas pelo novo valor da unidade (stake / unitValue).
 * `isDefault: true` passa o selo de padrão para esta banca.
 */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/bankrolls/[id]">) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const userId = session.user.id;
  const { id } = await ctx.params;

  const parsed = updateBankrollSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(firstZodMessage(parsed.error), 400);
  const input = parsed.data;

  try {
    const bankroll = await prisma.bankroll.findFirst({ where: { id, userId } });
    if (!bankroll) return jsonError("Banca não encontrada.", 404);

    if (input.isDefault === false && bankroll.isDefault) {
      return jsonError("Para trocar a banca padrão, marque outra banca como padrão.", 400);
    }

    const type = input.type ?? bankroll.type;
    const data: Prisma.BankrollUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.type !== undefined) data.type = input.type;
    if (type === "PERSONAL") {
      data.tipsterName = null;
      data.subscriptionCost = new Prisma.Decimal(0);
    } else {
      if (input.tipsterName !== undefined) data.tipsterName = input.tipsterName ?? input.name ?? bankroll.name;
      else if (!bankroll.tipsterName) data.tipsterName = input.name ?? bankroll.name;
      if (input.subscriptionCost !== undefined) data.subscriptionCost = new Prisma.Decimal(input.subscriptionCost);
    }
    if (input.initialBalance !== undefined) data.initialBalance = new Prisma.Decimal(input.initialBalance);
    if (input.unitValue !== undefined) data.unitValue = new Prisma.Decimal(input.unitValue);
    if (input.isDefault) data.isDefault = true;

    const unitValue = input.unitValue ?? null;
    const recalculate = input.recalculateUnits === true && unitValue !== null;

    const updated = await prisma.$transaction(async (tx) => {
      if (input.isDefault && !bankroll.isDefault) {
        await tx.bankroll.updateMany({ where: { userId, NOT: { id } }, data: { isDefault: false } });
      }
      const result = await tx.bankroll.update({ where: { id }, data });
      if (recalculate) {
        await tx.$executeRaw`UPDATE "Bet" SET "units" = ROUND("stake" / ${unitValue}::numeric, 2) WHERE "bankrollId" = ${id}`;
      }
      return result;
    });

    return NextResponse.json({
      ok: true,
      bankroll: toBankrollView(updated),
      unitsRecalculated: recalculate,
    });
  } catch (error) {
    console.error("[api/bankrolls/[id] PATCH] Error:", error);
    return jsonError("Erro interno ao salvar a banca.", 500);
  }
}

/**
 * DELETE /api/bankrolls/[id] — exclui a banca. Nunca a última do usuário.
 * Query: `bets=move` (padrão) leva os bilhetes para `moveTo` (ou para a banca
 * padrão restante), recalculando as unidades pela unidade da banca de destino;
 * `bets=delete` apaga os bilhetes junto. Se a excluída era a padrão, a de
 * destino (ou a mais antiga) vira a padrão.
 */
export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/bankrolls/[id]">) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const userId = session.user.id;
  const { id } = await ctx.params;
  const q = req.nextUrl.searchParams;
  const betsMode = q.get("bets") ?? "move";
  if (betsMode !== "move" && betsMode !== "delete") {
    return jsonError("Parâmetro bets inválido (use move ou delete).", 400);
  }

  try {
    const bankrolls = await prisma.bankroll.findMany({
      where: { userId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });
    const target = bankrolls.find((b) => b.id === id);
    if (!target) return jsonError("Banca não encontrada.", 404);
    if (bankrolls.length <= 1) {
      return jsonError("Você precisa ter pelo menos uma banca. Crie outra antes de excluir esta.", 409);
    }

    const others = bankrolls.filter((b) => b.id !== id);
    const moveToId = q.get("moveTo");
    const destination = moveToId ? others.find((b) => b.id === moveToId) : others[0];
    if (!destination) return jsonError("Banca de destino não encontrada.", 404);

    const result = await prisma.$transaction(async (tx) => {
      let moved = 0;
      let deleted = 0;
      if (betsMode === "move") {
        moved = await tx.$executeRaw`UPDATE "Bet" SET "bankrollId" = ${destination.id}, "units" = ROUND("stake" / ${destination.unitValue}::numeric, 2) WHERE "bankrollId" = ${id} AND "userId" = ${userId}`;
      } else {
        // As seleções caem junto pelo onDelete: Cascade.
        deleted = (await tx.bet.deleteMany({ where: { bankrollId: id, userId } })).count;
      }

      await tx.bankroll.delete({ where: { id } });
      if (target.isDefault) {
        await tx.bankroll.update({ where: { id: destination.id }, data: { isDefault: true } });
      }

      await tx.crmLog.create({
        data: {
          userId,
          event: "BANKROLL_DELETED",
          metadata: { bankrollId: id, name: target.name, betsMode, moved, deleted, destinationId: destination.id },
        },
      });
      return { moved, deleted };
    });

    return NextResponse.json({ ok: true, ...result, destinationId: destination.id });
  } catch (error) {
    console.error("[api/bankrolls/[id] DELETE] Error:", error);
    return jsonError("Erro interno ao excluir a banca.", 500);
  }
}
