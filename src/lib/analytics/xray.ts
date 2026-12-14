import type { BetStatus, MarketCategory } from "@prisma/client";
import { selectionOutcome } from "@/lib/metrics";
import { normalizeEntityName } from "@/lib/normalize";
import { gameKeyOf, isNbaMatch, teamRef, teamsOfMatch, type TeamRef } from "@/lib/analytics/teams";
import type { BetView, SelectionView } from "@/lib/view-types";

/**
 * Funil do Raio-X (puro, client-safe): lê mercado e linha de cada seleção,
 * mesmo com formatos diferentes no texto ("15+ pontos", "Pontos: Mais de 14.5",
 * linha 15 sem direção), e agrega por linha e por jogador.
 */

// ─── Mercados ─────────────────────────────────────────────────────────────────

export const STAT_LABELS = {
  POINTS: "Pontos",
  REBOUNDS: "Rebotes",
  ASSISTS: "Assistências",
  PRA: "Pts + Reb + Ast (PRA)",
  PTS_REB: "Pts + Reb",
  PTS_AST: "Pts + Ast",
  REB_AST: "Reb + Ast",
  THREES: "Bolas de 3",
  STEALS: "Roubos",
  BLOCKS: "Tocos",
  DOUBLE_DOUBLE: "Duplo-duplo",
  SHOTS_ON_TARGET: "Finalizações no gol",
  SHOTS: "Finalizações",
  PLAYER_GOALS: "Gols do jogador",
  GOAL_OR_ASSIST: "Gol ou assistência",
  FOULS: "Faltas",
  TACKLES: "Desarmes",
  PASSES: "Passes",
  SAVES: "Defesas",
  CORNERS: "Escanteios",
  GOALS: "Gols",
  BTTS: "Ambas marcam",
  CARDS: "Cartões",
  GAME_POINTS: "Pontos (time/jogo)",
  RESULT: "Resultado",
  HANDICAP: "Handicap",
  PLAYER_OTHER: "Jogador (outros)",
  OTHER: "Outros",
} as const;

export type StatKey = keyof typeof STAT_LABELS;
export const STAT_KEYS = Object.keys(STAT_LABELS) as StatKey[];

/** Mercados que só existem no basquete: valem mesmo quando o esporte ficou no padrão "Futebol". */
const BASKETBALL_STATS = new Set<StatKey>([
  "POINTS",
  "REBOUNDS",
  "PRA",
  "PTS_REB",
  "PTS_AST",
  "REB_AST",
  "THREES",
  "STEALS",
  "BLOCKS",
  "DOUBLE_DOUBLE",
  "GAME_POINTS",
]);

/** Minúsculas, sem acento e com vírgula decimal virando ponto. */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/\s+/g, " ")
    .trim();

/** Mercado citado num texto já passado por `fold`; null quando nada é reconhecido. */
function statFromText(t: string): StatKey | null {
  if (/\b(duplo|triplo)[ -]duplo\b|\b(double|triple)[ -]double\b/.test(t)) return "DOUBLE_DOUBLE";
  if (/\b(cestas?|bolas?|arremessos?|triplos?)( convertid[ao]s)? de (3|tres)\b|\b3-?(pts?|ptm|pm)\b|\bthrees?\b|\btriplos\b/.test(t)) {
    return "THREES";
  }

  const pts = /\b(pontos?|pts?|points?)\b/.test(t);
  const reb = /\b(rebotes?|rebs?|rebounds?)\b/.test(t);
  const ast = /\b(assistencias?|asts?|assists?)\b/.test(t);
  if (pts && reb && ast) return "PRA";
  if (/\bp ?\+ ?r ?\+ ?a\b/.test(t)) return "PRA";
  if (pts && reb) return "PTS_REB";
  if (pts && ast) return "PTS_AST";
  if (reb && ast) return "REB_AST";
  if (/\bp ?\+ ?r\b/.test(t)) return "PTS_REB";
  if (/\bp ?\+ ?a\b/.test(t)) return "PTS_AST";
  if (/\br ?\+ ?a\b/.test(t)) return "REB_AST";
  if (ast && /\bgols?\b/.test(t)) return "GOAL_OR_ASSIST";
  if (pts) return "POINTS";
  if (reb) return "REBOUNDS";
  if (ast) return "ASSISTS";
  // "pra" também é preposição: só vale quando nenhuma outra estatística apareceu.
  if (/\bpra\b/.test(t)) return "PRA";

  if (/\b(roubos?|steals?|stl)\b/.test(t)) return "STEALS";
  if (/\b(tocos?|bloqueios?|blocks?|blk)\b/.test(t)) return "BLOCKS";
  if (/\b(finalizac(ao|oes)|chutes?|remates?|shots?)\b/.test(t)) {
    return /\b(gol|alvo|baliza|target)\b/.test(t) ? "SHOTS_ON_TARGET" : "SHOTS";
  }
  if (/\b(escanteios?|cantos|corners?)\b/.test(t)) return "CORNERS";
  if (/\b(cartao|cartoes|cards?|bookings?)\b/.test(t)) return "CARDS";
  if (/\b(faltas?|fouls?)\b/.test(t)) return "FOULS";
  if (/\b(desarmes?|tackles?)\b/.test(t)) return "TACKLES";
  if (/\b(passes?)\b/.test(t)) return "PASSES";
  if (/\b(defesas?|saves?)\b/.test(t)) return "SAVES";
  if (/\bambas\b|\bbtts\b/.test(t)) return "BTTS";
  if (/\bhandicap\b/.test(t)) return "HANDICAP";
  if (/\b(gols?|goals?)\b/.test(t)) return "GOALS";
  return null;
}

