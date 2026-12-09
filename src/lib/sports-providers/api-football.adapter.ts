import { normalizeEntityName } from "@/lib/normalize";
import { asNumber, asString, fetchJson, isRecord } from "./http";
import {
  ProviderError,
  ProviderLimitError,
  emptyAverages,
  emptyTeamStats,
  round1,
  type MatchDetailsEnrichment,
  type MatchStatus,
  type NormalizedMatch,
  type NormalizedPlayerStat,
  type NormalizedTeamStats,
  type ProviderBudget,
  type SportsDataProvider,
} from "./types";

/**
 * API-Football (API-Sports v3) — SOMENTE plano gratuito: 100 req/dia, reset 00:00 UTC.
 * Endpoints usados (todos liberados no free):
 *  - GET /fixtures?date=YYYY-MM-DD&timezone=America/Sao_Paulo   (1 req = agenda do dia inteira)
 *  - GET /teams/statistics?league&season&team                   (1 req por time, sob orçamento)
 *  - GET /players/squads?team                                   (1 req por time, só no detalhe)
 *  - GET /injuries?fixture                                      (1 req, só no detalhe)
 * O plano gratuito pode não cobrir a temporada atual em estatísticas; nesse caso a API
 * devolve `errors.plan` e o confronto fica só com a agenda (sem quebrar).
 */
const BASE_URL = "https://v3.football.api-sports.io";
const TIMEZONE = "America/Sao_Paulo";

/** Ligas exibidas (ordem = prioridade de enriquecimento). Configurável via API_FOOTBALL_LEAGUES. */
const DEFAULT_LEAGUES = [
  71, // Brasileirão Série A
  13, // Libertadores
  73, // Copa do Brasil
  2, // Champions League
  39, // Premier League
  140, // La Liga
  135, // Serie A (Itália)
  78, // Bundesliga
  61, // Ligue 1
  11, // Sul-Americana
  72, // Brasileirão Série B
  3, // Europa League
  94, // Primeira Liga
  128, // Liga Profesional (Argentina)
  1, // Copa do Mundo
  15, // Mundial de Clubes
];

const MAX_MATCHES_PER_DAY = 80;

const LIVE_CODES = new Set(["1H", "HT", "2H", "ET", "BT", "P", "LIVE", "INT", "SUSP"]);
const FINISHED_CODES = new Set(["FT", "AET", "PEN", "AWD", "WO", "CANC", "ABD"]);

function mapStatus(short: string | null): MatchStatus {
  if (!short) return "SCHEDULED";
  if (LIVE_CODES.has(short)) return "LIVE";
  if (FINISHED_CODES.has(short)) return "FINISHED";
  return "SCHEDULED";
}

