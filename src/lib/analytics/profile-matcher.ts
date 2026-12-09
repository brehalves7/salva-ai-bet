import type { BetStatus, MarketCategory } from "@prisma/client";
import { selectionOutcome } from "@/lib/metrics";
import { normalizeEntityName } from "@/lib/normalize";
import type { NormalizedTeamStats, Sport } from "@/lib/sports-providers/types";

/**
 * Motor de aderência (Etapa 3A). Função pura: recebe o jogo, o perfil e o histórico
 * já carregados e devolve nota 0–100, selo, taxa histórica real e sinais objetivos.
 * É apoio analítico: nada aqui é previsão ou promessa de resultado.
 */

export type BetDirection = "OVER" | "UNDER" | "BOTH";
export type AdherenceBadge = "ALTA_ADERENCIA" | "MODERADA" | "FORA_DO_PERFIL";

/** Mercados que o perfil aceita (OUTROS não entra). */
export const PROFILE_MARKETS = [
  "GOLS",
  "ESCANTEIOS",
  "CARTOES",
  "RESULTADO",
  "JOGADORES",
  "HANDICAP",
] as const satisfies readonly MarketCategory[];
export type ProfileMarket = (typeof PROFILE_MARKETS)[number];

export interface BettingProfileInput {
  preferredSports: Sport[];
  favoriteMarkets: ProfileMarket[];
  preferredDirection: BetDirection;
  minOdd: number | null;
  maxOdd: number | null;
  favoriteLeagues: string[];
  favoriteTeams: string[];
  minSampleSize: number;
}

export const DEFAULT_PROFILE: BettingProfileInput = {
  preferredSports: [],
  favoriteMarkets: [],
  preferredDirection: "BOTH",
  minOdd: null,
  maxOdd: null,
  favoriteLeagues: [],
  favoriteTeams: [],
  minSampleSize: 3,
};

/** Seleção do histórico do usuário (BetSelection), só com o que o motor usa. */
export interface HistorySelection {
  sport: string;
  matchName: string;
  homeTeam: string | null;
  awayTeam: string | null;
  normalizedTeamName: string | null;
  marketCategory: MarketCategory;
  odd: number | null;
  status: BetStatus;
}

export interface MatchForMatcher {
  sport: Sport;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  stats: { home: NormalizedTeamStats | null; away: NormalizedTeamStats | null } | null;
  /** Destaques com médias de jogadores (para o mercado Jogadores). */
  highlightCount: number;
}

export type SignalTone = "positive" | "neutral" | "caution";
export interface MatchSignal {
  tone: SignalTone;
  text: string;
}

export interface HistoryRate {
  hits: number;
  misses: number;
  /** Seleções VOID no recorte (fora da taxa). */
  voids: number;
  /** hits + misses. */
  total: number;
  /** 0–100, ou null sem nenhuma seleção liquidada. */
  winrate: number | null;
  /** Recorte usado: times do jogo ou mercados favoritos no esporte. */
  scope: "TEAMS" | "MARKETS" | "SPORT";
  scopeLabel: string;
  sampleOk: boolean;
  warning: string | null;
}

/** Sugestão para pré-preencher o modal de Nova Aposta. */
export interface BetSuggestion {
  marketCategory: MarketCategory;
  market: string;
  line: number | null;
  teamName: string | null;
}

export interface MatchInsight {
  adherenceScore: number;
  badge: AdherenceBadge;
  history: HistoryRate;
  signals: MatchSignal[];
  suggestion: BetSuggestion | null;
}

export const BADGE_LABELS: Record<AdherenceBadge, string> = {
  ALTA_ADERENCIA: "Alta aderência",
  MODERADA: "Moderada",
  FORA_DO_PERFIL: "Fora do perfil",
};

export const MARKET_LABELS: Record<ProfileMarket, string> = {
  GOLS: "Gols / Pontos",
  ESCANTEIOS: "Escanteios",
  CARTOES: "Cartões",
  RESULTADO: "Resultado",
  JOGADORES: "Jogadores",
  HANDICAP: "Handicap",
};

/** Valor de `BetSelection.sport` gravado pelo app para cada esporte do Radar. */
const SELECTION_SPORT_NAMES: Record<Sport, string[]> = {
  FOOTBALL: ["futebol", "football", "soccer"],
  NBA: ["basquete", "nba", "basketball"],
};

// Pesos da nota (somam 100).
const W_SPORT = 15;
const W_LEAGUE = 15;
const W_TEAM = 20;
const W_MARKET = 30;
const W_HISTORY = 20;

/** Linhas de referência para ler a tendência das médias (não são odds da casa). */
interface TotalsRef {
  label: string;
  unit: string;
  line: number;
  margin: number;
  value: number | null;
}

