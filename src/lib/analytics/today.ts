import { teamsOfMatch, type TeamRef } from "@/lib/analytics/teams";
import type { XRayTeam } from "@/lib/analytics/xray";
import type { MatchSummary } from "@/lib/sports-providers/service";

/** Cruza a agenda do dia (a mesma do Radar, em cache) com o histórico do usuário. Puro, client-safe. */

export interface TodayMatch {
  match: MatchSummary;
  teams: TeamRef[];
}

export interface TodaySide {
  team: TeamRef;
  /** Histórico do usuário com o time; null quando nunca apostou nele. */
  history: XRayTeam | null;
}

export interface TodayGame {
  match: MatchSummary;
  sides: TodaySide[];
}

export function toTodayMatches(matches: MatchSummary[]): TodayMatch[] {
  return matches.flatMap((match) => {
    const basketball = match.sport === "NBA";
    const teams = teamsOfMatch(match, basketball);
    return teams.length === 2 ? [{ match, teams }] : [];
  });
}

/** Chave do time → jogo de hoje. */
export const todayByTeam = (today: TodayMatch[]) =>
  new Map(today.flatMap((game) => game.teams.map((team) => [team.key, game.match] as const)));

/** Jogos de hoje com algum time do histórico; quem tem mais apostas primeiro. */
export function todayWithHistory(today: TodayMatch[], teams: XRayTeam[]): TodayGame[] {
  const byKey = new Map(teams.map((t) => [t.key, t]));
  const volume = (game: TodayGame) => game.sides.reduce((sum, s) => sum + (s.history?.picks ?? 0), 0);
  return today
    .map(({ match, teams: pair }) => ({
      match,
      sides: pair.map((team) => ({ team, history: byKey.get(team.key) ?? null })),
    }))
    .filter((game) => game.sides.some((s) => s.history))
    .sort((a, b) => volume(b) - volume(a) || a.match.startsAt.localeCompare(b.match.startsAt));
}
