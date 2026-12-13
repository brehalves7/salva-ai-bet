"use client";

import { useState } from "react";
import { GitCompareArrows } from "lucide-react";
import { HitsMisses, ProfitCell, RateBar } from "@/components/analytics/GroupStats";
import type { XRayGroup } from "@/lib/analytics/xray";
import { cn } from "@/lib/utils";

const VISIBLE = 8;

export type CompareBy = "LINE" | "STAT";

/**
 * Linhas lado a lado. Recebe grupos que ignoram o valor buscado, para a linha
 * escolhida aparecer junto das vizinhas (10+, 15+, 20+ pontos).
 */
export function LineComparison({
  groups,
  by,
  onByChange,
  activeKeys,
  onPick,
}: {
  groups: XRayGroup[];
  by: CompareBy;
  onByChange: (by: CompareBy) => void;
  /** Linhas que batem com o valor buscado. */
  activeKeys: Set<string>;
  onPick: (group: XRayGroup) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  // A linha buscada nunca fica escondida atrás do "Ver todas".
  const visible = showAll ? groups : groups.filter((g, i) => i < VISIBLE || activeKeys.has(g.key));

  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
      <div className="flex flex-col gap-3 border-b border-zinc-800 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-50">
            <GitCompareArrows className="h-4 w-4 text-emerald-400" />
            Comparação entre linhas
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Toque em uma linha para ver só os jogadores dela.
          </p>
        </div>
        <div role="group" aria-label="Comparar por" className="flex rounded-xl border border-zinc-800 bg-zinc-950 p-1">
          {(["LINE", "STAT"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={by === value}
              onClick={() => onByChange(value)}
              className={cn(
                "flex-1 cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                by === value ? "bg-zinc-700 text-zinc-50" : "text-zinc-400 hover:text-zinc-100"
              )}
            >
              {value === "LINE" ? "Por linha" : "Por mercado"}
            </button>
          ))}
        </div>
      </div>

      {groups.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-zinc-500">Nenhuma linha para os filtros atuais.</p>
      ) : (
        <ul className="divide-y divide-zinc-800/70">
          {visible.map((group) => (
            <li key={group.key}>
              <button
                type="button"
                onClick={() => onPick(group)}
                aria-pressed={activeKeys.has(group.key)}
                className={cn(
                  "grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-x-4 gap-y-2 px-5 py-3.5 text-left transition-colors hover:bg-zinc-950/50 sm:grid-cols-[minmax(0,1fr)_8rem_6.5rem]",
                  activeKeys.has(group.key) && "bg-emerald-500/10"
                )}
              >
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-zinc-100">{group.label}</p>
                  <p className="mt-0.5">
                    <span className="text-xs tabular-nums text-zinc-500">
                      {group.entries} {group.entries === 1 ? "entrada" : "entradas"}
                      {" · "}
                    </span>
                    <HitsMisses stats={group} />
                  </p>
                </div>
                <RateBar stats={group} />
                <div className="col-span-2 sm:col-span-1 sm:text-right">
                  <ProfitCell stats={group} />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      {groups.length > VISIBLE && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="w-full cursor-pointer border-t border-zinc-800 px-5 py-3 text-xs font-semibold text-zinc-300 transition-colors hover:text-white"
        >
          {showAll ? "Mostrar menos" : `Ver todas (${groups.length})`}
        </button>
      )}
    </section>
  );
}
