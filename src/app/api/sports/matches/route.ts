import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiUser } from "@/lib/api-session";
import { resolveRole } from "@/lib/admin";
import { isSport, listMatches } from "@/lib/sports-providers/service";
import { todayInBrazil } from "@/lib/sports-providers/types";
import { withInsights } from "@/lib/analytics/profile-data";

/** Janela de datas aceita (evita gastar cota gratuita com dias aleatórios). */
const MAX_DAYS_AWAY = 7;

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);
}

/**
 * GET /api/sports/matches?sport=FOOTBALL|NBA&date=YYYY-MM-DD&search=flamengo&refresh=1&onlyHighMatch=true
 * Lê do cache no PostgreSQL; só consulta a API gratuita quando o cache do dia expirou.
 * Cada jogo traz `insight` (Etapa 3A): aderência 0–100, selo, acerto histórico do usuário e sinais.
 * `onlyHighMatch=true` devolve só os jogos com selo ALTA_ADERENCIA.
 */
export async function GET(req: NextRequest) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;

  const params = req.nextUrl.searchParams;
  const sportParam = params.get("sport")?.toUpperCase();
  if (sportParam && sportParam !== "ALL" && !isSport(sportParam)) {
    return jsonError("Esporte inválido. Use FOOTBALL, NBA ou ALL.", 400);
  }

  const today = todayInBrazil();
  const date = params.get("date") ?? today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`))) {
    return jsonError("Data inválida. Use o formato AAAA-MM-DD.", 400);
  }
  if (Math.abs(daysBetween(date, today)) > MAX_DAYS_AWAY) {
    return jsonError(`Escolha uma data até ${MAX_DAYS_AWAY} dias antes ou depois de hoje.`, 400);
  }

  // Agenda crua fica aberta (MatchPicker do registro de aposta no plano Free);
  // aderência do Radar e refresh forçado da cota são recursos pagos.
  const hasPaidAccess =
    session.user.access.hasPaidAccess || (await resolveRole(session.user)) === "ADMIN";

  const search = params.get("search")?.trim().slice(0, 60) || undefined;
  const forceRefresh = hasPaidAccess && params.get("refresh") === "1";
  const onlyHighMatch = params.get("onlyHighMatch") === "true" || params.get("onlyHighMatch") === "1";

  try {
    const result = await listMatches({
      date,
      sports: isSport(sportParam) ? [sportParam] : undefined,
      search,
      forceRefresh,
    });
    if (!hasPaidAccess) return NextResponse.json(result);
    return NextResponse.json(await withInsights(session.user.id, result, { onlyHighMatch }));
  } catch (err) {
    console.error("[api/sports/matches]", err);
    return jsonError("Não foi possível carregar a agenda agora.", 500);
  }
}
