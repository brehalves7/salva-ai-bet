import { cn, formatBRL, formatPercent } from "@/lib/utils";
import type { XRayStats } from "@/lib/analytics/xray";

/** Abaixo disso a taxa aparece com o aviso de amostra pequena. */
export const SMALL_SAMPLE = 3;

export const isBeating = (rate: number | null) => rate !== null && rate >= 50;

export function RateBar({ stats }: { stats: XRayStats }) {
  const tone = stats.rate === null ? "text-zinc-500" : isBeating(stats.rate) ? "text-emerald-400" : "text-red-400";
  return (
    <div className="space-y-1">
      <span className={cn("block text-sm font-bold tabular-nums", tone)}>
        {stats.rate === null ? "—" : formatPercent(stats.rate)}
      </span>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
        <div
          className={cn("h-full rounded-full", isBeating(stats.rate) ? "bg-emerald-500" : "bg-red-500")}
          style={{ width: `${stats.rate ?? 0}%` }}
        />
      </div>
    </div>
  );
}

export function HitsMisses({ stats }: { stats: XRayStats }) {
  return (
    <span className="text-xs tabular-nums text-zinc-400">
      <span className="font-semibold text-emerald-400">{stats.hits}</span> {stats.hits === 1 ? "acerto" : "acertos"}
      {" · "}
      <span className="font-semibold text-red-400">{stats.misses}</span> {stats.misses === 1 ? "erro" : "erros"}
      {stats.neutral > 0 && <span className="text-zinc-500"> · {stats.neutral} sem resultado</span>}
    </span>
  );
}

export function ProfitCell({ stats }: { stats: XRayStats }) {
  const tone = stats.profit > 0 ? "text-emerald-400" : stats.profit < 0 ? "text-red-400" : "text-zinc-400";
  return (
    <div className="tabular-nums">
      <span className={cn("block text-xs font-semibold", stats.roi === null ? "text-zinc-500" : tone)}>
        {stats.roi === null ? "—" : formatBRL(stats.profit, { showSign: true })}
      </span>
      {stats.roi !== null && (
        <span className="block text-[11px] text-zinc-500">
          {stats.roi > 0 ? "+" : ""}
          {formatPercent(stats.roi)}
        </span>
      )}
    </div>
  );
}
