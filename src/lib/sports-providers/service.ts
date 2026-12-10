import { Prisma, type SportsEventCache } from "@prisma/client";
import prisma from "@/lib/prisma";
import { normalizeEntityName } from "@/lib/normalize";
import { ApiFootballAdapter } from "./api-football.adapter";
import { BallDontLieAdapter } from "./balldontlie.adapter";
import { FallbackAdapter } from "./fallback.adapter";
import {
  ProviderError,
  ProviderLimitError,
  todayInBrazil,
  type MatchHistoryRaw,
  type MatchStatsBundle,
  type MatchStatus,
  type NormalizedMatch,
  type NormalizedPlayerStat,
  type ProviderBudget,
  type ProviderId,
  type Sport,
  type SportsDataProvider,
} from "./types";

/**
 * Orquestrador da Etapa 2: agenda + estatísticas com cache no PostgreSQL.
 *
 * Proteções da cota gratuita:
 *  - Agenda de cada esporte/dia sincronizada no máximo 1x por TTL (8–12h, padrão 10h),
 *    marcada em `SportsSyncState` mesmo quando o dia não tem jogos.
 *  - API-Football: contador diário persistido (`SportsApiUsage`) com reserva; cada
 *    sincronização e cada detalhe têm teto próprio de requisições.
 *  - BALLDONTLIE: janela deslizante de 5 req/min em memória (+ 429 tratado).
 *  - `forceRefresh` só vale se a última sincronização tiver mais de 30 min.
 *  - Sem chave, sem cota ou com erro do provedor: mantém o cache antigo; sem cache,
 *    cai no modo demonstração (`MOCK`). A tela nunca quebra.
 */

const HOUR = 3_600_000;
const FORCE_REFRESH_MIN_MS = 30 * 60_000;
const MOCK_TTL_MS = HOUR;
const RETRY_AFTER_ERROR_MS = HOUR;
const PAST_FINISHED_TTL_MS = 7 * 24 * HOUR;
const RETENTION_DAYS = 30;

const envInt = (name: string, fallback: number, min: number, max: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
};

const cacheTtlMs = () => envInt("SPORTS_CACHE_TTL_HOURS", 10, 8, 12) * HOUR;
const footballDailyLimit = () => envInt("API_FOOTBALL_DAILY_LIMIT", 100, 1, 100);
const footballReserve = () => envInt("API_FOOTBALL_DAILY_RESERVE", 5, 0, 50);
const footballPerSync = () => envInt("API_FOOTBALL_MAX_REQUESTS_PER_SYNC", 7, 1, 20);
const footballPerDetail = () => envInt("API_FOOTBALL_MAX_REQUESTS_PER_DETAIL", 5, 1, 10);
const bdlPerMinute = () => envInt("BALLDONTLIE_REQUESTS_PER_MINUTE", 5, 1, 5);

// ─── Tipos públicos ───────────────────────────────────────────────────────────

export interface MatchSummary {
  id: string;
  sport: Sport;
  provider: ProviderId;
  isMock: boolean;
  eventDate: string;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  matchName: string;
  startsAt: string;
  status: MatchStatus;
  homeScore: number | null;
  awayScore: number | null;
  stats: MatchStatsBundle | null;
  /** null = elenco ainda não buscado (vem no detalhe). */
  playerCount: number | null;
  /** Até 3 destaques por time, quando o elenco já está em cache. */
  highlights: NormalizedPlayerStat[];
  cachedAt: string;
  expiresAt: string;
}

export interface MatchDetail extends MatchSummary {
  players: NormalizedPlayerStat[];
  /** Aviso quando o elenco não pôde ser buscado agora (cota). */
  notice: string | null;
}

export interface SportSourceInfo {
  sport: Sport;
  provider: ProviderId;
  isMock: boolean;
  keyConfigured: boolean;
  syncedAt: string | null;
  expiresAt: string | null;
  notice: string | null;
  quota: { used: number; limit: number; window: "dia" | "minuto" } | null;
}

