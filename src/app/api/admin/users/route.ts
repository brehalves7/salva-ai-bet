import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiAdmin } from "@/lib/api-session";
import { firstZodMessage } from "@/lib/bankrolls";
import { listAdminUsers, listUsersQuerySchema } from "@/lib/queries/admin";

/**
 * GET /api/admin/users — clientes para o Super Admin.
 * Query: `q` (nome, e-mail ou SAB-XXXX), `plan` (FREE|PRO|ANNUAL),
 * `status` (TRIAL|ACTIVE|PAST_DUE|CANCELED|INACTIVE), `role` (USER|ADMIN),
 * `page` (padrão 1) e `pageSize` (padrão 50, máx. 1000).
 */
export async function GET(req: NextRequest) {
  const session = await requireApiAdmin(req.headers);
  if (!session.ok) return session.response;

  const params = Object.fromEntries(
    [...req.nextUrl.searchParams.entries()].filter(([, value]) => value !== "")
  );
  const parsed = listUsersQuerySchema.safeParse(params);
  if (!parsed.success) return jsonError(firstZodMessage(parsed.error), 400);

  try {
    return NextResponse.json(await listAdminUsers(parsed.data));
  } catch (error) {
    console.error("[api/admin/users GET] Error:", error);
    return jsonError("Erro interno ao listar clientes.", 500);
  }
}