const fmt = (n: number, d = 1) =>
  n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

const num = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** Média esperada do total no confronto: (ataque A + defesa B)/2 + (ataque B + defesa A)/2. */
function combined(
  forA: number | null | undefined,
  againstB: number | null | undefined,
  forB: number | null | undefined,
  againstA: number | null | undefined
): number | null {
  if (!num(forA) || !num(forB)) return null;
  const a = num(againstB) ? (forA + againstB) / 2 : forA;
  const b = num(againstA) ? (forB + againstA) / 2 : forB;
  return a + b;
}

function totalsFor(market: ProfileMarket, match: MatchForMatcher): TotalsRef | null {
  const h = match.stats?.home;
  const a = match.stats?.away;
  if (match.sport === "NBA") {
    if (market !== "GOLS") return null;
    return {
      label: "Pontos",
      unit: "pts",
      line: 225.5,
      margin: 4,
      value: combined(h?.pointsForAvg, a?.pointsAgainstAvg, a?.pointsForAvg, h?.pointsAgainstAvg),
    };
  }
  if (market === "GOLS") {
    return {
      label: "Gols",
      unit: "gols",
      line: 2.5,
      margin: 0.3,
      value: combined(h?.goalsForAvg, a?.goalsAgainstAvg, a?.goalsForAvg, h?.goalsAgainstAvg),
    };
  }
  if (market === "ESCANTEIOS") {
    return {
      label: "Escanteios",
      unit: "esc.",
      line: 9.5,
      margin: 0.8,
      value: combined(h?.cornersForAvg, a?.cornersAgainstAvg, a?.cornersForAvg, h?.cornersAgainstAvg),
    };
  }
  if (market === "CARTOES") {
    return {
      label: "Cartões",
      unit: "cartões",
      line: 4.5,
      margin: 0.5,
      value: num(h?.cardsAvg) && num(a?.cardsAvg) ? h.cardsAvg + a.cardsAvg : null,
    };
  }
  return null;
}

/** Saldo médio (feitos − sofridos) de um time, em gols ou pontos. */
function balance(stats: NormalizedTeamStats | null | undefined, sport: Sport): number | null {
  if (!stats) return null;
  const f = sport === "NBA" ? stats.pointsForAvg : stats.goalsForAvg;
  const s = sport === "NBA" ? stats.pointsAgainstAvg : stats.goalsAgainstAvg;
  return num(f) && num(s) ? f - s : null;
}

interface MarketRead {
  /** 0..1 do peso de mercado. */
  fit: number;
  signal: MatchSignal | null;
  suggestion: BetSuggestion | null;
}

function readMarket(
  market: ProfileMarket,
  match: MatchForMatcher,
  direction: BetDirection,
  favoriteTeamInMatch: string | null
): MarketRead {
  const totals = totalsFor(market, match);
  if (totals) {
    if (totals.value === null) {
      return {
        fit: 0.4,
        signal: { tone: "neutral", text: `${totals.label}: médias indisponíveis para este jogo.` },
        suggestion: null,
      };
    }
    const diff = totals.value - totals.line;
    const trend: "OVER" | "UNDER" | null =
      diff >= totals.margin ? "OVER" : diff <= -totals.margin ? "UNDER" : null;
    const base = `${totals.label}: média combinada ${fmt(totals.value)} vs. linha ${fmt(totals.line)}`;
    const wanted = direction === "BOTH" ? trend : direction;
    const aligned = trend !== null && (direction === "BOTH" || trend === direction);
    const fit = aligned ? 1 : trend === null ? 0.5 : 0.15;
    const tone: SignalTone = aligned ? "positive" : trend === null ? "neutral" : "caution";
    const tail = trend
      ? ` (tendência ${trend === "OVER" ? "Over" : "Under"}${aligned ? "" : ", contra o seu perfil"})`
      : " (sem tendência clara)";
    const category: MarketCategory = market === "GOLS" && match.sport === "NBA" ? "OUTROS" : market;
    const side = wanted ?? "OVER";
    return {
      fit,
      signal: { tone, text: base + tail },
      suggestion: aligned
        ? {
            marketCategory: category,
            market: `${side === "OVER" ? "Mais" : "Menos"} de ${totals.line} ${totals.unit}`,
            line: totals.line,
            teamName: null,
          }
        : null,
    };
  }

  if (market === "RESULTADO" || market === "HANDICAP") {
    const hb = balance(match.stats?.home, match.sport);
    const ab = balance(match.stats?.away, match.sport);
    if (hb === null || ab === null) {
      return {
        fit: 0.4,
        signal: { tone: "neutral", text: "Resultado: saldo dos times indisponível." },
        suggestion: null,
      };
    }
    const gap = hb - ab;
    const threshold = match.sport === "NBA" ? 3 : 0.5;
    if (Math.abs(gap) < threshold) {
      return {
        fit: 0.4,
        signal: { tone: "neutral", text: `Resultado: times equilibrados pelo saldo médio (${fmt(gap, 1)}).` },
        suggestion: null,
      };
    }
    const fav = gap > 0 ? match.homeTeam : match.awayTeam;
    const unit = match.sport === "NBA" ? "pts" : "gols";
    return {
      fit: 1,
      signal: {
        tone: "positive",
        text: `${market === "HANDICAP" ? "Handicap" : "Resultado"}: ${fav} com saldo médio ${fmt(Math.abs(gap))} ${unit} melhor.`,
      },
      suggestion: {
        marketCategory: market,
        market: market === "HANDICAP" ? `Handicap - ${fav}` : `Vitória - ${fav}`,
        line: null,
        teamName: fav,
      },
    };
  }

  if (market === "JOGADORES") {
    return match.highlightCount > 0
      ? {
          fit: 0.8,
          signal: { tone: "positive", text: `Jogadores: ${match.highlightCount} destaques com média disponível.` },
          suggestion: {
            marketCategory: "JOGADORES",
            market: "Jogadores",
            line: null,
            teamName: favoriteTeamInMatch,
          },
        }
      : {
          fit: 0.4,
          signal: { tone: "neutral", text: "Jogadores: médias individuais ainda não carregadas." },
          suggestion: null,
        };
  }

  return { fit: 0.5, signal: null, suggestion: null };
}