export interface ListMatchesResult {
  date: string;
  matches: MatchSummary[];
  sources: SportSourceInfo[];
}

/** Formato guardado em `rawStatsJson`: estatísticas + ids do provedor para enriquecer depois. */
interface StoredStats {
  stats: MatchStatsBundle | null;
  providerMeta: Record<string, string | number | null> | null;
  /** Histórico do confronto (Análise Profunda), buscado sob demanda e reaproveitado até expirar. */
  history?: StoredHistory | null;
}

interface StoredHistory {
  raw: MatchHistoryRaw;
  fetchedAt: string;
  expiresAt: string;
}

// ─── Provedores e cota ────────────────────────────────────────────────────────

function apiKeyFor(sport: Sport): string | null {
  const raw = sport === "FOOTBALL" ? process.env.API_FOOTBALL_KEY : process.env.BALLDONTLIE_API_KEY;
  return raw && raw.trim() ? raw.trim() : null;
}

function realProvider(sport: Sport): SportsDataProvider | null {
  const key = apiKeyFor(sport);
  if (!key) return null;
  return sport === "FOOTBALL" ? new ApiFootballAdapter(key) : new BallDontLieAdapter(key);
}

const realProviderId = (sport: Sport): ProviderId => (sport === "FOOTBALL" ? "API_FOOTBALL" : "BALLDONTLIE");

const utcDay = () => new Date().toISOString().slice(0, 10);

/** Janela deslizante de 1 minuto da BALLDONTLIE (por processo). */
const bdlCalls: number[] = [];
function bdlRecentCalls() {
  const cutoff = Date.now() - 60_000;
  while (bdlCalls.length && bdlCalls[0] < cutoff) bdlCalls.shift();
  return bdlCalls.length;
}

async function footballUsedToday(): Promise<number> {
  const row = await prisma.sportsApiUsage.findUnique({
    where: { provider_day: { provider: "API_FOOTBALL", day: utcDay() } },
  });
  return row?.count ?? 0;
}

async function incrementUsage(provider: ProviderId, providerRemaining?: number) {
  const day = utcDay();
  const row = await prisma.sportsApiUsage.upsert({
    where: { provider_day: { provider, day } },
    create: { provider, day, count: 1 },
    update: { count: { increment: 1 } },
  });
  // A chave pode ter sido usada fora do app: confia no header do provedor se ele disser que restou menos.
  if (provider === "API_FOOTBALL" && providerRemaining !== undefined) {
    const providerUsed = footballDailyLimit() - providerRemaining;
    if (providerUsed > row.count) {
      await prisma.sportsApiUsage.update({
        where: { provider_day: { provider, day } },
        data: { count: providerUsed },
      });
    }
  }
}

/** Orçamento vivo para uma operação (sincronização ou detalhe). */
async function createBudget(sport: Sport, cap: number): Promise<ProviderBudget> {
  if (sport === "FOOTBALL") {
    const available = footballDailyLimit() - footballReserve() - (await footballUsedToday());
    let left = Math.max(0, Math.min(cap, available));
    return {
      get remaining() {
        return left;
      },
      consume: async (providerRemaining?: number) => {
        left = Math.max(0, left - 1);
        await incrementUsage("API_FOOTBALL", providerRemaining);
        if (providerRemaining !== undefined && providerRemaining <= footballReserve()) left = 0;
      },
    };
  }
  let used = 0;
  return {
    get remaining() {
      return Math.max(0, Math.min(cap - used, bdlPerMinute() - bdlRecentCalls()));
    },
    consume: async () => {
      used += 1;
      bdlCalls.push(Date.now());
      await incrementUsage("BALLDONTLIE");
    },
  };
}

async function quotaInfo(sport: Sport): Promise<SportSourceInfo["quota"]> {
  if (!apiKeyFor(sport)) return null;
  if (sport === "FOOTBALL") {
    return { used: await footballUsedToday(), limit: footballDailyLimit(), window: "dia" };
  }
  return { used: bdlRecentCalls(), limit: bdlPerMinute(), window: "minuto" };
}

