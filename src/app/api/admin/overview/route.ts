import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiAdmin } from "@/lib/api-session";
import { getAdminOverview } from "@/lib/queries/admin";

/**
 * GET /api/admin/overview — métricas do SaaS para o Super Admin:
 * total de usuários, assinantes ativos, MRR (anual / 12), total de apostas e
 * consumo atual da cota gratuita (API-Football e BALLDONTLIE).
 */
export async function GET(req: NextRequest) {
  const session = await requireApiAdmin(req.headers);
  if (!session.ok) return session.response;

  try {
    return NextResponse.json(await getAdminOverview());
  } catch (error) {
    console.error("[api/admin/overview GET] Error:", error);
    return jsonError("Erro interno ao calcular as métricas.", 500);
  }
}