function sportOf(selectionSport: string): Sport | null {
  const s = normalizeEntityName(selectionSport);
  if (SELECTION_SPORT_NAMES.FOOTBALL.includes(s)) return "FOOTBALL";
  if (SELECTION_SPORT_NAMES.NBA.includes(s)) return "NBA";
  return null;
}

function rateOf(
  list: HistorySelection[],
  scope: HistoryRate["scope"],
  scopeLabel: string,
  minSample: number
): HistoryRate {
  let hits = 0;
  let misses = 0;
  let voids = 0;
  for (const sel of list) {
    if (sel.status === "VOID") voids += 1;
    const outcome = selectionOutcome(sel.status);
    if (outcome === "hit") hits += 1;
    else if (outcome === "miss") misses += 1;
  }
  const total = hits + misses;
  const sampleOk = total >= minSample;
  return {
    hits,
    misses,
    voids,
    total,
    winrate: total > 0 ? Math.round((hits / total) * 1000) / 10 : null,
    scope,
    scopeLabel,
    sampleOk,
    warning: sampleOk
      ? null
      : total === 0
        ? `Sem seleções liquidadas neste recorte (mínimo ${minSample}).`
        : `Amostra pequena: ${total} de ${minSample} seleções mínimas. Use como referência fraca.`,
  };
}

/**
 * Histórico real do usuário para o jogo: primeiro pelos times do confronto; se a amostra
 * não atingir o mínimo, cai para os mercados favoritos no esporte e, por fim, o esporte todo.
 * GREEN/½ GREEN = acerto, RED/½ RED = erro, VOID e pendentes ficam fora (mesma regra do Raio-X).
 */
export function historyForMatch(
  match: Pick<MatchForMatcher, "sport" | "homeTeam" | "awayTeam">,
  profile: BettingProfileInput,
  history: HistorySelection[]
): HistoryRate {
  const min = Math.max(1, profile.minSampleSize);
  const inOddRange = (odd: number | null) =>
    odd === null ||
    ((profile.minOdd === null || odd >= profile.minOdd) && (profile.maxOdd === null || odd <= profile.maxOdd));

  const sameSport = history.filter((s) => {
    const sport = sportOf(s.sport);
    return (sport === null ? "FOOTBALL" : sport) === match.sport && inOddRange(s.odd);
  });

  const teams = [normalizeEntityName(match.homeTeam), normalizeEntityName(match.awayTeam)];
  const touchesTeam = (s: HistorySelection) =>
    (s.normalizedTeamName !== null && teams.includes(s.normalizedTeamName)) ||
    teams.includes(normalizeEntityName(s.homeTeam)) ||
    teams.includes(normalizeEntityName(s.awayTeam)) ||
    teams.some((t) => t && normalizeEntityName(s.matchName).includes(t));

  const oddNote =
    profile.minOdd !== null || profile.maxOdd !== null ? " na sua faixa de odd" : "";

  const byTeams = rateOf(sameSport.filter(touchesTeam), "TEAMS", `com ${match.homeTeam} / ${match.awayTeam}${oddNote}`, min);
  if (byTeams.sampleOk) return byTeams;

  if (profile.favoriteMarkets.length > 0) {
    const markets = new Set<string>(profile.favoriteMarkets);
    if (match.sport === "NBA" && markets.has("GOLS")) markets.add("OUTROS");
    const byMarkets = rateOf(
      sameSport.filter((s) => markets.has(s.marketCategory)),
      "MARKETS",
      `nos mercados favoritos${oddNote}`,
      min
    );
    if (byMarkets.sampleOk || byMarkets.total > byTeams.total) return byMarkets;
  }

  const bySport = rateOf(sameSport, "SPORT", `em ${match.sport === "NBA" ? "NBA" : "Futebol"}${oddNote}`, min);
  return bySport.total > byTeams.total ? bySport : byTeams;
}

