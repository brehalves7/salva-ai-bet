import { normalizeEntityName } from "@/lib/normalize";
import type { MatchSignal } from "@/lib/analytics/profile-matcher";
import {
  round1,
  type GameResult,
  type MatchHistoryRaw,
  type NormalizedTeamStats,
  type Sport,
  type TeamGame,
} from "@/lib/sports-providers/types";

/**
 * Análise Profunda de Confronto (Time A x Time B). Funções puras: recebem o histórico
 * bruto do provedor (ou do modo demonstração) e devolvem médias, aproveitamento,
 * sequência, recortes casa/fora, confronto direto e uma leitura objetiva das tendências.
 * É apoio analítico: nada aqui é previsão ou promessa de resultado.
 */

export interface SplitSummary {
  games: number;
  scoredAvg: number;
  concededAvg: number;
  /** Aproveitamento (%) no recorte. */
  pointsPct: number;
}

export interface TeamForm {
  team: string;
  normalizedTeam: string;
  games: TeamGame[];
  sampleSize: number;
  wins: number;
  draws: number;
  losses: number;
  scoredAvg: number | null;
  concededAvg: number | null;
  totalAvg: number | null;
  /** Futebol: pontos conquistados / possíveis (3 por jogo). NBA: % de vitórias. */
  pointsPct: number | null;
  /** Média dos últimos 5 (para ler se o time está subindo ou caindo). */
  last5ScoredAvg: number | null;
  last5ConcededAvg: number | null;
  /** Sequência atual a partir do jogo mais recente. */
  streak: { result: GameResult; count: number } | null;
  /** "VVEDV" do mais antigo para o mais recente (últimos 5). */
  formString: string;
  home: SplitSummary | null;
  away: SplitSummary | null;
  /** % de jogos acima da linha de referência de total (2,5 gols ou a linha da NBA). */
  overRate: number | null;
  /** Futebol: % de jogos com os dois marcando. */
  bttsRate: number | null;
  /** Futebol: % de jogos sem sofrer gol. */
  cleanSheetRate: number | null;
  /** Futebol: % de jogos sem marcar. */
  failedToScoreRate: number | null;
}

export interface HeadToHead {
  games: TeamGame[];
  homeWins: number;
  draws: number;
  awayWins: number;
  homeScoredAvg: number | null;
  awayScoredAvg: number | null;
  totalAvg: number | null;
  overRate: number | null;
}

export interface MatchProjection {
  /** Média simples: (ataque do mandante + defesa do visitante)/2 e vice-versa. */
  homeExpected: number | null;
  awayExpected: number | null;
  total: number | null;
  /** Linha de referência usada nas taxas de "over". */
  line: number;
  unit: string;
}

export interface MatchupAnalysis {
  sport: Sport;
  home: TeamForm | null;
  away: TeamForm | null;
  h2h: HeadToHead | null;
  projection: MatchProjection;
  trends: MatchSignal[];
  notes: string[];
  /** true quando os dois times têm histórico e o H2H foi consultado. */
  complete: boolean;
}

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : null);
const avg = (values: number[]) => (values.length > 0 ? round1(values.reduce((a, b) => a + b, 0) / values.length) : null);
const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** Linha de referência do total: 2,5 gols no futebol; na NBA, a média combinada arredondada a .5. */
export function referenceLine(sport: Sport, combinedAvg: number | null): number {
  if (sport === "FOOTBALL") return 2.5;
  if (combinedAvg === null) return 224.5;
  return Math.floor(combinedAvg) + 0.5;
}

function pointsPctOf(sport: Sport, games: TeamGame[]) {
  if (games.length === 0) return 0;
  if (sport === "NBA") return Math.round((games.filter((g) => g.result === "W").length / games.length) * 100);
  const pts = games.reduce((s, g) => s + (g.result === "W" ? 3 : g.result === "D" ? 1 : 0), 0);
  return Math.round((pts / (games.length * 3)) * 100);
}

function split(sport: Sport, games: TeamGame[]): SplitSummary | null {
  if (games.length === 0) return null;
  return {
    games: games.length,
    scoredAvg: avg(games.map((g) => g.scored)) ?? 0,
    concededAvg: avg(games.map((g) => g.conceded)) ?? 0,
    pointsPct: pointsPctOf(sport, games),
  };
}