const CATEGORY_STAT: Record<MarketCategory, StatKey> = {
  ESCANTEIOS: "CORNERS",
  GOLS: "GOALS",
  CARTOES: "CARDS",
  RESULTADO: "RESULT",
  JOGADORES: "PLAYER_OTHER",
  HANDICAP: "HANDICAP",
  OUTROS: "OTHER",
};

function statOf(sel: SelectionView, text: string): StatKey {
  if (sel.marketCategory === "RESULTADO") return "RESULT";
  if (sel.marketCategory === "HANDICAP") return "HANDICAP";

  const isPlayer = sel.marketCategory === "JOGADORES" || !!sel.playerName;
  const stat = statFromText(text);
  if (isPlayer) {
    if (stat === "GOALS" || (!stat && /\b(marca|marcar|marcador)\b/.test(text))) return "PLAYER_GOALS";
  } else if (stat === "POINTS") {
    // Total de pontos do jogo não pode se misturar com a linha de um jogador.
    return "GAME_POINTS";
  }
  return stat ?? CATEGORY_STAT[sel.marketCategory];
}

// ─── Linha ────────────────────────────────────────────────────────────────────

export type LineDirection = "OVER" | "UNDER" | "EXACT";

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const OVER_WORDS = String.raw`(?:mais de|acima de|\+ de|over|maior que|pelo menos|no minimo|minimo)`;
const UNDER_WORDS = String.raw`(?:menos de|abaixo de|- de|under|menor que|ate|no maximo|maximo)`;
const AT_LEAST = /\b(?:pelo menos|no minimo|minimo)\b/;
/** "15+" (mas não "15+10"). */
const PLUS_SUFFIX = new RegExp(String.raw`(?:^|[^\d.])${NUM} ?\+(?! ?\d)`);
const OVER_NUM = new RegExp(String.raw`(?:\b|^|\s)${OVER_WORDS} ?${NUM}`);
const UNDER_NUM = new RegExp(String.raw`(?:\b|^|\s)${UNDER_WORDS} ?${NUM}`);
const EXACT_NUM = new RegExp(String.raw`\b(?:exatamente|exato) ?${NUM}`);
const PLUS_PREFIX = new RegExp(String.raw`(?:^|\s)\+${NUM}`);
const NUM_BEFORE_STAT = new RegExp(
  String.raw`(?:^|\s)${NUM} (?:pontos?|pts?|rebotes?|rebs?|assistencias?|asts?|pra|gols?|escanteios?|cartoes|cartao|chutes?|finalizac|faltas?|desarmes?|passes|defesas?|roubos?|tocos?|bolas?|cestas?|triplos?)`
);

interface ReadLine {
  direction: LineDirection | null;
  value: number | null;
  /** Valor escrito como "15 ou mais": equivale a mais de 14,5. */
  atLeast: boolean;
}

