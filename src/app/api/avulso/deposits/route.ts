import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import { addDeposit, getAvulsoBankrollId, getAvulsoSummary, lockAvulso } from "@/lib/avulso-server";

const depositSchema = z.object({
  amount: z
    .number({ error: "Informe o valor do aporte." })
    .min(0.01, "O aporte deve ser maior que zero.")
    .max(1_000_000, "Valor acima do limite.")
    .transform((v) => Math.round(v * 100) / 100),
});

/** GET /api/avulso/deposits — saldo, base do dia e aportes de hoje. */
export async function GET(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  return NextResponse.json({ summary: await getAvulsoSummary(session.user.id) });
}

/** POST /api/avulso/deposits { amount } — novo aporte (quantos quiser no mesmo dia). */
export async function POST(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const userId = session.user.id;

  const parsed = depositSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Dados inválidos.", 400);

  try {
    const summary = await prisma.$transaction(async (tx) => {
      await lockAvulso(tx, userId);
      if (!(await getAvulsoBankrollId(userId, tx))) return null;
      await addDeposit(tx, userId, parsed.data.amount);
      return getAvulsoSummary(userId, tx);
    });
    if (!summary) return jsonError("Aportes são do estilo Avulso. Troque o estilo de jogo no painel.", 409);
    return NextResponse.json({ summary }, { status: 201 });
  } catch (error) {
    console.error("[api/avulso/deposits POST] Error:", error);
    return jsonError("Erro interno ao salvar o aporte.", 500);
  }
}