export interface SportsApiUsageToday {
  provider: "API_FOOTBALL" | "BALLDONTLIE";
  sport: Sport;
  keyConfigured: boolean;
  /** Chamadas reais feitas hoje (dia UTC), do contador `SportsApiUsage`. */
  usedToday: number;
  /** Teto gratuito: 100/dia (API-Football) ou 5/minuto (BALLDONTLIE). */
  limit: number;
  window: "dia" | "minuto";
  /** Uso na janela do limite: igual a `usedToday` no futebol; últimos 60s na NBA (por processo). */
  usedInWindow: number;
  /** Reserva nunca usada pelo app (só API-Football). */
  reserve: number;
}

/** Consumo atual da cota gratuita de cada provedor (painel Super Admin). */
export async function getSportsApiUsageToday(): Promise<SportsApiUsageToday[]> {
  const day = utcDay();
  const rows = await prisma.sportsApiUsage.findMany({
    where: { day, provider: { in: ["API_FOOTBALL", "BALLDONTLIE"] } },
  });
  const countOf = (provider: ProviderId) => rows.find((r) => r.provider === provider)?.count ?? 0;
  const football = countOf("API_FOOTBALL");

  return [
    {
      provider: "API_FOOTBALL",
      sport: "FOOTBALL",
      keyConfigured: apiKeyFor("FOOTBALL") !== null,
      usedToday: football,
      limit: footballDailyLimit(),
      window: "dia",
      usedInWindow: football,
      reserve: footballReserve(),
    },
    {
      provider: "BALLDONTLIE",
      sport: "NBA",
      keyConfigured: apiKeyFor("NBA") !== null,
      usedToday: countOf("BALLDONTLIE"),
      limit: bdlPerMinute(),
      window: "minuto",
      usedInWindow: bdlRecentCalls(),
      reserve: 0,
    },
  ];
}

// ─── Conversões ───────────────────────────────────────────────────────────────

function readStoredStats(value: Prisma.JsonValue | null): StoredStats {
  if (value && typeof value === "object" && !Array.isArray(value) && "providerMeta" in value) {
    return value as unknown as StoredStats;
  }
  return { stats: null, providerMeta: null };
}

function readPlayers(value: Prisma.JsonValue | null): NormalizedPlayerStat[] | null {
  return Array.isArray(value) ? (value as unknown as NormalizedPlayerStat[]) : null;
}

function rowToMatch(row: SportsEventCache): NormalizedMatch {
  const stored = readStoredStats(row.rawStatsJson);
  return {
    sport: row.sport,
    provider: row.provider,
    externalEventId: row.externalEventId,
    eventDate: row.eventDate,
    leagueName: row.leagueName,
    homeTeam: row.homeTeam,
    awayTeam: row.awayTeam,
    startsAt: row.startsAt,
    status: row.status,
    homeScore: row.homeScore,
    awayScore: row.awayScore,
    stats: stored.stats,
    players: readPlayers(row.playersJson),
    meta: stored.providerMeta ?? undefined,
  };
}

function highlightsOf(players: NormalizedPlayerStat[] | null): NormalizedPlayerStat[] {
  if (!players) return [];
  const score = (p: NormalizedPlayerStat) =>
    (p.averages.points ?? 0) + (p.averages.goals ?? 0) * 40 + (p.averages.shots ?? 0) * 5;
  const byTeam = new Map<string, NormalizedPlayerStat[]>();
  for (const p of players) {
    if (p.status === "INJURED") continue;
    byTeam.set(p.normalizedTeam, [...(byTeam.get(p.normalizedTeam) ?? []), p]);
  }
  return [...byTeam.values()].flatMap((list) =>
    list.some((p) => score(p) > 0) ? [...list].sort((a, b) => score(b) - score(a)).slice(0, 3) : []
  );
}

