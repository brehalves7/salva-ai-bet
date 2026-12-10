import { normalizeEntityName } from "@/lib/normalize";
import { asNumber, asString, fetchJson, isRecord } from "./http";
import {
  ProviderError,
  ProviderLimitError,
  emptyAverages,
  emptyTeamStats,
  resultOf,
  round1,
  type MatchDetailsEnrichment,
  type MatchHistoryRaw,
  type TeamGame,
  type MatchStatus,
  type NormalizedMatch,
  type NormalizedPlayerStat,
  type NormalizedTeamStats,
  type ProviderBudget,
  type SportsDataProvider,
} from "./types";

/**
 * BALLDONTLIE (NBA) — SOMENTE plano gratuito: 5 req/min, endpoints Teams, Players e Games.
 * Nada de stats/box score, season averages, injuries ou players/active (ALL-STAR/GOAT pagos).
 *  - GET /v1/games?dates[]=YYYY-MM-DD                      (1 req = rodada do dia)
 *  - GET /v1/games?start_date&end_date&per_page=100         (1-2 req = últimos 14 dias, médias de pontos)
 *  - GET /v1/players?team_ids[]=X&per_page=100              (1 req por time, só no detalhe)
 * Médias por jogador (pontos, rebotes...) não existem no plano gratuito: ficam null.
 */
const BASE_URL = "https://api.balldontlie.io";
const RECENT_DAYS = 14;
const MAX_RECENT_PAGES = 2;

const POSITION_ORDER: Record<string, number> = { G: 0, "G-F": 1, F: 2, "F-G": 2, "F-C": 3, C: 4, "C-F": 4 };

type BdlTeam = { id: number; name: string };

function teamOf(value: unknown): BdlTeam | null {
  if (!isRecord(value)) return null;
  const id = asNumber(value.id);
  const name = asString(value.full_name) ?? asString(value.name);
  return id !== null && name ? { id, name } : null;
}