export function buildTeamForm(sport: Sport, team: string, games: TeamGame[], line: number): TeamForm {
  const sorted = [...games].sort((a, b) => b.date.localeCompare(a.date));
  const n = sorted.length;
  const last5 = sorted.slice(0, 5);
  let streak: TeamForm["streak"] = null;
  if (n > 0) {
    let count = 0;
    while (count < n && sorted[count].result === sorted[0].result) count++;
    streak = { result: sorted[0].result, count };
  }
  const isFootball = sport === "FOOTBALL";
  return {
    team,
    normalizedTeam: normalizeEntityName(team),
    games: sorted,
    sampleSize: n,
    wins: sorted.filter((g) => g.result === "W").length,
    draws: sorted.filter((g) => g.result === "D").length,
    losses: sorted.filter((g) => g.result === "L").length,
    scoredAvg: avg(sorted.map((g) => g.scored)),
    concededAvg: avg(sorted.map((g) => g.conceded)),
    totalAvg: avg(sorted.map((g) => g.scored + g.conceded)),
    pointsPct: n > 0 ? pointsPctOf(sport, sorted) : null,
    last5ScoredAvg: avg(last5.map((g) => g.scored)),
    last5ConcededAvg: avg(last5.map((g) => g.conceded)),
    streak,
    formString: [...last5]
      .reverse()
      .map((g) => (g.result === "W" ? "V" : g.result === "L" ? "D" : "E"))
      .join(""),
    home: split(sport, sorted.filter((g) => g.isHome)),
    away: split(sport, sorted.filter((g) => !g.isHome)),
    overRate: pct(sorted.filter((g) => g.scored + g.conceded > line).length, n),
    bttsRate: isFootball ? pct(sorted.filter((g) => g.scored > 0 && g.conceded > 0).length, n) : null,
    cleanSheetRate: isFootball ? pct(sorted.filter((g) => g.conceded === 0).length, n) : null,
    failedToScoreRate: isFootball ? pct(sorted.filter((g) => g.scored === 0).length, n) : null,
  };
}

export function buildHeadToHead(games: TeamGame[], line: number): HeadToHead | null {
  if (games.length === 0) return null;
  const sorted = [...games].sort((a, b) => b.date.localeCompare(a.date));
  return {
    games: sorted,
    homeWins: sorted.filter((g) => g.result === "W").length,
    draws: sorted.filter((g) => g.result === "D").length,
    awayWins: sorted.filter((g) => g.result === "L").length,
    homeScoredAvg: avg(sorted.map((g) => g.scored)),
    awayScoredAvg: avg(sorted.map((g) => g.conceded)),
    totalAvg: avg(sorted.map((g) => g.scored + g.conceded)),
    overRate: pct(sorted.filter((g) => g.scored + g.conceded > line).length, sorted.length),
  };
}

const mean2 = (a: number | null | undefined, b: number | null | undefined) =>
  a !== null && a !== undefined && b !== null && b !== undefined ? round1((a + b) / 2) : (a ?? b ?? null);

/**
 * Monta a análise. Quando o histórico de um time não veio (cota, plano, sem chave),
 * as médias da temporada já em cache (`seasonStats`) seguram a projeção.
 */
export function analyzeMatchup(input: {
  sport: Sport;
  homeTeam: string;
  awayTeam: string;
  raw: MatchHistoryRaw;
  seasonStats: { home: NormalizedTeamStats | null; away: NormalizedTeamStats | null } | null;
}): MatchupAnalysis {
  const { sport, homeTeam, awayTeam, raw, seasonStats } = input;
  const isNba = sport === "NBA";
  const unit = isNba ? "pontos" : "gols";

  // Linha da NBA vem da média combinada dos dois times (recente ou temporada).
  const combined = (() => {
    const totals = [...(raw.home ?? []), ...(raw.away ?? [])].map((g) => g.scored + g.conceded);
    if (totals.length > 0) return avg(totals);
    const h = seasonStats?.home;
    const a = seasonStats?.away;
    return mean2(
      h?.pointsForAvg != null && h?.pointsAgainstAvg != null ? h.pointsForAvg + h.pointsAgainstAvg : null,
      a?.pointsForAvg != null && a?.pointsAgainstAvg != null ? a.pointsForAvg + a.pointsAgainstAvg : null
    );
  })();
  const line = referenceLine(sport, combined);

  const home = raw.home && raw.home.length > 0 ? buildTeamForm(sport, homeTeam, raw.home, line) : null;
  const away = raw.away && raw.away.length > 0 ? buildTeamForm(sport, awayTeam, raw.away, line) : null;
  const h2h = raw.h2h ? buildHeadToHead(raw.h2h, line) : null;

  const hFor = home?.scoredAvg ?? (isNba ? seasonStats?.home?.pointsForAvg : seasonStats?.home?.goalsForAvg) ?? null;
  const hAgainst =
    home?.concededAvg ?? (isNba ? seasonStats?.home?.pointsAgainstAvg : seasonStats?.home?.goalsAgainstAvg) ?? null;
  const aFor = away?.scoredAvg ?? (isNba ? seasonStats?.away?.pointsForAvg : seasonStats?.away?.goalsForAvg) ?? null;
  const aAgainst =
    away?.concededAvg ?? (isNba ? seasonStats?.away?.pointsAgainstAvg : seasonStats?.away?.goalsAgainstAvg) ?? null;
  const homeExpected = hFor !== null && aAgainst !== null ? round1((hFor + aAgainst) / 2) : null;
  const awayExpected = aFor !== null && hAgainst !== null ? round1((aFor + hAgainst) / 2) : null;
  const projection: MatchProjection = {
    homeExpected,
    awayExpected,
    total: homeExpected !== null && awayExpected !== null ? round1(homeExpected + awayExpected) : null,
    line,
    unit,
  };

  const notes = [...raw.notes];
  if (!home || !away) notes.push("Sem últimos jogos de um dos times: projeção usa as médias da temporada em cache.");

  return {
    sport,
    home,
    away,
    h2h,
    projection,
    trends: readTrends(sport, home, away, h2h, projection),
    notes: [...new Set(notes)],
    complete: Boolean(home && away && raw.h2h !== null),
  };
}