function toSummary(row: SportsEventCache): MatchSummary {
  const stored = readStoredStats(row.rawStatsJson);
  const players = readPlayers(row.playersJson);
  return {
    id: row.id,
    sport: row.sport,
    provider: row.provider,
    isMock: row.provider === "MOCK",
    eventDate: row.eventDate,
    leagueName: row.leagueName,
    homeTeam: row.homeTeam,
    awayTeam: row.awayTeam,
    matchName: `${row.homeTeam} x ${row.awayTeam}`,
    startsAt: row.startsAt.toISOString(),
    status: row.status,
    homeScore: row.homeScore,
    awayScore: row.awayScore,
    stats: stored.stats,
    playerCount: players ? players.length : null,
    highlights: highlightsOf(players),
    cachedAt: row.updatedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

function toRowData(match: NormalizedMatch, expiresAt: Date, history: StoredHistory | null = null) {
  const stored: StoredStats = { stats: match.stats, providerMeta: match.meta ?? null, history };
  return {
    sport: match.sport,
    provider: match.provider,
    externalEventId: match.externalEventId,
    eventDate: match.eventDate,
    leagueName: match.leagueName,
    homeTeam: match.homeTeam,
    awayTeam: match.awayTeam,
    normalizedHomeTeam: normalizeEntityName(match.homeTeam),
    normalizedAwayTeam: normalizeEntityName(match.awayTeam),
    startsAt: match.startsAt,
    status: match.status,
    homeScore: match.homeScore,
    awayScore: match.awayScore,
    rawStatsJson: stored as unknown as Prisma.InputJsonValue,
    playersJson: match.players
      ? (match.players as unknown as Prisma.InputJsonValue)
      : Prisma.DbNull,
    expiresAt,
  };
}

// ─── Sincronização da agenda ──────────────────────────────────────────────────

const inFlight = new Map<string, Promise<void>>();

function withLock(key: string, task: () => Promise<void>): Promise<void> {
  const running = inFlight.get(key);
  if (running) return running;
  const promise = task().finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

const hasStats = (s: MatchStatsBundle | null) => Boolean(s && (s.home || s.away));

async function writeMatches(sport: Sport, date: string, provider: ProviderId, matches: NormalizedMatch[], expiresAt: Date) {
  const existing = await prisma.sportsEventCache.findMany({ where: { sport, eventDate: date, provider } });
  const byExternal = new Map(existing.map((r) => [r.externalEventId, r]));

  const ops: Prisma.PrismaPromise<unknown>[] = [];
  for (const match of matches) {
    const old = byExternal.get(match.externalEventId);
    // Histórico do confronto já pago com cota sobrevive à nova sincronização da agenda.
    const history = old ? (readStoredStats(old.rawStatsJson).history ?? null) : null;
    if (old) {
      // Não joga fora o que já foi pago com cota (estatísticas/elenco) em uma nova sincronização.
      const oldMatch = rowToMatch(old);
      if (!hasStats(match.stats) && hasStats(oldMatch.stats)) match.stats = oldMatch.stats;
      if (!match.players && oldMatch.players) match.players = oldMatch.players;
    }
    const data = toRowData(match, expiresAt, history);
    ops.push(
      prisma.sportsEventCache.upsert({
        where: {
          provider_sport_externalEventId: { provider, sport, externalEventId: match.externalEventId },
        },
        create: data,
        update: data,
      })
    );
  }

  const keep = matches.map((m) => m.externalEventId);
  ops.push(
    prisma.sportsEventCache.deleteMany({
      where: { sport, eventDate: date, provider, externalEventId: { notIn: keep } },
    })
  );
  await prisma.$transaction(ops);
}

async function syncDay(sport: Sport, date: string, forceRefresh: boolean): Promise<void> {
  const key = `${sport}:${date}`;
  const state = await prisma.sportsSyncState.findUnique({ where: { key } });
  const now = Date.now();
  const fresh = state && state.expiresAt.getTime() > now;
  const canForce =
    forceRefresh && (!state || state.provider === "MOCK" || now - state.syncedAt.getTime() > FORCE_REFRESH_MIN_MS);
  if (fresh && !canForce) return;

  await withLock(key, async () => {
    const provider = realProvider(sport);
    const realId = realProviderId(sport);
    let notice: string | null = null;

    if (provider) {
      try {
        const cap = sport === "FOOTBALL" ? footballPerSync() : bdlPerMinute();
        const budget = await createBudget(sport, cap);
        if (budget.remaining <= 0) {
          throw new ProviderLimitError(
            sport === "FOOTBALL"
              ? "Cota diária gratuita da API-Football esgotada (renova 21h de Brasília)."
              : "Limite de 5 req/min da BALLDONTLIE atingido."
          );
        }
        const matches = await provider.getMatchesByDate(date, budget);

        // Reaproveita estatísticas do cache anterior antes de gastar cota.
        const previous = await prisma.sportsEventCache.findMany({
          where: { sport, eventDate: date, provider: realId },
          select: { externalEventId: true, rawStatsJson: true },
        });
        const prevStats = new Map(previous.map((p) => [p.externalEventId, readStoredStats(p.rawStatsJson).stats]));
        for (const m of matches) {
          if (!hasStats(m.stats) && hasStats(prevStats.get(m.externalEventId) ?? null)) {
            m.stats = prevStats.get(m.externalEventId) ?? null;
          }
        }

        // Futebol: médias dos times para os jogos mais relevantes, até o teto da sincronização.
        if (sport === "FOOTBALL") {
          for (const m of matches) {
            if (budget.remaining < 2) break;
            if (hasStats(m.stats) || m.status === "FINISHED") continue;
            try {
              const extra = await provider.getMatchDetails(m, budget, { statsOnly: true });
              if (extra.stats) m.stats = extra.stats;
            } catch (err) {
              if (err instanceof ProviderLimitError) break;
            }
          }
        }

        const allFinished = matches.length > 0 && matches.every((m) => m.status === "FINISHED");
        const ttl = date < todayInBrazil() && allFinished ? PAST_FINISHED_TTL_MS : cacheTtlMs();
        const expiresAt = new Date(Date.now() + ttl);

        await writeMatches(sport, date, realId, matches, expiresAt);
        await prisma.sportsEventCache.deleteMany({ where: { sport, eventDate: date, provider: "MOCK" } });
        await saveState(key, sport, date, realId, matches.length, expiresAt, null);
        await cleanupOldRows();
        return;
      } catch (err) {
        if (!(err instanceof ProviderLimitError || err instanceof ProviderError)) throw err;
        notice = err.message;
        // Cache antigo do provedor real ainda serve: estende 1h e avisa.
        const stale = await prisma.sportsEventCache.count({ where: { sport, eventDate: date, provider: realId } });
        if (stale > 0) {
          await saveState(key, sport, date, realId, stale, new Date(Date.now() + RETRY_AFTER_ERROR_MS), notice);
          return;
        }
      }
    } else {
      notice =
        sport === "FOOTBALL"
          ? "API_FOOTBALL_KEY não configurada: exibindo dados de demonstração."
          : "BALLDONTLIE_API_KEY não configurada: exibindo dados de demonstração.";
    }

    const mock = new FallbackAdapter(sport);
    const matches = await mock.getMatchesByDate(date);
    const expiresAt = new Date(Date.now() + MOCK_TTL_MS);
    await writeMatches(sport, date, "MOCK", matches, expiresAt);
    await saveState(key, sport, date, "MOCK", matches.length, expiresAt, notice);
  });
}

async function saveState(
  key: string,
  sport: Sport,
  eventDate: string,
  provider: ProviderId,
  eventCount: number,
  expiresAt: Date,
  lastError: string | null
) {
  const data = { sport, eventDate, provider, eventCount, expiresAt, lastError, syncedAt: new Date() };
  await prisma.sportsSyncState.upsert({ where: { key }, create: { key, ...data }, update: data });
}

let lastCleanup = 0;
async function cleanupOldRows() {
  if (Date.now() - lastCleanup < 24 * HOUR) return;
  lastCleanup = Date.now();
  const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * HOUR).toISOString().slice(0, 10);
  await prisma.sportsEventCache.deleteMany({ where: { eventDate: { lt: cutoff } } });
  await prisma.sportsSyncState.deleteMany({ where: { eventDate: { lt: cutoff } } });
}

// ─── API pública ──────────────────────────────────────────────────────────────

export const SPORTS: readonly Sport[] = ["FOOTBALL", "NBA"];

export function isSport(value: unknown): value is Sport {
  return value === "FOOTBALL" || value === "NBA";
}

export async function listMatches(options: {
  date?: string;
  sports?: Sport[];
  search?: string;
  forceRefresh?: boolean;
}): Promise<ListMatchesResult> {
  const date = options.date ?? todayInBrazil();
  const sports = options.sports && options.sports.length > 0 ? options.sports : [...SPORTS];

  const sources: SportSourceInfo[] = [];
  const matches: MatchSummary[] = [];

  for (const sport of sports) {
    await syncDay(sport, date, Boolean(options.forceRefresh));
    const state = await prisma.sportsSyncState.findUnique({ where: { key: `${sport}:${date}` } });
    const provider: ProviderId = state?.provider ?? "MOCK";

    const term = normalizeEntityName(options.search);
    const where: Prisma.SportsEventCacheWhereInput = { sport, eventDate: date, provider };
    if (term) {
      where.OR = [
        { normalizedHomeTeam: { contains: term } },
        { normalizedAwayTeam: { contains: term } },
        { leagueName: { contains: options.search!.trim(), mode: "insensitive" } },
      ];
    }
    const rows = await prisma.sportsEventCache.findMany({ where, orderBy: { startsAt: "asc" } });
    matches.push(...rows.map(toSummary));

    sources.push({
      sport,
      provider,
      isMock: provider === "MOCK",
      keyConfigured: Boolean(apiKeyFor(sport)),
      syncedAt: state?.syncedAt.toISOString() ?? null,
      expiresAt: state?.expiresAt.toISOString() ?? null,
      notice: state?.lastError ?? null,
      quota: await quotaInfo(sport),
    });
  }

  matches.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return { date, matches, sources };
}

/**
 * Detalhe de um confronto. Na primeira abertura busca elenco/estatísticas no
 * provedor (sob teto de cota) e grava no cache; as próximas leituras são só banco.
 */
export async function getMatchDetail(id: string): Promise<MatchDetail | null> {
  let row = await prisma.sportsEventCache.findUnique({ where: { id } });
  if (!row) return null;

  let notice: string | null = null;
  if (row.playersJson === null && row.provider !== "MOCK") {
    const provider = realProvider(row.sport);
    if (!provider) {
      notice = "Chave do provedor não configurada: elenco indisponível.";
    } else {
      const current = row;
      await withLock(`detail:${id}`, async () => {
        const fresh = await prisma.sportsEventCache.findUnique({ where: { id } });
        if (!fresh || fresh.playersJson !== null) return;
        const match = rowToMatch(current);
        const cap = current.sport === "FOOTBALL" ? footballPerDetail() : bdlPerMinute();
        try {
          const budget = await createBudget(current.sport, cap);
          if (budget.remaining <= 0) throw new ProviderLimitError("Cota gratuita no limite agora.");
          const extra = await provider.getMatchDetails(match, budget);
          const stats = extra.stats ?? match.stats;
          await prisma.sportsEventCache.update({
            where: { id },
            data: {
              rawStatsJson: {
                stats,
                providerMeta: match.meta ?? null,
                history: readStoredStats(fresh.rawStatsJson).history ?? null,
              } as unknown as Prisma.InputJsonValue,
              playersJson: (extra.players ?? []) as unknown as Prisma.InputJsonValue,
            },
          });
        } catch (err) {
          if (err instanceof ProviderLimitError) {
            notice = "Elenco ainda não carregado: limite do plano gratuito atingido. Tente mais tarde.";
          } else if (err instanceof ProviderError) {
            notice = "Não foi possível carregar o elenco no provedor agora.";
          } else {
            throw err;
          }
        }
      });
      row = (await prisma.sportsEventCache.findUnique({ where: { id } })) ?? row;
    }
  }

  return { ...toSummary(row), players: readPlayers(row.playersJson) ?? [], notice };
}

// ─── Histórico do confronto (Análise Profunda) ───────────────────────────────

export interface MatchHistoryResult {
  match: MatchSummary;
  raw: MatchHistoryRaw;
  /** De onde veio o histórico: provedor real, demonstração ou nada (sem chave/cota). */
  source: ProviderId | null;
  fetchedAt: string | null;
  expiresAt: string | null;
  /** true = lido do cache (banco ou memória), sem gastar cota. */
  fromCache: boolean;
  notice: string | null;
}

const HISTORY_PARTIAL_TTL_MS = 2 * HOUR;
const historyMemory = new Map<string, { at: number; value: MatchHistoryResult }>();
const HISTORY_MEMORY_TTL_MS = 10 * 60_000;
const HISTORY_MEMORY_MAX = 200;

const emptyHistory = (note: string): MatchHistoryRaw => ({ home: null, away: null, h2h: null, notes: [note] });

function rememberHistory(id: string, value: MatchHistoryResult) {
  if (historyMemory.size >= HISTORY_MEMORY_MAX) {
    const oldest = historyMemory.keys().next().value;
    if (oldest !== undefined) historyMemory.delete(oldest);
  }
  historyMemory.set(id, { at: Date.now(), value });
  return value;
}

/**
 * Últimos jogos dos dois times + confronto direto. Ordem de leitura:
 * memória (10 min) → `rawStatsJson.history` no PostgreSQL (até expirar) → provedor sob teto
 * de cota → histórico antigo vencido → modo demonstração (jogos MOCK) ou vazio com aviso.
 */
export async function getMatchHistory(id: string): Promise<MatchHistoryResult | null> {
  const mem = historyMemory.get(id);
  if (mem && Date.now() - mem.at < HISTORY_MEMORY_TTL_MS) return { ...mem.value, fromCache: true };

  const row = await prisma.sportsEventCache.findUnique({ where: { id } });
  if (!row) return null;
  const summary = toSummary(row);
  const stored = readStoredStats(row.rawStatsJson).history ?? null;
  const fromStored = (notice: string | null): MatchHistoryResult => ({
    match: summary,
    raw: stored!.raw,
    source: row.provider,
    fetchedAt: stored!.fetchedAt,
    expiresAt: stored!.expiresAt,
    fromCache: true,
    notice,
  });

  if (stored && Date.parse(stored.expiresAt) > Date.now()) return rememberHistory(id, fromStored(null));

  if (row.provider === "MOCK") {
    const raw = await new FallbackAdapter(row.sport).getMatchHistory(rowToMatch(row));
    return rememberHistory(id, {
      match: summary,
      raw,
      source: "MOCK",
      fetchedAt: new Date().toISOString(),
      expiresAt: null,
      fromCache: false,
      notice: null,
    });
  }

  const provider = realProvider(row.sport);
  if (!provider) {
    const notice = "Chave do provedor não configurada: histórico recente indisponível.";
    return stored
      ? fromStored(notice)
      : { match: summary, raw: emptyHistory(notice), source: null, fetchedAt: null, expiresAt: null, fromCache: false, notice };
  }

  let notice: string | null = null;
  await withLock(`history:${id}`, async () => {
    const fresh = await prisma.sportsEventCache.findUnique({ where: { id } });
    if (!fresh) return;
    const freshStored = readStoredStats(fresh.rawStatsJson);
    if (freshStored.history && Date.parse(freshStored.history.expiresAt) > Date.now()) return;

    const cap = fresh.sport === "FOOTBALL" ? footballPerDetail() : 2;
    try {
      const budget = await createBudget(fresh.sport, cap);
      if (budget.remaining <= 0) throw new ProviderLimitError("Cota gratuita no limite agora.");
      const raw = await provider.getMatchHistory(rowToMatch(fresh), budget);
      const complete = Boolean(raw.home && raw.away && raw.h2h !== null);
      const ttl = !complete
        ? HISTORY_PARTIAL_TTL_MS
        : fresh.status === "FINISHED"
          ? PAST_FINISHED_TTL_MS
          : cacheTtlMs();
      const history: StoredHistory = {
        raw,
        fetchedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + ttl).toISOString(),
      };
      await prisma.sportsEventCache.update({
        where: { id },
        data: { rawStatsJson: { ...freshStored, history } as unknown as Prisma.InputJsonValue },
      });
    } catch (err) {
      if (err instanceof ProviderLimitError) {
        notice = "Histórico ainda não carregado: limite do plano gratuito atingido. Tente mais tarde.";
      } else if (err instanceof ProviderError) {
        notice = "Não foi possível consultar o histórico no provedor agora.";
      } else {
        throw err;
      }
    }
  });

  const after = await prisma.sportsEventCache.findUnique({ where: { id } });
  const history = after ? readStoredStats(after.rawStatsJson).history ?? null : null;
  const match = after ? toSummary(after) : summary;
  if (history) {
    const value: MatchHistoryResult = {
      match,
      raw: history.raw,
      source: (after ?? row).provider,
      fetchedAt: history.fetchedAt,
      expiresAt: history.expiresAt,
      fromCache: false,
      notice: Date.parse(history.expiresAt) > Date.now() ? null : notice,
    };
    return value.notice ? value : rememberHistory(id, value);
  }
  return {
    match,
    raw: emptyHistory(notice ?? "Histórico indisponível no plano gratuito para este jogo."),
    source: null,
    fetchedAt: null,
    expiresAt: null,
    fromCache: false,
    notice,
  };
}

// ─── Próximos jogos dos times (só cache, sem gastar cota) ─────────────────────

export interface UpcomingGames {
  home: MatchSummary[];
  away: MatchSummary[];
}

/**
 * Próximos jogos de cada time do confronto, lidos apenas do `SportsEventCache`
 * (agenda já sincronizada pelo Radar). Não chama provedor: zero cota.
 */
export async function getUpcomingForMatch(match: MatchSummary, limit = 3): Promise<UpcomingGames> {
  const after = new Date(Math.max(Date.now(), Date.parse(match.startsAt)));
  const rowsFor = async (team: string) => {
    const name = normalizeEntityName(team);
    const rows = await prisma.sportsEventCache.findMany({
      where: {
        sport: match.sport,
        id: { not: match.id },
        status: "SCHEDULED",
        startsAt: { gt: after },
        OR: [{ normalizedHomeTeam: name }, { normalizedAwayTeam: name }],
      },
      orderBy: { startsAt: "asc" },
      take: limit * 2,
    });
    // O mesmo jogo pode existir em provedor real e MOCK: prefere o real.
    const seen = new Set<string>();
    const out: MatchSummary[] = [];
    for (const row of rows.sort((a, b) => Number(a.provider === "MOCK") - Number(b.provider === "MOCK"))) {
      const key = `${row.eventDate}:${row.normalizedHomeTeam}:${row.normalizedAwayTeam}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(toSummary(row));
    }
    return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, limit);
  };
  const [home, away] = await Promise.all([rowsFor(match.homeTeam), rowsFor(match.awayTeam)]);
  return { home, away };
}
