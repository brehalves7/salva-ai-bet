import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api-session";
import { getMatchDetail } from "@/lib/sports-providers/service";

/** GET /api/sports/matches/[id] — confronto do cache com médias dos times e jogadores. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/sports/matches/[id]">) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;

  const { id } = await ctx.params;
  try {
    const match = await getMatchDetail(id);
    if (!match) return jsonError("Jogo não encontrado no cache. Atualize a agenda.", 404);
    return NextResponse.json({ match });
  } catch (err) {
    console.error("[api/sports/matches/:id]", err);
    return jsonError("Não foi possível carregar o jogo agora.", 500);
  }
}