function leagueIds(): number[] {
  const raw = process.env.API_FOOTBALL_LEAGUES;
  if (!raw) return DEFAULT_LEAGUES;
  const ids = raw
    .split(",")
    .map((v) => Number(v.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  return ids.length > 0 ? ids : DEFAULT_LEAGUES;
}

function sumCardTotals(value: unknown): number | null {
  if (!isRecord(value)) return null;
  let total = 0;
  let seen = false;
  for (const bucket of Object.values(value)) {
    const n = isRecord(bucket) ? asNumber(bucket.total) : null;
    if (n !== null) {
      total += n;
      seen = true;
    }
  }
  return seen ? total : null;
}

export class ApiFootballAdapter implements SportsDataProvider {
  readonly id = "API_FOOTBALL" as const;
  readonly sport = "FOOTBALL" as const;
  readonly isMock = false;

  constructor(private readonly apiKey: string) {}

  private async request(
    path: string,
    params: Record<string, string | number>,
    budget: ProviderBudget
  ): Promise<unknown> {
    if (budget.remaining <= 0) {
      throw new ProviderLimitError("Cota diária gratuita da API-Football reservada/esgotada.");
    }
    const url = new URL(path, BASE_URL);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

    const { body, headers } = await fetchJson(url.toString(), { "x-apisports-key": this.apiKey });
    const remainingHeader = asNumber(headers.get("x-ratelimit-requests-remaining"));
    await budget.consume(remainingHeader ?? undefined);

    if (!isRecord(body)) throw new ProviderError("Resposta inesperada da API-Football.");
    const errors = body.errors;
    const errorMessages = Array.isArray(errors)
      ? errors.map(String)
      : isRecord(errors)
        ? Object.entries(errors).map(([k, v]) => `${k}: ${String(v)}`)
        : [];
    if (errorMessages.length > 0) {
      const text = errorMessages.join(" | ");
      if (/request|limit|rate/i.test(text)) throw new ProviderLimitError(`API-Football: ${text}`);
      throw new ProviderError(`API-Football: ${text}`);
    }
    return body.response;
  }

  async getMatchesByDate(date: string, budget: ProviderBudget): Promise<NormalizedMatch[]> {
    const response = await this.request("/fixtures", { date, timezone: TIMEZONE }, budget);
    if (!Array.isArray(response)) return [];

    const priority = leagueIds();
    const priorityIndex = new Map(priority.map((id, i) => [id, i]));

    const matches: { match: NormalizedMatch; priority: number }[] = [];
    for (const item of response) {
      if (!isRecord(item) || !isRecord(item.fixture) || !isRecord(item.league) || !isRecord(item.teams)) {
        continue;
      }
      const leagueId = asNumber(item.league.id);
      if (leagueId === null || !priorityIndex.has(leagueId)) continue;

      const home = isRecord(item.teams.home) ? item.teams.home : null;
      const away = isRecord(item.teams.away) ? item.teams.away : null;
      const homeName = asString(home?.name);
      const awayName = asString(away?.name);
      const fixtureId = asNumber(item.fixture.id);
      const startsAt = new Date(String(item.fixture.date ?? ""));
      if (!homeName || !awayName || fixtureId === null || Number.isNaN(startsAt.getTime())) continue;

      const statusShort = isRecord(item.fixture.status) ? asString(item.fixture.status.short) : null;
      const goals = isRecord(item.goals) ? item.goals : {};
      const leagueName = asString(item.league.name) ?? "Futebol";
      const country = asString(item.league.country);

      matches.push({
        priority: priorityIndex.get(leagueId) ?? 999,
        match: {
          sport: "FOOTBALL",
          provider: "API_FOOTBALL",
          externalEventId: String(fixtureId),
          eventDate: date,
          leagueName: country && country !== "World" ? `${leagueName} (${country})` : leagueName,
          homeTeam: homeName,
          awayTeam: awayName,
          startsAt,
          status: mapStatus(statusShort),
          homeScore: asNumber(goals.home),
          awayScore: asNumber(goals.away),
          stats: null,
          players: null,
          meta: {
            leagueId,
            season: asNumber(item.league.season),
            homeTeamId: asNumber(home?.id),
            awayTeamId: asNumber(away?.id),
          },
        },
      });
    }

    return matches
      .sort((a, b) => a.priority - b.priority || a.match.startsAt.getTime() - b.match.startsAt.getTime())
      .slice(0, MAX_MATCHES_PER_DAY)
      .map((row) => row.match);
  }

  private async teamStats(
    match: NormalizedMatch,
    side: "home" | "away",
    budget: ProviderBudget
  ): Promise<NormalizedTeamStats | null> {
    const teamId = match.meta?.[`${side}TeamId`];
    const leagueId = match.meta?.leagueId;
    const season = match.meta?.season;
    if (!teamId || !leagueId || !season) return null;

    const response = await this.request(
      "/teams/statistics",
      { league: leagueId, season, team: teamId },
      budget
    );
    if (!isRecord(response)) return null;

    const name = side === "home" ? match.homeTeam : match.awayTeam;
    const stats = emptyTeamStats(name, normalizeEntityName(name));
    const fixtures = isRecord(response.fixtures) ? response.fixtures : {};
    const played = isRecord(fixtures.played) ? asNumber(fixtures.played.total) : null;
    const goals = isRecord(response.goals) ? response.goals : {};
    const avg = (dir: "for" | "against") => {
      const block = isRecord(goals[dir]) ? (goals[dir] as Record<string, unknown>) : {};
      const average = isRecord(block.average) ? block.average : {};
      return asNumber(average.total);
    };
    const cards = isRecord(response.cards) ? response.cards : {};
    const yellow = sumCardTotals(cards.yellow);
    const red = sumCardTotals(cards.red);

    stats.sampleSize = played;
    const form = asString(response.form);
    stats.form = form ? form.slice(-5) : null;
    stats.goalsForAvg = avg("for");
    stats.goalsAgainstAvg = avg("against");
    if (played && played > 0 && (yellow !== null || red !== null)) {
      stats.cardsAvg = round1(((yellow ?? 0) + (red ?? 0)) / played);
    }
    // Escanteios e chutes não vêm em /teams/statistics; somariam 1 req por jogo
    // (/fixtures/statistics), inviável na cota gratuita. Ficam null.
    return stats;
  }

  async getMatchDetails(
    match: NormalizedMatch,
    budget: ProviderBudget,
    options: { statsOnly?: boolean } = {}
  ): Promise<MatchDetailsEnrichment> {
    const result: MatchDetailsEnrichment = {};

    const needsStats = !match.stats || (!match.stats.home && !match.stats.away);
    if (needsStats && budget.remaining >= 2) {
      let note: string | null = "Escanteios e chutes indisponíveis no plano gratuito da API-Football.";
      let home: NormalizedTeamStats | null = null;
      let away: NormalizedTeamStats | null = null;
      try {
        home = await this.teamStats(match, "home", budget);
        away = await this.teamStats(match, "away", budget);
      } catch (err) {
        if (err instanceof ProviderLimitError) throw err;
        note = "Estatísticas da temporada fora do plano gratuito para esta liga.";
      }
      result.stats = { home, away, note, fetchedAt: new Date().toISOString() };
    }

    if (options.statsOnly) return result;

    // Elenco (sem médias individuais: /players paginado custaria várias req por time).
    const players: NormalizedPlayerStat[] = [];
    const injured = new Map<string, "INJURED" | "DOUBTFUL">();
    if (budget.remaining >= 1) {
      try {
        const injuries = await this.request("/injuries", { fixture: match.externalEventId }, budget);
        if (Array.isArray(injuries)) {
          for (const row of injuries) {
            if (!isRecord(row) || !isRecord(row.player)) continue;
            const name = asString(row.player.name);
            const type = asString(row.player.type) ?? "";
            if (name) injured.set(normalizeEntityName(name), /question|doubt/i.test(type) ? "DOUBTFUL" : "INJURED");
          }
        }
      } catch (err) {
        if (err instanceof ProviderLimitError) throw err;
      }
    }

    for (const side of ["home", "away"] as const) {
      const teamId = match.meta?.[`${side}TeamId`];
      if (!teamId || budget.remaining < 1) continue;
      const teamName = side === "home" ? match.homeTeam : match.awayTeam;
      try {
        const squads = await this.request("/players/squads", { team: teamId }, budget);
        const squad = Array.isArray(squads) && isRecord(squads[0]) ? squads[0].players : null;
        if (!Array.isArray(squad)) continue;
        for (const p of squad) {
          if (!isRecord(p)) continue;
          const name = asString(p.name);
          if (!name) continue;
          const normalizedName = normalizeEntityName(name);
          players.push({
            name,
            normalizedName,
            team: teamName,
            normalizedTeam: normalizeEntityName(teamName),
            position: asString(p.position),
            number: asNumber(p.number),
            status: injured.get(normalizedName) ?? "AVAILABLE",
            averages: emptyAverages(),
          });
        }
      } catch (err) {
        if (err instanceof ProviderLimitError) throw err;
      }
    }

    // Atacantes e meias primeiro (mais usados em mercados de jogador).
    const order: Record<string, number> = { Attacker: 0, Midfielder: 1, Defender: 2, Goalkeeper: 3 };
    players.sort((a, b) => (order[a.position ?? ""] ?? 9) - (order[b.position ?? ""] ?? 9));
    result.players = players;
    return result;
  }
}