/** Em "2+ bolas de 3", o 3 é o nome do mercado, não a linha. */
const withoutThreesName = (t: string) =>
  t
    .replace(/\b(cestas?|bolas?|arremessos?|triplos?)( convertid[ao]s)? de (?:3|tres)(?: pontos?)?\b/g, "$1")
    .replace(/\b3-?(?:pts?|ptm|pm)\b/g, "bolas");

function readLine(raw: string): ReadLine {
  const t = withoutThreesName(raw);
  let m = PLUS_SUFFIX.exec(t);
  if (m) return { direction: "OVER", value: Number(m[1]), atLeast: true };
  m = new RegExp(String.raw`${NUM}(?: [a-z]+){0,2} ou mais\b`).exec(t);
  if (m) return { direction: "OVER", value: Number(m[1]), atLeast: true };
  m = OVER_NUM.exec(t);
  if (m) return { direction: "OVER", value: Number(m[1]), atLeast: AT_LEAST.test(m[0]) };
  m = UNDER_NUM.exec(t);
  if (m) return { direction: "UNDER", value: Number(m[1]), atLeast: false };
  m = EXACT_NUM.exec(t);
  if (m) return { direction: "EXACT", value: Number(m[1]), atLeast: false };
  m = PLUS_PREFIX.exec(t);
  if (m) return { direction: "OVER", value: Number(m[1]), atLeast: false };
  m = NUM_BEFORE_STAT.exec(t);

  const direction: LineDirection | null = /\b(mais|over|acima)\b/.test(t)
    ? "OVER"
    : /\b(menos|under|abaixo)\b/.test(t)
      ? "UNDER"
      : null;
  return { direction, value: m ? Number(m[1]) : null, atLeast: false };
}

/** "15 ou mais" e "mais de 14,5" são a mesma linha: guardamos sempre 14,5. */
const toMark = (value: number, atLeast: boolean) =>
  atLeast && Number.isInteger(value) ? value - 0.5 : value;

const fmt = (n: number) => String(n).replace(".", ",");

export interface XRayEntry {
  sel: SelectionView;
  bet: BetView;
  stat: StatKey;
  direction: LineDirection | null;
  /** Linha normalizada ("15+" = 14.5); com sinal no handicap; null sem valor. */
  mark: number | null;
  lineKey: string;
  lineLabel: string;
  playerKey: string | null;
  /** Os dois times do confronto; vazio quando o nome do jogo não permite saber. */
  matchTeams: TeamRef[];
  /** Time apostado, quando foi informado na seleção. */
  team: TeamRef | null;
  /** Confronto + dia. */
  gameKey: string;
  /** Mesma aposta no mesmo jogo, em quantos bilhetes for. */
  pickKey: string;
  /** Odd da perna; em bilhete simples sem odd na perna, a do bilhete. */
  odd: number | null;
  outcome: "hit" | "miss" | null;
}

function lineLabelOf(stat: StatKey, direction: LineDirection | null, mark: number | null, sel: SelectionView) {
  const label = STAT_LABELS[stat];
  if (stat === "OTHER" || stat === "PLAYER_OTHER") {
    if (mark === null) return sel.market.trim() || label;
  }
  if (stat === "BTTS") return /\bnao\b/.test(fold(sel.market)) ? `${label}: Não` : `${label}: Sim`;
  if (mark === null) return label;
  if (stat === "HANDICAP") return `${label} ${mark > 0 ? "+" : ""}${fmt(mark)}`;
  if (direction === "UNDER") return `${label}: menos de ${fmt(mark)}`;
  if (direction === "EXACT") return `${label}: exatamente ${fmt(mark)}`;
  // Só linha terminada em ,5 equivale a "N+"; inteira e asiática (9,25) ficam como foram apostadas.
  return Math.abs(mark % 1) === 0.5 ? `${label} ${Math.ceil(mark)}+` : `${label}: mais de ${fmt(mark)}`;
}

