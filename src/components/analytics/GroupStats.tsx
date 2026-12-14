import { cn, formatBRL, formatPercent } from "@/lib/utils";
import { isBeating, isSmallSample, settledOf, type XRayStats } from "@/lib/analytics/xray";

/** Aviso discreto para a taxa de poucas apostas não ser lida como tendência. */
export function SampleNote({ stats }: { stats: XRayStats }) {
  if (settledOf(stats) === 0 || !isSmallSample(stats)) return null;
  return <span className="text-xs font-normal text-amber-400">amostra pequena</span>;
}

/** Distância da média em pontos percentuais. */
export function DeltaText({ delta, of = "da média" }: { delta: number | null; of?: string }) {
  if (delta === null) return null;
  const rounded = Math.round(delta * 10) / 10;
  if (rounded === 0) return <span className="text-xs text-zinc-400">igual à média</span>;
  return (
    <span className={cn("text-xs tabular-nums", rounded > 0 ? "text-emerald-400" : "text-red-400")}>
      {String(Math.abs(rounded)).replace(".", ",")} p.p. {rounded > 0 ? "acima" : "abaixo"} {of}
    </span>
  );
}

/** Verde = acertos, vermelho = erros, cinza = nada liquidado. */
export function SplitBar({ rate }: { rate: number | null }) {
  return (
    <span aria-hidden className="flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-zinc-800">
      {rate !== null && rate > 0 && <span className="h-full bg-emerald-500" style={{ width: `${rate}%` }} />}
      {rate !== null && rate < 100 && <span className="h-full flex-1 bg-red-500" />}
    </span>
  );
}

export const rateTone = (rate: number | null) =>
  rate === null ? "text-zinc-500" : isBeating(rate) ? "text-emerald-400" : "text-zinc-100";

export function RateBar({ stats }: { stats: XRayStats }) {
  return (
    <span className="block space-y-1">
      <span className={cn("block text-sm font-bold tabular-nums", rateTone(stats.rate))}>
        {stats.rate === null ? "—" : formatPercent(stats.rate)}{" "}
        <span className="text-[11px] font-normal text-zinc-500">acerto</span>
      </span>
      <SplitBar rate={stats.rate} />
    </span>
  );
}

/** "3 de 5": só o número de acertos leva cor, para não parecer tudo erro. */
export function HitsOf({ hits, total, className }: { hits: number; total: number; className?: string }) {
  return (
    <span className={cn("tabular-nums text-zinc-300", className)}>
      <strong className={hits > 0 ? "text-emerald-400" : total > 0 ? "text-red-400" : "text-zinc-500"}>{hits}</strong>{" "}
      de {total}
    </span>
  );
}

/** Jogos únicos de um lado, quantidade de bilhetes do outro. */
export function ExposureText({ stats }: { stats: XRayStats }) {
  return (
    <span className="text-xs tabular-nums text-zinc-400">
      {stats.games} {stats.games === 1 ? "jogo único" : "jogos únicos"}, em {stats.tickets}{" "}
      {stats.tickets === 1 ? "bilhete" : "bilhetes"}
    </span>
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