/** Leitura objetiva (até 6 frases) do desempenho recente e das tendências. */
export function readTrends(
  sport: Sport,
  home: TeamForm | null,
  away: TeamForm | null,
  h2h: HeadToHead | null,
  projection: MatchProjection
): MatchSignal[] {
  const out: MatchSignal[] = [];
  const isNba = sport === "NBA";
  const word = { W: "vitórias", D: "empates", L: "derrotas" } as const;
  const lineText = `${fmt(projection.line)} ${projection.unit}`;

  for (const t of [home, away]) {
    if (!t || !t.streak || t.sampleSize < 3) continue;
    if (t.streak.count >= 3) {
      out.push({
        tone: t.streak.result === "W" ? "positive" : t.streak.result === "L" ? "caution" : "neutral",
        text: `${t.team} vem de ${t.streak.count} ${word[t.streak.result]} seguidas.`,
      });
    }
  }

  // Momento: últimos 5 vs. amostra completa.
  for (const t of [home, away]) {
    if (!t || t.sampleSize < 8 || t.last5ScoredAvg === null || t.scoredAvg === null) continue;
    const delta = t.last5ScoredAvg - t.scoredAvg;
    const threshold = isNba ? 4 : 0.4;
    if (Math.abs(delta) >= threshold) {
      out.push({
        tone: "neutral",
        text: `${t.team} ${delta > 0 ? "subiu" : "caiu"} o ataque nos últimos 5: ${fmt(t.last5ScoredAvg)} ${projection.unit}/jogo (média geral ${fmt(t.scoredAvg)}).`,
      });
    }
  }

  // Mando: mandante em casa x visitante fora.
  if (home?.home && away?.away && home.home.games >= 2 && away.away.games >= 2) {
    const diff = home.home.pointsPct - away.away.pointsPct;
    if (Math.abs(diff) >= 25) {
      const better = diff > 0 ? home.team : away.team;
      const where = diff > 0 ? "em casa" : "fora";
      out.push({
        tone: "neutral",
        text: `${better} rende mais no recorte do jogo (${where}): ${fmt(diff > 0 ? home.home.pointsPct : away.away.pointsPct)}% de aproveitamento contra ${fmt(diff > 0 ? away.away.pointsPct : home.home.pointsPct)}%.`,
      });
    }
  }

  // Totais.
  if (home?.overRate != null && away?.overRate != null) {
    const both = Math.round((home.overRate + away.overRate) / 2);
    if (both >= 65 || both <= 35) {
      out.push({
        tone: "positive",
        text: `${both >= 65 ? "Tendência de over" : "Tendência de under"}: ${both}% dos jogos recentes dos dois times passaram de ${lineText}.`,
      });
    }
  }
  if (projection.total !== null) {
    out.push({
      tone: "neutral",
      text: `Projeção simples de total: ${fmt(projection.total)} ${projection.unit} (linha de referência ${lineText}).`,
    });
  }

  // Ambos marcam (futebol).
  if (!isNba && home?.bttsRate != null && away?.bttsRate != null) {
    const btts = Math.round((home.bttsRate + away.bttsRate) / 2);
    if (btts >= 65 || btts <= 35) {
      out.push({ tone: "neutral", text: `Ambos marcam em ${btts}% dos jogos recentes dos dois times.` });
    }
  }

  // Confronto direto.
  if (h2h && h2h.games.length >= 3) {
    const leader =
      h2h.homeWins > h2h.awayWins ? home?.team : h2h.awayWins > h2h.homeWins ? away?.team : null;
    out.push({
      tone: "neutral",
      text: leader
        ? `${leader} leva vantagem no confronto direto: ${h2h.homeWins} vitória(s) de ${home?.team ?? "mandante"}, ${h2h.draws} empate(s) e ${h2h.awayWins} de ${away?.team ?? "visitante"} nos últimos ${h2h.games.length}.`
        : `Confronto direto equilibrado nos últimos ${h2h.games.length} jogos.`,
    });
  }

  if (out.length === 0) out.push({ tone: "neutral", text: "Sem tendência forte no histórico disponível." });
  return out.slice(0, 6);
}