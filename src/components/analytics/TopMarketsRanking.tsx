import type { MarketCategory } from "@prisma/client";
import { Trophy, Users } from "lucide-react";
import { MARKET_CATEGORY_LABELS } from "@/components/analytics/XRayFilterBar";
import { formatPercent } from "@/lib/utils";

export interface RankingItem {
  label: string;
  hits: number;
  total: number;
  rate: number;
  category?: MarketCategory;
}

interface TopMarketsRankingProps {
  marketRanking: RankingItem[];
  entityRanking: RankingItem[];
}

export function TopMarketsRanking({
  marketRanking,
  entityRanking,
}: TopMarketsRankingProps) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Ranking por Categoria de Mercado */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-50 flex items-center gap-2">
              <Trophy className="h-4 w-4 text-emerald-400" />
              Ranking de Mercados (No Campo)
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Onde sua taxa de acerto individual é mais consistente
            </p>
          </div>
        </div>

        {marketRanking.length === 0 ? (
          <p className="text-xs text-zinc-500 py-6 text-center">
            Sem dados liquidados para este filtro.
          </p>
        ) : (
          <div className="space-y-3.5">
            {marketRanking.map((item) => (
              <div key={item.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-200">
                    {item.category
                      ? MARKET_CATEGORY_LABELS[item.category]
                      : item.label}
                  </span>
                  <span className="tabular-nums text-zinc-400">
                    <strong className="text-emerald-400">
                      {formatPercent(item.rate)}
                    </strong>{" "}
                    ({item.hits}/{item.total})
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${Math.min(100, item.rate)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ranking por Times & Jogadores (Normalizado) */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-50 flex items-center gap-2">
              <Users className="h-4 w-4 text-emerald-400" />
              Times &amp; Jogadores em Destaque
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Agregado automaticamente via normalização de entidades
            </p>
          </div>
        </div>

        {entityRanking.length === 0 ? (
          <p className="text-xs text-zinc-500 py-6 text-center">
            Sem entidades liquidadas para este filtro.
          </p>
        ) : (
          <div className="space-y-3.5">
            {entityRanking.map((item) => (
              <div key={item.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-200 capitalize">
                    {item.label}
                  </span>
                  <span className="tabular-nums text-zinc-400">
                    <strong className="text-emerald-400">
                      {formatPercent(item.rate)}
                    </strong>{" "}
                    ({item.hits}/{item.total})
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${Math.min(100, item.rate)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
