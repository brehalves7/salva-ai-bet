import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import { DEPOSIT_EVENT, getAvulsoSummary } from "@/lib/avulso-server";

/** DELETE /api/avulso/deposits/[id] — remove um aporte lançado errado. */
export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/avulso/deposits/[id]">) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  const userId = session.user.id;
  const { id } = await ctx.params;

  try {
    const { count } = await prisma.crmLog.deleteMany({ where: { id, userId, event: DEPOSIT_EVENT } });
    if (count === 0) return jsonError("Aporte não encontrado.", 404);
    return NextResponse.json({ summary: await getAvulsoSummary(userId) });
  } catch (error) {
    console.error("[api/avulso/deposits DELETE] Error:", error);
    return jsonError("Erro interno ao remover o aporte.", 500);
  }
}
