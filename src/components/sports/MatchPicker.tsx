"use client";

import { useEffect, useState } from "react";
import { CalendarSearch, Loader2, Search, X } from "lucide-react";
import { inputClass } from "@/components/bets/Modal";
import type { Sport } from "@/lib/sports-providers/types";
import {
  MATCH_STATUS_LABELS,
  SPORT_LABELS,
  formatDayLabel,
  formatKickoff,
  shiftDay,
  todayBrazil,
  type MatchSummary,
} from "@/lib/sports-ui";
import { cn } from "@/lib/utils";

/**
 * "Puxar jogo da agenda (Futebol / NBA)": lista a agenda em cache
 * (`GET /api/sports/matches`) e devolve o jogo escolhido. Digitar o jogo à mão
 * continua sempre disponível no formulário.
 */
export function MatchPicker({
  onPick,
  onClose,
}: {
  onPick: (match: MatchSummary) => void;
  onClose: () => void;
}) {
  const [sport, setSport] = useState<Sport>("FOOTBALL");
  const [date, setDate] = useState(todayBrazil);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const requestKey = `${sport}|${date}|${debounced}`;
  const [result, setResult] = useState<{
    key: string;
    matches: MatchSummary[];
    isMock: boolean;
    error: string | null;
  } | null>(null);
  const loading = result?.key !== requestKey;
  const matches = loading ? null : result.matches;
  const error = loading ? null : result.error;
  const isMock = result?.isMock ?? false;

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ sport, date });
    if (debounced) params.set("search", debounced);
    const key = `${sport}|${date}|${debounced}`;
    fetch(`/api/sports/matches?${params}`, { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error ?? "Não foi possível carregar a agenda.");
        setResult({
          key,
          matches: body.matches as MatchSummary[],
          isMock: Boolean(body.sources?.[0]?.isMock),
          error: null,
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setResult({
          key,
          matches: [],
          isMock: false,
          error: err instanceof Error ? err.message : "Falha de conexão.",
        });
      });
    return () => controller.abort();
  }, [sport, date, debounced]);

  const today = todayBrazil();
  const days = [shiftDay(today, -1), today, shiftDay(today, 1), shiftDay(today, 2)];

  return (
    <div className="mt-2 rounded-xl border border-emerald-500/30 bg-zinc-950/80 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
          <CalendarSearch className="h-3.5 w-3.5 text-emerald-400" />
          Puxar jogo da agenda
          {isMock && (
            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-amber-400">
              DEMO
            </span>
          )}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar agenda"
          className="rounded-md p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
          {(["FOOTBALL", "NBA"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSport(s)}
              className={cn(
                "rounded px-2 py-1 font-semibold transition-colors cursor-pointer",
                sport === s ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-300"
              )}
            >
              {SPORT_LABELS[s]}
            </button>
          ))}
        </div>
        <div className="flex rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-[11px]">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDate(d)}
              className={cn(
                "rounded px-2 py-1 font-semibold capitalize transition-colors cursor-pointer",
                date === d ? "bg-zinc-800 text-zinc-100" : "text-zinc-500 hover:text-zinc-300"
              )}
            >
              {formatDayLabel(d)}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mt-2">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-600" />
        <input
          className={cn(inputClass, "pl-8 text-xs")}
          placeholder="Buscar time ou liga"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="mt-2 max-h-56 space-y-1 overflow-y-auto">
        {loading && (
          <p className="flex items-center gap-2 px-1 py-3 text-xs text-zinc-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Carregando agenda…
          </p>
        )}
        {!loading && error && <p className="px-1 py-3 text-xs text-red-400">{error}</p>}
        {!loading && !error && matches?.length === 0 && (
          <p className="px-1 py-3 text-xs text-zinc-500">
            Nenhum jogo encontrado. Digite o jogo manualmente no campo acima.
          </p>
        )}
        {!loading &&
          matches?.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onPick(m)}
              className="flex w-full items-center gap-3 rounded-lg border border-transparent px-2 py-1.5 text-left transition-colors hover:border-zinc-800 hover:bg-zinc-900 cursor-pointer"
            >
              <span className="w-11 shrink-0 font-mono text-xs text-zinc-400 tabular-nums">
                {formatKickoff(m.startsAt)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-semibold text-zinc-100">{m.matchName}</span>
                <span className="block truncate text-[10px] text-zinc-500">{m.leagueName}</span>
              </span>
              {m.status !== "SCHEDULED" && (
                <span
                  className={cn(
                    "shrink-0 text-[10px] font-semibold tabular-nums",
                    m.status === "LIVE" ? "text-amber-400" : "text-zinc-500"
                  )}
                >
                  {m.homeScore ?? "-"}–{m.awayScore ?? "-"} · {MATCH_STATUS_LABELS[m.status]}
                </span>
              )}
            </button>
          ))}
      </div>
    </div>
  );
}