export function badgeFor(score: number): AdherenceBadge {
  if (score >= 70) return "ALTA_ADERENCIA";
  if (score >= 45) return "MODERADA";
  return "FORA_DO_PERFIL";
}

export function matchProfile(
  match: MatchForMatcher,
  profile: BettingProfileInput,
  history: HistorySelection[]
): MatchInsight {
  const positives: MatchSignal[] = [];
  const others: MatchSignal[] = [];
  let score = 0;

  // Esporte
  if (profile.preferredSports.length === 0) score += W_SPORT / 2;
  else if (profile.preferredSports.includes(match.sport)) score += W_SPORT;
  else others.push({ tone: "caution", text: "Esporte fora das suas preferências." });

  // Liga
  const league = normalizeEntityName(match.leagueName);
  const favLeague = profile.favoriteLeagues.find((l) => {
    const n = normalizeEntityName(l);
    return n.length > 0 && league.includes(n);
  });
  if (profile.favoriteLeagues.length === 0) score += W_LEAGUE / 2;
  else if (favLeague) {
    score += W_LEAGUE;
    positives.push({ tone: "positive", text: `Liga favorita: ${favLeague}.` });
  }

  // Times
  const teamNames = [match.homeTeam, match.awayTeam];
  const favTeam =
    teamNames.find((t) =>
      profile.favoriteTeams.some((f) => {
        const nf = normalizeEntityName(f);
        const nt = normalizeEntityName(t);
        return nf.length > 0 && (nt === nf || nt.includes(nf));
      })
    ) ?? null;
  if (profile.favoriteTeams.length === 0) score += W_TEAM / 2;
  else if (favTeam) {
    score += W_TEAM;
    positives.push({ tone: "positive", text: `Time favorito em campo: ${favTeam}.` });
  }

  // Mercados (melhor leitura entre os favoritos; sem favoritos = neutro)
  let suggestion: BetSuggestion | null = null;
  if (profile.favoriteMarkets.length === 0) {
    score += W_MARKET / 2;
  } else {
    const reads = profile.favoriteMarkets
      .map((m) => readMarket(m, match, profile.preferredDirection, favTeam))
      .filter((r) => r.signal !== null || r.fit !== 0.5);
    reads.sort((a, b) => b.fit - a.fit);
    const best = reads[0];
    score += W_MARKET * (best?.fit ?? 0.5);
    suggestion = reads.find((r) => r.suggestion)?.suggestion ?? null;
    for (const r of reads.slice(0, 2)) {
      if (!r.signal) continue;
      (r.signal.tone === "positive" ? positives : others).push(r.signal);
    }
  }

  // Histórico real
  const rate = historyForMatch(match, profile, history);
  if (!rate.sampleOk || rate.winrate === null) {
    score += W_HISTORY * 0.4;
    if (rate.warning) others.push({ tone: "caution", text: rate.warning });
  } else {
    const w = rate.winrate;
    score += W_HISTORY * (w >= 60 ? 1 : w >= 50 ? 0.7 : w >= 40 ? 0.35 : 0);
    const text = `Seu acerto ${rate.scopeLabel}: ${rate.hits}/${rate.total} (${fmt(w)}%).`;
    (w >= 50 ? positives : others).push({ tone: w >= 50 ? "positive" : "caution", text });
  }

  const adherenceScore = Math.max(0, Math.min(100, Math.round(score)));

  if (!suggestion && favTeam) {
    suggestion = { marketCategory: "RESULTADO", market: `Vitória - ${favTeam}`, line: null, teamName: favTeam };
  }

  return {
    adherenceScore,
    badge: badgeFor(adherenceScore),
    history: rate,
    signals: [...positives, ...others].slice(0, 4),
    suggestion,
  };
}

/** True quando o usuário preencheu ao menos uma preferência. */
export function isProfileConfigured(p: BettingProfileInput): boolean {
  return (
    p.preferredSports.length > 0 ||
    p.favoriteMarkets.length > 0 ||
    p.favoriteLeagues.length > 0 ||
    p.favoriteTeams.length > 0 ||
    p.preferredDirection !== "BOTH" ||
    p.minOdd !== null ||
    p.maxOdd !== null
  );
}
