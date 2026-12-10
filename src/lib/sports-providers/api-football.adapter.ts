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

  /**
   * Últimos jogos de cada time e confronto direto. Custo: 1 req por time + 1 de H2H.
   * Se o plano gratuito recusar o parâmetro `last`, cai para a temporada do jogo
   * (`/fixtures?team&season`), que também serve para achar o H2H sem gastar mais cota.
   */
  async getMatchHistory(match: NormalizedMatch, budget: ProviderBudget): Promise<MatchHistoryRaw> {
    const homeId = asNumber(match.meta?.homeTeamId);
    const awayId = asNumber(match.meta?.awayTeamId);
    const season = asNumber(match.meta?.season);
    const notes: string[] = [];
    if (homeId === null || awayId === null) {
      return { home: null, away: null, h2h: null, notes: ["Ids dos times ausentes no cache: histórico indisponível."] };
    }
    const before = match.startsAt.getTime();
    let lastAllowed = true;
    const seasonGames = new Map<number, FixtureRow[]>();

    const teamGames = async (teamId: number): Promise<TeamGame[] | null> => {
      if (budget.remaining < 1) return null;
      let rows: FixtureRow[] | null = null;
      if (lastAllowed) {
        try {
          rows = parseFixtures(await this.request("/fixtures", { team: teamId, last: HISTORY_GAMES }, budget));
        } catch (err) {
          if (err instanceof ProviderLimitError) throw err;
          lastAllowed = false;
        }
      }
      if (rows === null && season !== null && budget.remaining >= 1) {
        try {
          rows = parseFixtures(await this.request("/fixtures", { team: teamId, season }, budget));
          seasonGames.set(teamId, rows);
        } catch (err) {
          if (err instanceof ProviderLimitError) throw err;
          notes.push("Temporada fora do plano gratuito da API-Football: últimos jogos indisponíveis.");
          return null;
        }
      }
      if (!rows) return null;
      return rows
        .filter((r) => r.finished && r.startsAt < before)
        .sort((a, b) => b.startsAt - a.startsAt)
        .slice(0, HISTORY_GAMES)
        .map((r) => toTeamGame(r, teamId));
    };

    const home = await teamGames(homeId);
    const away = await teamGames(awayId);

    let h2h: TeamGame[] | null = null;
    const fromSeason = [...(seasonGames.get(homeId) ?? [])].filter(
      (r) => r.finished && r.startsAt < before && (r.homeId === awayId || r.awayId === awayId)
    );
    if (budget.remaining >= 1) {
      try {
        const params: Record<string, string | number> = { h2h: `${homeId}-${awayId}` };
        if (lastAllowed) params.last = H2H_GAMES;
        const rows = parseFixtures(await this.request("/fixtures/headtohead", params, budget));
        h2h = rows
          .filter((r) => r.finished && r.startsAt < before)
          .sort((a, b) => b.startsAt - a.startsAt)
          .slice(0, H2H_GAMES)
          .map((r) => toTeamGame(r, homeId));
      } catch (err) {
        if (err instanceof ProviderLimitError) throw err;
        notes.push("Confronto direto fora do plano gratuito: usando só os jogos da temporada.");
      }
    }
    if (!h2h && fromSeason.length > 0) {
      h2h = fromSeason.sort((a, b) => b.startsAt - a.startsAt).slice(0, H2H_GAMES).map((r) => toTeamGame(r, homeId));
    }
    if (!home || !away) notes.push("Cota gratuita insuficiente agora para o histórico completo dos dois times.");
    return { home, away, h2h, notes };
  }
}

const HISTORY_GAMES = 10;
const H2H_GAMES = 5;
const DONE_CODES = new Set(["FT", "AET", "PEN"]);

interface FixtureRow {
  startsAt: number;
  finished: boolean;
  competition: string | null;
  homeId: number;
  awayId: number;
  homeName: string;
  awayName: string;
  homeGoals: number;
  awayGoals: number;
}

function parseFixtures(response: unknown): FixtureRow[] {
  if (!Array.isArray(response)) return [];
  const rows: FixtureRow[] = [];
  for (const item of response) {
    if (!isRecord(item) || !isRecord(item.fixture) || !isRecord(item.teams)) continue;
    const home = isRecord(item.teams.home) ? item.teams.home : null;
    const away = isRecord(item.teams.away) ? item.teams.away : null;
    const homeId = asNumber(home?.id);
    const awayId = asNumber(away?.id);
    const homeName = asString(home?.name);
    const awayName = asString(away?.name);
    const goals = isRecord(item.goals) ? item.goals : {};
    const hg = asNumber(goals.home);
    const ag = asNumber(goals.away);
    const startsAt = Date.parse(String(item.fixture.date ?? ""));
    if (homeId === null || awayId === null || !homeName || !awayName || Number.isNaN(startsAt)) continue;
    const short = isRecord(item.fixture.status) ? asString(item.fixture.status.short) : null;
    rows.push({
      startsAt,
      finished: Boolean(short && DONE_CODES.has(short)) && hg !== null && ag !== null,
      competition: isRecord(item.league) ? asString(item.league.name) : null,
      homeId,
      awayId,
      homeName,
      awayName,
      homeGoals: hg ?? 0,
      awayGoals: ag ?? 0,
    });
  }
  return rows;
}

function toTeamGame(r: FixtureRow, teamId: number): TeamGame {
  const isHome = r.homeId === teamId;
  const scored = isHome ? r.homeGoals : r.awayGoals;
  const conceded = isHome ? r.awayGoals : r.homeGoals;
  return {
    date: new Date(r.startsAt).toISOString(),
    opponent: isHome ? r.awayName : r.homeName,
    isHome,
    scored,
    conceded,
    result: resultOf(scored, conceded),
    competition: r.competition,
  };
}
