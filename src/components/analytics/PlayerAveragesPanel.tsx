"use client";

import { ChartNoAxesColumn } from "lucide-react";
import { HitsMisses, ProfitCell, RateBar, SampleNote } from "@/components/analytics/GroupStats";
import {
  highlightPlayers,
  STAT_LABELS,
  type PlayerAverages,
  type StatKey,
  type XRayGroup,
} from "@/lib/analytics/xray";
import { cn, formatBRL, formatPercent } from "@/lib/utils";

const decimal = (value: number) => value.toFixed(1).replace(".", ",");

function Average({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-zinc-500">{label}</dt>
      <dd className={cn("text-base font-bold tabular-nums text-zinc-100", className)}>{value}</dd>
    </div>
  );
}

function Leader({
  label,
  player,
  value,
  tone = "text-zinc-200",
  active,
  onPick,
}: {
  label: string;
  player: XRayGroup | undefined;
  value: string;
  tone?: string;
  active: boolean;
  onPick: (key: string) => void;
}) {
  return (
    <div className="min-w-0 text-xs">
      <p className="text-[11px] text-zinc-500">{label}</p>
      {player ? (
        <button
          type="button"
          aria-pressed={active}
          onClick={() => onPick(player.key)}
          className={cn(
            "max-w-full cursor-pointer break-words text-left font-medium hover:text-white",
            active ? "text-emerald-400" : "text-zinc-200"
          )}
        >
          {player.label} <span className={cn("font-semibold tabular-nums", tone)}>{value}</span>{" "}
          <SampleNote stats={player} />
        </button>
      ) : (
        <p className="text-zinc-500">ninguém</p>
      )}
    </div>
  );
}

/**
 * Médias das apostas em jogadores por mercado (pontos, rebotes, PRA...) e quem
 * puxa cada uma. São a referência do "acima/abaixo da média" do ranking.
 */
export function PlayerAveragesPanel({
  averages,
  activePlayer,
  activeStat,
  onPickPlayer,
  onPickStat,
}: {
  averages: PlayerAverages;
  activePlayer: string;
  activeStat: StatKey | null;
  onPickPlayer: (key: string) => void;
  /** Filtra o Raio-X pelo mercado; o segundo toque desfaz. */
  onPickStat: (stat: StatKey) => void;
}) {
  const { overall, stats } = averages;
  if (overall.entries === 0) return null;

  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
      <div className="space-y-4 border-b border-zinc-800 p-5">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-50">
            <ChartNoAxesColumn className="h-4 w-4 shrink-0 text-emerald-400" />
            Jogadores por mercado
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Calculado só com as suas apostas, não com as estatísticas oficiais dos jogadores. A mesma linha no mesmo jogo conta uma vez, mesmo em vários bilhetes. Escolher um jogador ou
            buscar um nome não muda as médias. Na linha média, 15+ conta como 14,5. Toque em um
            mercado para filtrar.
          </p>
        </div>
        <dl className="grid grid-cols-3 gap-4">
          <Average label="Jogadores" value={String(overall.players.length)} />
          <Average
            label="Média de acerto"
            value={overall.rate === null ? "—" : formatPercent(overall.rate)}
          />
          <Average
            label="Média por bilhete"
            value={overall.avgProfit === null ? "—" : formatBRL(overall.avgProfit, { showSign: true })}
            className={
              !overall.avgProfit ? undefined : overall.avgProfit > 0 ? "text-emerald-400" : "text-red-400"
            }
          />
        </dl>
      </div>

      <ul className="divide-y divide-zinc-800/70">
        {stats.map((group) => {
          const volume = [...group.players].sort((a, b) => b.tickets - a.tickets)[0];
          const best = highlightPlayers(group.players, "BEST")[0];
          const cold = highlightPlayers(group.players, "COLD")[0];
          return (
            <li key={group.stat} className="space-y-3 px-5 py-4">
              <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_8rem_6.5rem]">
                <div className="min-w-0">
                  <button
                    type="button"
                    aria-pressed={activeStat === group.stat}
                    onClick={() => onPickStat(group.stat)}
                    className={cn(
                      "cursor-pointer break-words text-left text-sm font-semibold underline decoration-zinc-700 underline-offset-4 hover:decoration-emerald-400",
                      activeStat === group.stat ? "text-emerald-400" : "text-zinc-100"
                    )}
                  >
                    {STAT_LABELS[group.stat]}
                  </button>
                  <p className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs tabular-nums text-zinc-400">
                    <span>
                      {group.players.length} {group.players.length === 1 ? "jogador" : "jogadores"}
                    </span>
                    {group.avgMark !== null && <span>linha média {decimal(group.avgMark)}</span>}
                    <HitsMisses stats={group} />
                    <SampleNote stats={group} />
                  </p>
                </div>
                <RateBar stats={group} />
                <div className="col-span-2 sm:col-span-1 sm:text-right">
                  <ProfitCell stats={group} />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-3">
                <Leader
                  label="Mais apostado"
                  player={volume}
                  value={volume ? `${volume.tickets} ${volume.tickets === 1 ? "bilhete" : "bilhetes"}` : ""}
                  active={volume?.key === activePlayer}
                  onPick={onPickPlayer}
                />
                <Leader
                  label="Mais acerta"
                  player={best}
                  value={formatPercent(best?.rate ?? 0)}
                  tone="text-emerald-400"
                  active={best?.key === activePlayer}
                  onPick={onPickPlayer}
                />
                <Leader
                  label="Não bate"
                  player={cold}
                  value={formatPercent(cold?.rate ?? 0)}
                  tone="text-red-400"
                  active={cold?.key === activePlayer}
                  onPick={onPickPlayer}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