function mapStatus(status: string | null, period: number | null): MatchStatus {
  if (status && /final/i.test(status)) return "FINISHED";
  if (period !== null && period > 0) return "LIVE";
  return "SCHEDULED";
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export class BallDontLieAdapter implements SportsDataProvider {
  readonly id = "BALLDONTLIE" as const;
  readonly sport = "NBA" as const;
  readonly isMock = false;

  constructor(private readonly apiKey: string) {}

  private async request(
    path: string,
    params: [string, string | number][],
    budget: ProviderBudget
  ): Promise<Record<string, unknown>> {
    if (budget.remaining <= 0) {
      throw new ProviderLimitError("Limite gratuito da BALLDONTLIE (5 req/min) atingido. Tente em 1 minuto.");
    }
    const url = new URL(path, BASE_URL);
    for (const [k, v] of params) url.searchParams.append(k, String(v));
    await budget.consume();
    const { body } = await fetchJson(url.toString(), { Authorization: this.apiKey });
    if (!isRecord(body)) throw new ProviderError("Resposta inesperada da BALLDONTLIE.");
    return body;
  }

  async getMatchesByDate(date: string, budget: ProviderBudget): Promise<NormalizedMatch[]> {
    const body = await this.request("/v1/games", [["dates[]", date], ["per_page", 100]], budget);
    const data = Array.isArray(body.data) ? body.data : [];

    const matches: NormalizedMatch[] = [];
    for (const g of data) {
      if (!isRecord(g)) continue;
      const id = asNumber(g.id);
      const home = teamOf(g.home_team);
      const away = teamOf(g.visitor_team);
      if (id === null || !home || !away) continue;

      const statusText = asString(g.status);
      const period = asNumber(g.period);
      const status = mapStatus(statusText, period);
      const datetime = asString(g.datetime) ?? (statusText && !Number.isNaN(Date.parse(statusText)) ? statusText : null);
      const startsAt = datetime ? new Date(datetime) : new Date(`${date}T23:00:00Z`);
      const homeScore = asNumber(g.home_team_score);
      const awayScore = asNumber(g.visitor_team_score);

      matches.push({
        sport: "NBA",
        provider: "BALLDONTLIE",
        externalEventId: String(id),
        // Data da rodada americana (como o apostador procura "os jogos da NBA de hoje").
        eventDate: date,
        leagueName: g.postseason === true ? "NBA Playoffs" : "NBA",
        homeTeam: home.name,
        awayTeam: away.name,
        startsAt: Number.isNaN(startsAt.getTime()) ? new Date(`${date}T23:00:00Z`) : startsAt,
        status,
        homeScore: status === "SCHEDULED" ? null : homeScore,
        awayScore: status === "SCHEDULED" ? null : awayScore,
        stats: null,
        players: null,
        meta: { homeTeamId: home.id, awayTeamId: away.id },
      });
    }

    if (matches.length > 0 && budget.remaining >= 1) {
      try {
        const averages = await this.recentTeamAverages(date, budget);
        const fetchedAt = new Date().toISOString();
        for (const m of matches) {
          m.stats = {
            home: averages.get(Number(m.meta?.homeTeamId)) ?? null,
            away: averages.get(Number(m.meta?.awayTeamId)) ?? null,
            note: `Pontos calculados nos jogos dos últimos ${RECENT_DAYS} dias. Rebotes, assistências e bolas de 3 exigem plano pago.`,
            fetchedAt,
          };
        }
      } catch (err) {
        if (!(err instanceof ProviderLimitError || err instanceof ProviderError)) throw err;
        // Sem médias: a agenda continua válida.
      }
    }

    return matches.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  }

  /** Médias de pontos feitos/sofridos e forma por time, a partir dos jogos finalizados recentes. */
  private async recentTeamAverages(date: string, budget: ProviderBudget) {
    type Acc = { team: BdlTeam; pf: number; pa: number; n: number; results: { at: number; win: boolean }[] };
    const acc = new Map<number, Acc>();
    const add = (team: BdlTeam, pf: number, pa: number, at: number) => {
      const row = acc.get(team.id) ?? { team, pf: 0, pa: 0, n: 0, results: [] };
      row.pf += pf;
      row.pa += pa;
      row.n += 1;
      row.results.push({ at, win: pf > pa });
      acc.set(team.id, row);
    };

    let cursor: number | null = null;
    for (let page = 0; page < MAX_RECENT_PAGES; page++) {
      if (page > 0 && budget.remaining < 1) break;
      const params: [string, string | number][] = [
        ["start_date", shiftDate(date, -RECENT_DAYS)],
        ["end_date", shiftDate(date, -1)],
        ["per_page", 100],
      ];
      if (cursor !== null) params.push(["cursor", cursor]);
      const body = await this.request("/v1/games", params, budget);
      for (const g of Array.isArray(body.data) ? body.data : []) {
        if (!isRecord(g) || !/final/i.test(String(g.status ?? ""))) continue;
        const home = teamOf(g.home_team);
        const away = teamOf(g.visitor_team);
        const hs = asNumber(g.home_team_score);
        const vs = asNumber(g.visitor_team_score);
        if (!home || !away || hs === null || vs === null || hs + vs === 0) continue;
        const at = Date.parse(String(g.datetime ?? g.date ?? "")) || 0;
        add(home, hs, vs, at);
        add(away, vs, hs, at);
      }
      const meta = isRecord(body.meta) ? body.meta : {};
      cursor = asNumber(meta.next_cursor);
      if (cursor === null) break;
    }

    const result = new Map<number, NormalizedTeamStats>();
    for (const [id, row] of acc) {
      const stats = emptyTeamStats(row.team.name, normalizeEntityName(row.team.name));
      stats.sampleSize = row.n;
      stats.pointsForAvg = round1(row.pf / row.n);
      stats.pointsAgainstAvg = round1(row.pa / row.n);
      stats.form = row.results
        .sort((a, b) => a.at - b.at)
        .slice(-5)
        .map((r) => (r.win ? "W" : "L"))
        .join("");
      result.set(id, stats);
    }
    return result;
  }

  async getMatchDetails(
    match: NormalizedMatch,
    budget: ProviderBudget,
    options: { statsOnly?: boolean } = {}
  ): Promise<MatchDetailsEnrichment> {
    if (options.statsOnly) return {};
    const players: NormalizedPlayerStat[] = [];

    for (const side of ["home", "away"] as const) {
      const teamId = match.meta?.[`${side}TeamId`];
      if (!teamId) continue;
      if (budget.remaining < 1) break;
      const teamName = side === "home" ? match.homeTeam : match.awayTeam;
      const body = await this.request(
        "/v1/players",
        [["team_ids[]", teamId], ["per_page", 100]],
        budget
      );
      for (const p of Array.isArray(body.data) ? body.data : []) {
        if (!isRecord(p)) continue;
        const name = [asString(p.first_name), asString(p.last_name)].filter(Boolean).join(" ");
        if (!name) continue;
        // Sem draft/jersey o registro costuma ser histórico; o free não tem "players/active".
        const number = asNumber(p.jersey_number);
        players.push({
          name,
          normalizedName: normalizeEntityName(name),
          team: teamName,
          normalizedTeam: normalizeEntityName(teamName),
          position: asString(p.position),
          number,
          status: "UNKNOWN",
          averages: emptyAverages(),
        });
      }
    }

    players.sort(
      (a, b) =>
        (POSITION_ORDER[a.position ?? ""] ?? 9) - (POSITION_ORDER[b.position ?? ""] ?? 9) ||
        a.name.localeCompare(b.name)
    );
    return { players };
  }

  /**
   * Últimos jogos dos dois times + confronto direto na temporada, só com `/v1/games` (free).
   * Custo: 1 req (janela de 60 dias com os dois times) + 1 req (temporada do mandante, para o H2H).
   */
  async getMatchHistory(match: NormalizedMatch, budget: ProviderBudget): Promise<MatchHistoryRaw> {
    const homeId = asNumber(match.meta?.homeTeamId);
    const awayId = asNumber(match.meta?.awayTeamId);
    if (homeId === null || awayId === null) {
      return { home: null, away: null, h2h: null, notes: ["Ids dos times ausentes no cache: histórico indisponível."] };
    }
    const notes: string[] = [];
    const before = match.startsAt.getTime();
    const date = match.eventDate;
    const games = new Map<number, BdlGame>();

    if (budget.remaining >= 1) {
      const body = await this.request(
        "/v1/games",
        [
          ["team_ids[]", homeId],
          ["team_ids[]", awayId],
          ["start_date", shiftDate(date, -HISTORY_WINDOW_DAYS)],
          ["end_date", shiftDate(date, 0)],
          ["per_page", 100],
        ],
        budget
      );
      for (const g of parseGames(body)) games.set(g.id, g);
    }

    let h2hSearched = false;
    if (budget.remaining >= 1) {
      try {
        const [y, m] = date.split("-").map(Number);
        const season = m >= 10 ? y : y - 1;
        const body = await this.request(
          "/v1/games",
          [["team_ids[]", homeId], ["seasons[]", season], ["per_page", 100]],
          budget
        );
        for (const g of parseGames(body)) games.set(g.id, g);
        h2hSearched = true;
      } catch (err) {
        if (!(err instanceof ProviderLimitError || err instanceof ProviderError)) throw err;
      }
    }
    if (!h2hSearched) notes.push("Confronto direto limitado aos últimos 60 dias (limite de 5 req/min).");

    const finished = [...games.values()]
      .filter((g) => g.final && g.at < before)
      .sort((a, b) => b.at - a.at);
    const forTeam = (teamId: number) =>
      finished
        .filter((g) => g.home.id === teamId || g.away.id === teamId)
        .slice(0, HISTORY_GAMES)
        .map((g) => toBdlTeamGame(g, teamId));

    const home = games.size > 0 ? forTeam(homeId) : null;
    const away = games.size > 0 ? forTeam(awayId) : null;
    const h2h = finished
      .filter(
        (g) =>
          (g.home.id === homeId && g.away.id === awayId) || (g.home.id === awayId && g.away.id === homeId)
      )
      .slice(0, 5)
      .map((g) => toBdlTeamGame(g, homeId));
    return { home, away, h2h: games.size > 0 ? h2h : null, notes };
  }
}

const HISTORY_WINDOW_DAYS = 60;
const HISTORY_GAMES = 10;

interface BdlGame {
  id: number;
  at: number;
  final: boolean;
  postseason: boolean;
  home: BdlTeam;
  away: BdlTeam;
  homeScore: number;
  awayScore: number;
}

function parseGames(body: Record<string, unknown>): BdlGame[] {
  const out: BdlGame[] = [];
  for (const g of Array.isArray(body.data) ? body.data : []) {
    if (!isRecord(g)) continue;
    const id = asNumber(g.id);
    const home = teamOf(g.home_team);
    const away = teamOf(g.visitor_team);
    const hs = asNumber(g.home_team_score);
    const vs = asNumber(g.visitor_team_score);
    if (id === null || !home || !away || hs === null || vs === null) continue;
    const at = Date.parse(String(g.datetime ?? g.date ?? ""));
    out.push({
      id,
      at: Number.isNaN(at) ? 0 : at,
      final: /final/i.test(String(g.status ?? "")) && hs + vs > 0,
      postseason: g.postseason === true,
      home,
      away,
      homeScore: hs,
      awayScore: vs,
    });
  }
  return out;
}

function toBdlTeamGame(g: BdlGame, teamId: number): TeamGame {
  const isHome = g.home.id === teamId;
  const scored = isHome ? g.homeScore : g.awayScore;
  const conceded = isHome ? g.awayScore : g.homeScore;
  return {
    date: new Date(g.at).toISOString(),
    opponent: isHome ? g.away.name : g.home.name,
    isHome,
    scored,
    conceded,
    result: resultOf(scored, conceded),
    competition: g.postseason ? "NBA Playoffs" : "NBA",
  };
}
