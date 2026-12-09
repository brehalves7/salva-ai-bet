import type { MatchDetail, MatchSummary } from "@/lib/sports-providers/service";
import type { MatchStatus, NormalizedPlayerStat, Sport } from "@/lib/sports-providers/types";

export const SPORT_LABELS: Record<Sport, string> = { FOOTBALL: "Futebol", NBA: "NBA" };

/** Valor gravado em `BetSelection.sport` (mesmo padrão "Futebol" já usado no app). */
export const SELECTION_SPORT: Record<Sport, string> = { FOOTBALL: "Futebol", NBA: "Basquete" };

export const MATCH_STATUS_LABELS: Record<MatchStatus, string> = {
  SCHEDULED: "Agendado",
  LIVE: "Ao vivo",
  FINISHED: "Encerrado",
};

export const PLAYER_STATUS_LABELS: Record<NormalizedPlayerStat["status"], string> = {
  AVAILABLE: "Disponível",
  DOUBTFUL: "Dúvida",
  INJURED: "Lesionado",
  UNKNOWN: "Sem info",
};

const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

export const formatKickoff = (iso: string) => timeFormatter.format(new Date(iso));

export function formatStat(value: number | null | undefined, decimals = 1) {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("pt-BR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Data de hoje (YYYY-MM-DD) no fuso de Brasília, no navegador. */
export function todayBrazil() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function shiftDay(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function formatDayLabel(date: string) {
  const today = todayBrazil();
  if (date === today) return "Hoje";
  if (date === shiftDay(today, 1)) return "Amanhã";
  if (date === shiftDay(today, -1)) return "Ontem";
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  });
}

const detailCache = new Map<string, Promise<MatchDetail>>();

/** Busca (uma vez por sessão do navegador) o detalhe do jogo: médias + jogadores. */
export function fetchMatchDetail(id: string): Promise<MatchDetail> {
  const cached = detailCache.get(id);
  if (cached) return cached;
  const promise = fetch(`/api/sports/matches/${id}`)
    .then(async (res) => {
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.match) throw new Error(body?.error ?? "Não foi possível carregar o jogo.");
      return body.match as MatchDetail;
    })
    .catch((err) => {
      detailCache.delete(id);
      throw err;
    });
  detailCache.set(id, promise);
  return promise;
}

export type { MatchDetail, MatchSummary };