export function toXRayEntry(sel: SelectionView, bet: BetView): XRayEntry {
  const text = fold(sel.market);
  const stat = statOf(sel, text);
  let direction: LineDirection | null = null;
  let mark: number | null = null;

  if (stat === "HANDICAP") {
    const signed = /(?:^|[\s(])([+-]\d+(?:\.\d+)?)/.exec(text);
    mark = sel.lineValue ?? (signed ? Number(signed[1]) : null);
  } else if (stat !== "RESULT" && stat !== "BTTS" && stat !== "DOUBLE_DOUBLE") {
    const read = readLine(text);
    // O campo da linha manda; o texto completa a direção e cobre quando ele falta.
    const value = sel.lineValue ?? read.value;
    if (value !== null && Number.isFinite(value)) {
      // Linha inteira sem direção ("Pontos", linha 15) é lida como 15+.
      direction = read.direction ?? "OVER";
      mark = toMark(value, read.atLeast || read.direction === null);
    } else {
      direction = read.direction;
    }
  }

  const lineLabel = lineLabelOf(stat, direction, mark, sel);
  const lineKey = `${stat}|${fold(lineLabel)}`;
  const playerKey = sel.normalizedPlayerName || normalizeEntityName(sel.playerName) || null;
  const basketball =
    BASKETBALL_STATS.has(stat) || /basq|basket|nba/i.test(`${sel.sport} ${sel.league ?? ""}`) || isNbaMatch(sel);
  const matchTeams = teamsOfMatch(sel, basketball);
  const team = teamRef(sel.teamName, basketball);
  const gameKey = gameKeyOf(sel.matchName, matchTeams, sel.createdAt);
  // Sem jogador, o texto do mercado separa apostas diferentes que caem na mesma linha ("Resultado").
  const who = playerKey ?? `${team?.key ?? ""}|${text}`;
  return {
    sel,
    bet,
    stat,
    direction,
    mark,
    lineKey,
    lineLabel,
    playerKey,
    matchTeams,
    team,
    gameKey,
    pickKey: `${gameKey}|${who}|${lineKey}`,
    odd: sel.odd ?? (bet.selections.length === 1 ? bet.totalOdd : null),
    outcome: selectionOutcome(sel.status),
  };
}

export const toXRayEntries = (bets: BetView[]): XRayEntry[] =>
  bets.flatMap((bet) => bet.selections.map((sel) => toXRayEntry(sel, bet)));

// ─── Busca por linha ──────────────────────────────────────────────────────────

export type LineMatchMode = "EXACT" | "GTE" | "LTE";

export interface LineQuery {
  stat: StatKey | null;
  direction: LineDirection | null;
  min: number | null;
  /** Preenchido só em faixa ("10-20"). */
  max: number | null;
  /** Sinal digitado ("-1.5"): diferencia handicaps. */
  signed: boolean;
}

/**
 * Entende "15", "15+", "15+ pontos", "mais de 14,5 pts", "menos de 8.5 escanteios",
 * "-1.5" e faixas como "10-20". Retorna null se não houver valor nem mercado.
 */
export function parseLineQuery(raw: string): LineQuery | null {
  const t = fold(raw);
  if (!t) return null;
  const stat = statFromText(t);

  const range = new RegExp(String.raw`(?:^|\s)${NUM} ?(?:-|a|ate) ?${NUM}(?:\s|$)`).exec(t);
  if (range) {
    const [a, b] = [Number(range[1]), Number(range[2])];
    return { stat, direction: null, min: Math.min(a, b), max: Math.max(a, b), signed: false };
  }

  const signed = /^([+-]\d+(?:\.\d+)?)(?:\s|$)/.exec(t);
  if (signed) {
    return {
      stat,
      direction: null,
      min: Number(signed[1]),
      max: null,
      signed: true,
    };
  }

  const read = readLine(t);
  const loose = read.value ?? (stat === "THREES" ? null : Number(new RegExp(NUM).exec(t)?.[1] ?? NaN));
  const value = loose !== null && Number.isFinite(loose) ? loose : null;
  if (value === null && !stat) return null;
  return { stat, direction: read.direction, min: value, max: null, signed: false };
}

/** Na busca por texto, "pontos" e "gols" valem tanto para jogador quanto para time/jogo. */
const TEXT_ALIASES: Partial<Record<StatKey, StatKey>> = { POINTS: "GAME_POINTS", GOALS: "PLAYER_GOALS" };

/** Texto curto só com o valor ("15+", "menos de 8,5", "10-20"), sem o mercado. */
export function formatLineValue(query: LineQuery): string {
  if (query.min === null) return "";
  if (query.max !== null) return `${fmt(query.min)}-${fmt(query.max)}`;
  if (query.signed) return `${query.min > 0 ? "+" : ""}${fmt(query.min)}`;
  if (query.direction === "UNDER") return `menos de ${fmt(query.min)}`;
  if (query.direction === "EXACT") return `exatamente ${fmt(query.min)}`;
  if (query.direction === "OVER") return Number.isInteger(query.min) ? `${query.min}+` : `mais de ${fmt(query.min)}`;
  return fmt(query.min);
}

/** `ignoreValue` mantém só o mercado: é o que a comparação entre linhas usa. */
export function matchesLine(
  entry: XRayEntry,
  query: LineQuery,
  mode: LineMatchMode,
  ignoreValue = false
): boolean {
  if (query.stat && entry.stat !== query.stat && TEXT_ALIASES[query.stat] !== entry.stat) return false;
  if (ignoreValue || query.min === null) {
    return ignoreValue || !query.direction || entry.direction === query.direction;
  }
  if (entry.mark === null) return false;
  if (query.direction && entry.stat !== "HANDICAP" && entry.direction !== query.direction) return false;

  const useSign = query.signed && entry.stat === "HANDICAP";
  const mark = useSign ? entry.mark : Math.abs(entry.mark);
  const value = useSign ? query.min : Math.abs(query.min);
  // 15 inteiro cobre 14,5 (15+) e a própria linha 15.
  const low = !useSign && Number.isInteger(value) ? value - 0.5 : value;

  if (query.max !== null) return mark >= low && mark <= query.max;
  if (mode === "GTE") return mark >= low;
  if (mode === "LTE") return mark <= value;
  return mark === value || mark === low;
}

// ─── Jogada única ─────────────────────────────────────────────────────────────

/** A mesma linha do mesmo jogador (ou time) em um jogo, junto de todos os bilhetes em que entrou. */
export interface XRayPick {
  key: string;
  gameKey: string;
  entries: XRayEntry[];
  tickets: number;
  outcome: "hit" | "miss" | null;
  /** Marcada como acerto em um bilhete e erro em outro: fica fora da taxa. */
  conflict: boolean;
}

export function uniquePicks(entries: XRayEntry[]): XRayPick[] {
  const map = new Map<string, XRayEntry[]>();
  for (const e of entries) {
    const list = map.get(e.pickKey);
    if (list) list.push(e);
    else map.set(e.pickKey, [e]);
  }
  return Array.from(map, ([key, items]) => {
    const hit = items.some((e) => e.outcome === "hit");
    const miss = items.some((e) => e.outcome === "miss");
    return {
      key,
      gameKey: items[0].gameKey,
      entries: items,
      tickets: new Set(items.map((e) => e.bet.id)).size,
      outcome: hit === miss ? null : hit ? ("hit" as const) : ("miss" as const),
      conflict: hit && miss,
    };
  });
}

/** "Fez 8+ pontos neste jogo"; linhas sem "N+" usam o nome da linha. */
export function pickSentence({ entries, outcome, conflict }: XRayPick): string {
  const [{ stat, direction, mark, playerKey, lineLabel }] = entries;
  if (conflict) return `${lineLabel}: resultado diferente entre os bilhetes`;
  if (outcome === null) return `${lineLabel}: sem resultado`;
  const hit = outcome === "hit";
  if (playerKey && direction === "OVER" && mark !== null && Math.abs(mark % 1) === 0.5) {
    const label = STAT_LABELS[stat];
    const name = label.includes("+") ? label : label.charAt(0).toLowerCase() + label.slice(1);
    return `${hit ? "Fez" : "Não fez"} ${Math.ceil(mark)}+ ${name} neste jogo`;
  }
  return `${lineLabel}: ${hit ? "bateu" : "não bateu"} neste jogo`;
}

// ─── Agregação ────────────────────────────────────────────────────────────────

export interface XRayStats {
  /** Seleções somando todos os bilhetes (exposição). */
  entries: number;
  /** Jogadas únicas: a mesma linha no mesmo jogo conta uma vez. */
  picks: number;
  /** Jogos únicos. */
  games: number;
  /** Acertos e erros por jogada única. */
  hits: number;
  misses: number;
  /** Acertos e erros contando cada bilhete. */
  ticketHits: number;
  ticketMisses: number;
  /** Jogadas únicas anuladas, pendentes ou com resultado divergente: fora da taxa. */
  neutral: number;
  /** null quando nada foi liquidado (evita divisão por zero). */
  rate: number | null;
  tickets: number;
  /** Lucro dos bilhetes liquidados, cada bilhete contado uma vez. */
  profit: number;
  /** Lucro ÷ valor apostado (sem VOID); null sem volume. */
  roi: number | null;
  /** Lucro médio por bilhete liquidado (sem VOID); null sem bilhete. */
  avgProfit: number | null;
}

export function summarize(entries: XRayEntry[]): XRayStats {
  const picks = uniquePicks(entries);
  const hits = picks.filter((p) => p.outcome === "hit").length;
  const misses = picks.filter((p) => p.outcome === "miss").length;
  const bets = new Map(entries.map((e) => [e.bet.id, e.bet]));
  let profit = 0;
  let staked = 0;
  let paidTickets = 0;
  for (const bet of bets.values()) {
    if (bet.status === "PENDING") continue;
    profit += bet.profit;
    if (bet.status === "VOID") continue;
    staked += bet.stake;
    paidTickets += 1;
  }
  const settled = hits + misses;
  return {
    entries: entries.length,
    picks: picks.length,
    games: new Set(picks.map((p) => p.gameKey)).size,
    hits,
    misses,
    ticketHits: entries.filter((e) => e.outcome === "hit").length,
    ticketMisses: entries.filter((e) => e.outcome === "miss").length,
    neutral: picks.length - settled,
    rate: settled > 0 ? (hits / settled) * 100 : null,
    tickets: bets.size,
    profit: Math.round(profit * 100) / 100,
    roi: staked > 0 ? (profit / staked) * 100 : null,
    avgProfit: paidTickets > 0 ? profit / paidTickets : null,
  };
}

export interface XRayGroup extends XRayStats {
  key: string;
  label: string;
  items: XRayEntry[];
}

function groupBy(
  entries: XRayEntry[],
  keyOf: (e: XRayEntry) => string | null,
  labelOf: (e: XRayEntry) => string
): XRayGroup[] {
  const map = new Map<string, XRayEntry[]>();
  for (const e of entries) {
    const key = keyOf(e);
    if (!key) continue;
    const list = map.get(key);
    if (list) list.push(e);
    else map.set(key, [e]);
  }
  return Array.from(map, ([key, items]) => ({ key, label: labelOf(items[0]), items, ...summarize(items) }));
}

export const groupByLine = (entries: XRayEntry[]) => groupBy(entries, (e) => e.lineKey, (e) => e.lineLabel);
export const groupByStat = (entries: XRayEntry[]) => groupBy(entries, (e) => e.stat, (e) => STAT_LABELS[e.stat]);
/** Seleções sem jogador ficam de fora (o painel avisa quantas são). */
export const groupByPlayer = (entries: XRayEntry[]) =>
  groupBy(entries, (e) => e.playerKey, (e) => e.sel.playerName?.trim() || e.playerKey || "");

// ─── Times ────────────────────────────────────────────────────────────────────

export interface TeamIndex {
  /** Time de cada jogador, quando dá para afirmar. */
  ofPlayer: Map<string, TeamRef>;
  /** Times da seleção; jogador sem time confirmado fica nos dois do confronto. */
  teamsOf: (entry: XRayEntry) => TeamRef[];
}

/**
 * A aposta em jogador não guarda o time dele. Ordem: time escrito em alguma
 * seleção, único time em comum entre confrontos diferentes e, por fim, o elenco
 * já em cache, desde que o time esteja em algum jogo apostado.
 */
export function indexTeams(entries: XRayEntry[], roster: Record<string, string> = {}): TeamIndex {
  const byPlayer = new Map<string, XRayEntry[]>();
  for (const e of entries) {
    if (!e.playerKey) continue;
    const list = byPlayer.get(e.playerKey);
    if (list) list.push(e);
    else byPlayer.set(e.playerKey, [e]);
  }

  const ofPlayer = new Map<string, TeamRef>();
  for (const [player, items] of byPlayer) {
    const matchups = new Map<string, TeamRef[]>();
    for (const { matchTeams } of items) {
      if (matchTeams.length === 2) matchups.set(matchTeams.map((t) => t.key).sort().join("|"), matchTeams);
    }
    const games = Array.from(matchups.values());
    const common = (games[0] ?? []).filter((t) => games.every((g) => g.some((o) => o.key === t.key)));
    const rosterKeys = [true, false].map((basketball) => teamRef(roster[player], basketball)?.key);
    const team =
      items.find((e) => e.team)?.team ??
      (games.length > 1 && common.length === 1 ? common[0] : undefined) ??
      games.flat().find((t) => rosterKeys.includes(t.key));
    if (team) ofPlayer.set(player, team);
  }

  return {
    ofPlayer,
    teamsOf: (e) => {
      const team = e.playerKey ? e.team ?? ofPlayer.get(e.playerKey) : e.team;
      return team ? [team] : e.matchTeams;
    },
  };
}

export interface XRayTeam extends XRayGroup {
  players: (XRayGroup & { confirmed: boolean })[];
  /** Apostas no time ou no jogo, sem jogador. */
  ownItems: XRayEntry[];
}

/** Times → jogadores → bilhetes. Aposta no jogo (gols, escanteios) entra nos dois times. */
export function groupByTeam(entries: XRayEntry[], index: TeamIndex): XRayTeam[] {
  const map = new Map<string, { label: string; items: XRayEntry[] }>();
  for (const e of entries) {
    for (const team of index.teamsOf(e)) {
      const group = map.get(team.key);
      if (group) group.items.push(e);
      else map.set(team.key, { label: team.label, items: [e] });
    }
  }
  return Array.from(map, ([key, { label, items }]) => ({
    key,
    label,
    items,
    ...summarize(items),
    players: sortGroups(groupByPlayer(items), "ENTRIES").map((p) => ({
      ...p,
      confirmed: index.ofPlayer.get(p.key)?.key === key,
    })),
    ownItems: items.filter((e) => !e.playerKey),
  }));
}

// ─── Ordenação ────────────────────────────────────────────────────────────────

export const SORT_LABELS = {
  RATE_DESC: "Maior assertividade (%)",
  MISSES: "Mais erros",
  RATE_ASC: "Menor taxa / não batendo",
  LOSS: "Maior prejuízo",
  HITS: "Mais acertos",
  PROFIT: "Maior retorno",
  ENTRIES: "Mais apostados",
} as const;

export type XRaySort = keyof typeof SORT_LABELS;

/** Grupos sem nada liquidado vão para o fim nas ordenações por taxa. */
export function sortGroups<T extends XRayGroup>(groups: T[], sort: XRaySort): T[] {
  const byRate = (a: XRayGroup, b: XRayGroup, dir: 1 | -1) => {
    if (a.rate === null || b.rate === null) return a.rate === b.rate ? 0 : a.rate === null ? 1 : -1;
    return (a.rate - b.rate) * dir;
  };
  const compare: Record<XRaySort, (a: XRayGroup, b: XRayGroup) => number> = {
    RATE_DESC: (a, b) => byRate(a, b, -1) || b.hits - a.hits,
    RATE_ASC: (a, b) => byRate(a, b, 1) || b.misses - a.misses,
    MISSES: (a, b) => b.misses - a.misses || byRate(a, b, 1),
    HITS: (a, b) => b.hits - a.hits || byRate(a, b, -1),
    LOSS: (a, b) => a.profit - b.profit || b.misses - a.misses,
    PROFIT: (a, b) => b.profit - a.profit || b.hits - a.hits,
    ENTRIES: (a, b) => b.entries - a.entries || byRate(a, b, -1),
  };
  return [...groups].sort(
    (a, b) => compare[sort](a, b) || b.entries - a.entries || a.label.localeCompare(b.label, "pt-BR")
  );
}

// ─── Estilo do jogador e médias ───────────────────────────────────────────────

/** Com menos jogadas únicas liquidadas que isso, a taxa aparece com aviso e perde prioridade nos destaques. */
export const SMALL_SAMPLE = 5;

export const settledOf = (stats: XRayStats) => stats.hits + stats.misses;
export const isSmallSample = (stats: XRayStats) => settledOf(stats) < SMALL_SAMPLE;
export const isBeating = (rate: number | null) => rate !== null && rate >= 50;

/** Valor médio das linhas ("15+" conta como 14,5); null quando nenhuma tem valor. */
export function averageMark(entries: XRayEntry[]): number | null {
  const marks = uniquePicks(entries).flatMap(({ entries: [{ mark }] }) => (mark === null ? [] : [mark]));
  return marks.length > 0 ? marks.reduce((sum, mark) => sum + mark, 0) / marks.length : null;
}

export interface PlayerStyle {
  /** Mercados do jogador, do mais para o menos apostado. */
  stats: XRayGroup[];
  /** Mercado(s) com mais jogadas únicas; mais de um quando há empate. */
  leaders: XRayGroup[];
  /** Fatia das jogadas únicas que está em cada mercado líder (%). */
  share: number;
}

/** Estilo = onde estão as apostas do usuário naquele jogador, não a estatística real dele em quadra. */
export function playerStyle(items: XRayEntry[]): PlayerStyle {
  const stats = sortGroups(groupByStat(items), "ENTRIES").sort((a, b) => b.picks - a.picks);
  const top = stats[0]?.picks ?? 0;
  const total = stats.reduce((sum, g) => sum + g.picks, 0);
  return {
    stats,
    leaders: stats.filter((g) => g.picks === top),
    share: total > 0 ? (top / total) * 100 : 0,
  };
}

/** "Quem mais acerta", "quem mais erra" e "quem não bate"; amostra pequena só depois das confiáveis. */
export function highlightPlayers(players: XRayGroup[], kind: "BEST" | "MISSES" | "COLD"): XRayGroup[] {
  if (kind === "MISSES") return sortGroups(players.filter((p) => p.misses > 0), "MISSES");
  const beating = kind === "BEST";
  const ranked = sortGroups(
    players.filter((p) => p.rate !== null && isBeating(p.rate) === beating),
    beating ? "RATE_DESC" : "RATE_ASC"
  );
  return [...ranked.filter((p) => !isSmallSample(p)), ...ranked.filter(isSmallSample)];
}

export interface PlayerAverage extends XRayStats {
  players: XRayGroup[];
  avgMark: number | null;
  /** Só há com o que comparar quando dois ou mais jogadores têm resultado. */
  comparable: boolean;
}

export interface StatAverage extends PlayerAverage {
  stat: StatKey;
}

export interface PlayerAverages {
  overall: PlayerAverage;
  /** Do mercado mais apostado para o menos. */
  stats: StatAverage[];
}

function averageOf(entries: XRayEntry[]): PlayerAverage {
  const players = groupByPlayer(entries);
  return {
    ...summarize(entries),
    players,
    avgMark: averageMark(entries),
    comparable: players.filter((p) => p.rate !== null).length > 1,
  };
}

/** Médias das apostas em jogadores, no geral e por mercado (seleções de time ou jogo não entram). */
export function playerAverages(entries: XRayEntry[]): PlayerAverages {
  const withPlayer = entries.filter((e) => e.playerKey);
  return {
    overall: averageOf(withPlayer),
    stats: sortGroups(groupByStat(withPlayer), "ENTRIES").map((g) => ({
      stat: g.items[0].stat,
      ...averageOf(g.items),
    })),
  };
}

/** Diferença para a média em pontos percentuais; null quando a comparação não faz sentido. */
export const rateDelta = (stats: XRayStats, average: PlayerAverage | undefined): number | null =>
  average?.comparable && stats.rate !== null && average.rate !== null ? stats.rate - average.rate : null;

export type OutcomeFilter = "ALL" | "HIT" | "MISS";

export const matchesOutcome = (outcome: XRayEntry["outcome"], filter: OutcomeFilter) =>
  filter === "ALL" || outcome === (filter === "HIT" ? "hit" : "miss");

/** Retorno do bilhete; pendente ainda não tem. */
export const ticketReturn = (bet: { status: BetStatus; returnAmount: number }) =>
  bet.status === "PENDING" ? null : bet.returnAmount;

/** Texto de busca que reencontra a linha da seleção ("15+", "menos de 8,5", "-1,5"); vazio sem valor. */
export function lineQueryOf({ stat, direction, mark }: XRayEntry): string {
  if (mark === null) return "";
  const atLeast = direction !== "UNDER" && direction !== "EXACT" && Math.abs(mark % 1) === 0.5;
  return formatLineValue({
    stat: null,
    direction,
    min: stat !== "HANDICAP" && atLeast ? Math.ceil(mark) : mark,
    max: null,
    signed: stat === "HANDICAP",
  });
}
