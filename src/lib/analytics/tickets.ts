import { ticketOutcome } from "@/lib/metrics";
import type { BetView } from "@/lib/view-types";
import { groupByStat, type XRayEntry, type XRayGroup } from "@/lib/analytics/xray";

/**
 * Bilhetes do Raio-X (simples e múltiplos): situação, odds e quantas pernas
 * bateram mesmo quando o bilhete perdeu. Puro, client-safe; lê só as apostas do
 * usuário já carregadas pelo servidor. Aqui cada bilhete conta as suas pernas;
 * a contagem sem repetição fica em `uniquePicks`.
 */

export interface TicketGame {
  name: string;
  legs: XRayEntry[];
}

export interface XRayTicket {
  bet: BetView;
  /** Dupla, tripla, múltipla ou criar aposta. */
  multiple: boolean;
  /** false = sem pernas gravadas, ou múltiplo com uma perna só. */
  detailed: boolean;
  games: TicketGame[];
  /** Jogadores diferentes no bilhete. */
  players: number;
  hits: number;
  misses: number;
  voids: number;
  pending: number;
  /** Mesma regra financeira do painel; null = pendente ou anulado. */
  outcome: "hit" | "miss" | null;
}

/**
 * Agrupa as pernas de cada bilhete; `entries` vem sem filtro para o placar ser
 * do bilhete inteiro. Múltipla sem pernas discriminadas continua na lista e no
 * resultado em R$, mas fica sem placar: "0 de 1" seria um acerto parcial falso.
 */
export function toTickets(bets: BetView[], entries: XRayEntry[]): XRayTicket[] {
  const byBet = new Map<string, XRayEntry[]>();
  for (const entry of entries) {
    const legs = byBet.get(entry.bet.id);
    if (legs) legs.push(entry);
    else byBet.set(entry.bet.id, [entry]);
  }

  return bets.map((bet) => {
    const legs = byBet.get(bet.id) ?? [];
    const multiple = bet.type !== "SIMPLES" || legs.length > 1;
    const detailed = legs.length > (multiple ? 1 : 0);
    const games = new Map<string, TicketGame>();
    for (const leg of legs) {
      const game = games.get(leg.gameKey);
      if (game) game.legs.push(leg);
      else games.set(leg.gameKey, { name: leg.sel.matchName.trim(), legs: [leg] });
    }
    const scored = detailed ? legs : [];
    const hits = scored.filter((l) => l.outcome === "hit").length;
    const misses = scored.filter((l) => l.outcome === "miss").length;
    const voids = scored.filter((l) => l.sel.status === "VOID").length;
    return {
      bet,
      multiple,
      detailed,
      games: Array.from(games.values()),
      players: new Set(legs.flatMap((l) => (l.playerKey ? [l.playerKey] : []))).size,
      hits,
      misses,
      voids,
      pending: scored.length - hits - misses - voids,
      outcome: ticketOutcome(bet),
    };
  });
}

/** Perdido, mas com pelo menos uma perna certa. */
export const isPartial = (t: XRayTicket) => t.outcome === "miss" && t.hits > 0;

export type MissBucket = "ONE" | "TWO" | "MORE" | "NONE";

/** NONE = perdido sem pernas discriminadas ou sem nenhuma marcada como erro. */
export const missBucket = (t: XRayTicket): MissBucket =>
  t.misses === 0 ? "NONE" : t.misses === 1 ? "ONE" : t.misses === 2 ? "TWO" : "MORE";

export interface TicketsSummary {
  total: number;
  won: number;
  lost: number;
  /** Parte dos perdidos. */
  partial: number;
  /** Pendentes e anulados. */
  open: number;
  hits: number;
  misses: number;
  /** Acerto por perna (%); null sem perna liquidada. */
  legRate: number | null;
  /** Bilhetes ganhos entre os liquidados (%); null sem bilhete liquidado. */
  ticketRate: number | null;
  /** Perdidos com mais de uma perna: base de `buckets` e `breakers`. */
  lostMultiples: number;
  profit: number;
  roi: number | null;
  buckets: Record<MissBucket, number>;
  /** Mercados das pernas erradas nos bilhetes perdidos, do que mais derruba para o que menos. */
  breakers: XRayGroup[];
}

export function summarizeTickets(tickets: XRayTicket[]): TicketsSummary {
  const sum = (list: XRayTicket[], of: (t: XRayTicket) => number) =>
    list.reduce((total, t) => total + of(t), 0);
  const closed = tickets.filter((t) => t.outcome !== null);
  const lostTickets = closed.filter((t) => t.outcome === "miss");
  const won = closed.length - lostTickets.length;

  const hits = sum(tickets, (t) => t.hits);
  const misses = sum(tickets, (t) => t.misses);
  const lostMultiples = lostTickets.filter((t) => t.multiple);
  const profit = sum(closed, (t) => t.bet.profit);
  const staked = sum(closed, (t) => t.bet.stake);

  const buckets: Record<MissBucket, number> = { ONE: 0, TWO: 0, MORE: 0, NONE: 0 };
  for (const t of lostMultiples) buckets[missBucket(t)] += 1;

  return {
    total: tickets.length,
    won,
    lost: lostTickets.length,
    partial: tickets.filter(isPartial).length,
    open: tickets.length - closed.length,
    hits,
    misses,
    legRate: hits + misses > 0 ? (hits / (hits + misses)) * 100 : null,
    ticketRate: closed.length > 0 ? (won / closed.length) * 100 : null,
    lostMultiples: lostMultiples.length,
    profit: Math.round(profit * 100) / 100,
    roi: staked > 0 ? (profit / staked) * 100 : null,
    buckets,
    // Uma perna errada derruba cada bilhete em que entrou: aqui a repetição conta.
    breakers: groupByStat(
      lostMultiples.filter((t) => t.detailed).flatMap((t) => t.games.flatMap((g) => g.legs))
    )
      .filter((g) => g.ticketMisses > 0)
      .sort((a, b) => b.ticketMisses - a.ticketMisses || a.ticketHits - b.ticketHits),
  };
}
