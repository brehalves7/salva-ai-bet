/**
 * Tipos unificados dos provedores esportivos (Etapa 2).
 * Todos os adaptadores (API-Football, BALLDONTLIE, demonstração) devolvem estes formatos,
 * e o cache no PostgreSQL (`SportsEventCache`) guarda exatamente isto em JSON.
 */

export type Sport = "FOOTBALL" | "NBA";
export type ProviderId = "API_FOOTBALL" | "BALLDONTLIE" | "MOCK";
export type MatchStatus = "SCHEDULED" | "LIVE" | "FINISHED";

/** Médias de um time. Campos `null` = indisponível no plano gratuito do provedor. */
export interface NormalizedTeamStats {
  team: string;
  normalizedTeam: string;
  /** Quantos jogos entraram na média. */
  sampleSize: number | null;
  /** Últimos resultados, mais recente por último (ex.: "WWDLW"). */
  form: string | null;
  // Futebol
  goalsForAvg: number | null;
  goalsAgainstAvg: number | null;
  cornersForAvg: number | null;
  cornersAgainstAvg: number | null;
  cardsAvg: number | null;
  shotsAvg: number | null;
  // NBA
  pointsForAvg: number | null;
  pointsAgainstAvg: number | null;
  reboundsAvg: number | null;
  assistsAvg: number | null;
  threesAvg: number | null;
}

export type PlayerAvailability = "AVAILABLE" | "DOUBTFUL" | "INJURED" | "UNKNOWN";

export interface NormalizedPlayerStat {
  name: string;
  normalizedName: string;
  team: string;
  normalizedTeam: string;
  position: string | null;
  number: number | null;
  status: PlayerAvailability;
  /** Médias recentes quando o plano gratuito as fornece (senão tudo null). */
  averages: {
    goals: number | null;
    shots: number | null;
    points: number | null;
    rebounds: number | null;
    assists: number | null;
    threes: number | null;
    minutes: number | null;
  };
}

export interface MatchStatsBundle {
  home: NormalizedTeamStats | null;
  away: NormalizedTeamStats | null;
  /** Observação exibida na UI (ex.: "Escanteios indisponíveis no plano gratuito"). */
  note?: string | null;
  fetchedAt: string;
}

export interface NormalizedMatch {
  sport: Sport;
  provider: ProviderId;
  externalEventId: string;
  /** Dia do jogo no fuso de Brasília (YYYY-MM-DD). */
  eventDate: string;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  startsAt: Date;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  stats: MatchStatsBundle | null;
  players: NormalizedPlayerStat[] | null;
  /** Metadados do provedor necessários para enriquecer depois (ids de time, liga, temporada). */
  meta?: Record<string, string | number | null>;
}

export interface MatchDetailsEnrichment {
  stats?: MatchStatsBundle | null;
  players?: NormalizedPlayerStat[] | null;
}

/** Contexto que o orquestrador entrega ao adaptador: cota disponível nesta chamada. */
export interface ProviderBudget {
  /** Quantas requisições o adaptador ainda pode fazer agora. */
  remaining: number;
  /**
   * Registra uma requisição feita (o orquestrador persiste o contador).
   * `providerRemaining` = quanto o provedor diz que ainda resta (header), quando informado.
   */
  consume: (providerRemaining?: number) => Promise<void>;
}

export interface SportsDataProvider {
  readonly id: ProviderId;
  readonly sport: Sport;
  readonly isMock: boolean;
  /** Agenda do dia (YYYY-MM-DD, fuso de Brasília). */
  getMatchesByDate(date: string, budget: ProviderBudget): Promise<NormalizedMatch[]>;
  /** Estatísticas e jogadores de um confronto já listado (chamado sob demanda). */
  getMatchDetails(
    match: NormalizedMatch,
    budget: ProviderBudget,
    options?: { statsOnly?: boolean }
  ): Promise<MatchDetailsEnrichment>;
  /** Últimos jogos de cada time + confronto direto (sob o orçamento recebido). */
  getMatchHistory(match: NormalizedMatch, budget: ProviderBudget): Promise<MatchHistoryRaw>;
}

/** Erro de cota/limite: o orquestrador cai para o modo demonstração sem quebrar a tela. */
export class ProviderLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderLimitError";
  }
}

export class ProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderError";
  }
}

export function emptyTeamStats(team: string, normalizedTeam: string): NormalizedTeamStats {
  return {
    team,
    normalizedTeam,
    sampleSize: null,
    form: null,
    goalsForAvg: null,
    goalsAgainstAvg: null,
    cornersForAvg: null,
    cornersAgainstAvg: null,
    cardsAvg: null,
    shotsAvg: null,
    pointsForAvg: null,
    pointsAgainstAvg: null,
    reboundsAvg: null,
    assistsAvg: null,
    threesAvg: null,
  };
}

export const emptyAverages = (): NormalizedPlayerStat["averages"] => ({
  goals: null,
  shots: null,
  points: null,
  rebounds: null,
  assists: null,
  threes: null,
  minutes: null,
});

/** Data de hoje no fuso de Brasília (YYYY-MM-DD). */
export function todayInBrazil(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function dateInBrazil(date: Date): string {
  return todayInBrazil(date);
}

export const round1 = (value: number) => Math.round(value * 10) / 10;

// ─── Histórico de confronto (Análise Profunda) ───────────────────────────────

export type GameResult = "W" | "D" | "L";

/** Um jogo finalizado, na perspectiva de um time. */
export interface TeamGame {
  /** ISO do início do jogo. */
  date: string;
  opponent: string;
  /** true = o time jogou em casa. */
  isHome: boolean;
  scored: number;
  conceded: number;
  result: GameResult;
  competition: string | null;
}

/** Histórico bruto devolvido pelo provedor (o cálculo fica em `analytics/matchup.ts`). */
export interface MatchHistoryRaw {
  /** Últimos jogos do mandante (mais recente primeiro). null = indisponível. */
  home: TeamGame[] | null;
  away: TeamGame[] | null;
  /** Confrontos diretos na perspectiva do mandante atual (mais recente primeiro). */
  h2h: TeamGame[] | null;
  /** Avisos de cobertura (plano gratuito, cota, temporada fora do plano). */
  notes: string[];
}

export const resultOf = (scored: number, conceded: number): GameResult =>
  scored > conceded ? "W" : scored < conceded ? "L" : "D";
