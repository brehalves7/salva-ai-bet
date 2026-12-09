import type { UserBettingProfile } from "@prisma/client";
import prisma from "@/lib/prisma";
import { isSport, type ListMatchesResult, type MatchSummary } from "@/lib/sports-providers/service";
import {
  DEFAULT_PROFILE,
  PROFILE_MARKETS,
  isProfileConfigured,
  matchProfile,
  type BettingProfileInput,
  type HistorySelection,
  type MatchInsight,
  type ProfileMarket,
} from "@/lib/analytics/profile-matcher";

/**
 * Carregamento (servidor) do perfil e do histórico usados pelo motor de aderência.
 * O cálculo em si fica em `profile-matcher.ts` (função pura).
 */

export interface BettingProfileView extends BettingProfileInput {
  configured: boolean;
  updatedAt: string | null;
}

export type MatchWithInsight = MatchSummary & { insight: MatchInsight };

export interface RadarResult extends Omit<ListMatchesResult, "matches"> {
  matches: MatchWithInsight[];
  profileConfigured: boolean;
  profile: BettingProfileView;
  /** Total de jogos do dia antes do filtro de alta aderência. */
  totalMatches: number;
}

const isMarket = (v: string): v is ProfileMarket => (PROFILE_MARKETS as readonly string[]).includes(v);

export function toProfileView(row: UserBettingProfile | null): BettingProfileView {
  if (!row) return { ...DEFAULT_PROFILE, configured: false, updatedAt: null };
  const input: BettingProfileInput = {
    preferredSports: row.preferredSports.filter(isSport),
    favoriteMarkets: row.favoriteMarkets.filter(isMarket),
    preferredDirection: row.preferredDirection,
    minOdd: row.minOdd,
    maxOdd: row.maxOdd,
    favoriteLeagues: row.favoriteLeagues,
    favoriteTeams: row.favoriteTeams,
    minSampleSize: row.minSampleSize,
  };
  return { ...input, configured: isProfileConfigured(input), updatedAt: row.updatedAt.toISOString() };
}

export async function getBettingProfile(userId: string): Promise<BettingProfileView> {
  const row = await prisma.userBettingProfile.findUnique({ where: { userId } });
  return toProfileView(row);
}

/** Seleções liquidadas do usuário (pendentes não entram na taxa). Limite para manter a resposta leve. */
export async function getSettledHistory(userId: string): Promise<HistorySelection[]> {
  const rows = await prisma.betSelection.findMany({
    where: { bet: { userId }, status: { not: "PENDING" } },
    select: {
      sport: true,
      matchName: true,
      homeTeam: true,
      awayTeam: true,
      normalizedTeamName: true,
      marketCategory: true,
      odd: true,
      status: true,
    },
    orderBy: { bet: { createdAt: "desc" } },
    take: 2000,
  });
  return rows.map((r) => ({ ...r, odd: r.odd === null ? null : Number(r.odd) }));
}

/** Acrescenta aderência, selo, taxa histórica e sinais a cada jogo da agenda. */
export async function withInsights(
  userId: string,
  result: ListMatchesResult,
  options: { onlyHighMatch?: boolean } = {}
): Promise<RadarResult> {
  const [profile, history] = await Promise.all([getBettingProfile(userId), getSettledHistory(userId)]);

  const enriched: MatchWithInsight[] = result.matches.map((m) => ({
    ...m,
    insight: matchProfile(
      {
        sport: m.sport,
        leagueName: m.leagueName,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
        stats: m.stats,
        highlightCount: m.highlights.length,
      },
      profile,
      history
    ),
  }));

  return {
    ...result,
    matches: options.onlyHighMatch
      ? enriched.filter((m) => m.insight.badge === "ALTA_ADERENCIA")
      : enriched,
    profileConfigured: profile.configured,
    profile,
    totalMatches: enriched.length,
  };
}
