import { analyzeMatchup, type MatchupAnalysis } from "@/lib/analytics/matchup";
import { getBettingProfile, getSettledHistory, type BettingProfileView } from "@/lib/analytics/profile-data";
import { matchProfile, type MatchInsight } from "@/lib/analytics/profile-matcher";
import {
  getMatchHistory,
  getUpcomingForMatch,
  type MatchSummary,
  type UpcomingGames,
} from "@/lib/sports-providers/service";
import type { ProviderId } from "@/lib/sports-providers/types";

/**
 * Carga (servidor) da Análise Profunda de Confronto: histórico em cache/provedor/DEMO
 * (`getMatchHistory`) + cálculo puro (`analyzeMatchup`) + aderência ao perfil do usuário
 * (`matchProfile`, o mesmo motor dos cards do Radar).
 */
export interface MatchAnalysisResult {
  match: MatchSummary;
  analysis: MatchupAnalysis;
  insight: MatchInsight;
  /** Próximos jogos de cada time (só do cache, sem cota). */
  upcoming: UpcomingGames;
  profileConfigured: boolean;
  profile: BettingProfileView;
  source: {
    provider: ProviderId | null;
    isMock: boolean;
    fetchedAt: string | null;
    expiresAt: string | null;
    fromCache: boolean;
    notice: string | null;
  };
}

export async function getMatchAnalysis(userId: string, matchId: string): Promise<MatchAnalysisResult | null> {
  const [history, profile, settled] = await Promise.all([
    getMatchHistory(matchId),
    getBettingProfile(userId),
    getSettledHistory(userId),
  ]);
  if (!history) return null;
  const { match } = history;
  const upcoming = await getUpcomingForMatch(match);

  const analysis = analyzeMatchup({
    sport: match.sport,
    homeTeam: match.homeTeam,
    awayTeam: match.awayTeam,
    raw: history.raw,
    seasonStats: match.stats,
  });

  const insight = matchProfile(
    {
      sport: match.sport,
      leagueName: match.leagueName,
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      stats: match.stats,
      highlightCount: match.highlights.length,
    },
    profile,
    settled
  );

  return {
    match,
    analysis,
    insight,
    upcoming,
    profileConfigured: profile.configured,
    profile,
    source: {
      provider: history.source,
      isMock: history.source === "MOCK",
      fetchedAt: history.fetchedAt,
      expiresAt: history.expiresAt,
      fromCache: history.fromCache,
      notice: history.notice,
    },
  };
}
