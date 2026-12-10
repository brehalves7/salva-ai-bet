import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiAdmin } from "@/lib/api-session";
import { firstZodMessage } from "@/lib/bankrolls";
import { AdminUpdateError, applyAdminUserAction, userActionSchema } from "@/lib/queries/admin";

/**
 * PATCH /api/admin/users/[id] — ações rápidas do Super Admin sobre um cliente.
 * Body: { action, ... }
 * - ACTIVATE { billingCycle?, planPrice?, currentPeriodEnd? }: ativa/renova o pago (+30 ou +365 dias) e tira o bloqueio.
 * - BLOCK { reason }: bloqueio manual com motivo. UNBLOCK: tira o bloqueio.
 * - SET_FREE / CANCEL: rebaixa para o Free. EXTEND_TRIAL { days }: libera dias de teste.
 * - UPDATE { role?, billingCycle?, planPrice?, currentPeriodEnd? }: ajustes manuais.
 * Não deixa o admin rebaixar a si mesmo nem uma conta listada em ADMIN_EMAIL.
 * Toda alteração gera `CrmLog` `ADMIN_USER_UPDATED`.
 */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/admin/users/[id]">) {
  const session = await requireApiAdmin(req.headers);
  if (!session.ok) return session.response;
  const { id } = await ctx.params;

  const parsed = userActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(firstZodMessage(parsed.error), 400);

  try {
    const user = await applyAdminUserAction(id, parsed.data, session.user.id);
    return NextResponse.json({ ok: true, user });
  } catch (error) {
    if (error instanceof AdminUpdateError) return jsonError(error.message, error.status);
    console.error("[api/admin/users/[id] PATCH] Error:", error);
    return jsonError("Erro interno ao atualizar o cliente.", 500);
  }
}
