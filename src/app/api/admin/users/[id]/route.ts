import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiAdmin } from "@/lib/api-session";
import { firstZodMessage } from "@/lib/bankrolls";
import { AdminUpdateError, updateAdminUser, updateUserSchema } from "@/lib/queries/admin";

/**
 * PATCH /api/admin/users/[id] — altera plano, status ou role de um cliente.
 * Body (todos opcionais, ao menos um): { plan, planStatus, role, planPrice, extendTrialDays }.
 * - Trocar `plan` sem `planPrice` aplica o preço de tabela (PRO 49,90/mês; ANNUAL 478,80/ano); FREE zera o preço.
 * - `extendTrialDays` ("liberar acesso") volta para TRIAL e soma os dias ao fim do teste.
 * - Não deixa o admin rebaixar a si mesmo nem uma conta listada em ADMIN_EMAIL.
 * Toda alteração gera `CrmLog` `ADMIN_USER_UPDATED`.
 */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/admin/users/[id]">) {
  const session = await requireApiAdmin(req.headers);
  if (!session.ok) return session.response;
  const { id } = await ctx.params;

  const parsed = updateUserSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(firstZodMessage(parsed.error), 400);

  try {
    const user = await updateAdminUser(id, parsed.data, session.user.id);
    return NextResponse.json({ ok: true, user });
  } catch (error) {
    if (error instanceof AdminUpdateError) return jsonError(error.message, error.status);
    console.error("[api/admin/users/[id] PATCH] Error:", error);
    return jsonError("Erro interno ao atualizar o cliente.", 500);
  }
}
