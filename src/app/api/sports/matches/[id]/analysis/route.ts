import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiPaidUser } from "@/lib/api-session";
import { getMatchAnalysis } from "@/lib/analytics/matchup-data";

/**
 * GET /api/sports/matches/[id]/analysis — Análise Profunda do confronto.
 * Devolve últimos jogos de cada time, médias, aproveitamento, sequência, casa/fora,
 * confronto direto, projeção simples, leitura de tendências e a aderência ao perfil
 * do usuário logado. Histórico em cache no PostgreSQL (TTL 8–12h) e em memória;
 * sem chave ou sem cota cai nas médias em cache (ou no modo DEMO para jogos MOCK).
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/sports/matches/[id]/analysis">) {
  // Recurso pago (MATCH_ANALYSIS): 403 com a mensagem padrão de bloqueio/upgrade.
  const session = await requireApiPaidUser(req.headers);
  if (!session.ok) return session.response;

  const { id } = await ctx.params;
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return jsonError("Id de jogo inválido.", 400);
  try {
    const result = await getMatchAnalysis(session.user.id, id);
    if (!result) return jsonError("Jogo não encontrado no cache. Atualize a agenda.", 404);
    return NextResponse.json(result);
  } catch (err) {
    console.error("[api/sports/matches/:id/analysis]", err);
    return jsonError("Não foi possível montar a análise agora.", 500);
  }
}
