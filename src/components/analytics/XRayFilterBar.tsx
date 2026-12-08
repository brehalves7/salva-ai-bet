"use client";

import type { MarketCategory } from "@prisma/client";
import { Search, RotateCcw, Filter } from "lucide-react";

export type OddRangeFilter = "ALL" | "LOW" | "MID" | "HIGH";
export type PeriodFilter = "7D" | "30D" | "90D" | "ALL";
export type LineFilter = "ALL" | "LOW" | "MID" | "HIGH";

export interface XRayFilters {
  entityQuery: string;
  category: MarketCategory | "ALL";
  period: PeriodFilter;
  oddRange: OddRangeFilter;
  lineRange: LineFilter;
}

interface XRayFilterBarProps {
  filters: XRayFilters;
  onChange: (next: XRayFilters) => void;
  onReset: () => void;
}

export const MARKET_CATEGORY_LABELS: Record<MarketCategory | "ALL", string> = {
  ALL: "Todas Categorias",
  ESCANTEIOS: "Escanteios",
  GOLS: "Gols",
  CARTOES: "Cartões",
  RESULTADO: "Resultado",
  JOGADORES: "Jogadores",
  HANDICAP: "Handicap",
  OUTROS: "Outros",
};

export function XRayFilterBar({
  filters,
  onChange,
  onReset,
}: XRayFilterBarProps) {
  const hasActiveFilters =
    filters.entityQuery.trim() !== "" ||
    filters.category !== "ALL" ||
    filters.period !== "ALL" ||
    filters.oddRange !== "ALL" ||
    filters.lineRange !== "ALL";

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          <Filter className="h-3.5 w-3.5 text-emerald-400" />
          <span>Filtros Granulares do Raio-X</span>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Limpar Filtros</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {/* Time ou Jogador */}
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={filters.entityQuery}
            onChange={(e) =>
              onChange({ ...filters, entityQuery: e.target.value })
            }
            placeholder="Filtrar time ou jogador (ex: Flamengo, Vini Jr)..."
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none transition-colors"
          />
        </div>

        {/* Categoria de Mercado */}
        <select
          aria-label="Categoria de Mercado"
          value={filters.category}
          onChange={(e) =>
            onChange({
              ...filters,
              category: e.target.value as MarketCategory | "ALL",
            })
          }
          className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs font-medium text-zinc-100 focus:border-emerald-500 focus:outline-none cursor-pointer"
        >
          {(
            Object.keys(MARKET_CATEGORY_LABELS) as Array<
              MarketCategory | "ALL"
            >
          ).map((cat) => (
            <option key={cat} value={cat}>
              {MARKET_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </select>

        {/* Faixa de Odd */}
        <select
          aria-label="Faixa de Odd"
          value={filters.oddRange}
          onChange={(e) =>
            onChange({
              ...filters,
              oddRange: e.target.value as OddRangeFilter,
            })
          }
          className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs font-medium text-zinc-100 focus:border-emerald-500 focus:outline-none cursor-pointer"
        >
          <option value="ALL">Todas as Odds</option>
          <option value="LOW">Odd Baixa (1.20 – 1.60)</option>
          <option value="MID">Odd Média (1.61 – 2.00)</option>
          <option value="HIGH">Odd Alta (2.01+)</option>
        </select>

        {/* Linha + Período */}
        <div className="grid grid-cols-2 gap-2">
          <select
            aria-label="Linha do Mercado"
            value={filters.lineRange}
            onChange={(e) =>
              onChange({
                ...filters,
                lineRange: e.target.value as LineFilter,
              })
            }
            className="rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2.5 text-xs font-medium text-zinc-100 focus:border-emerald-500 focus:outline-none cursor-pointer"
          >
            <option value="ALL">Linha: Todas</option>
            <option value="LOW">≤ 1.5</option>
            <option value="MID">2.0 – 4.5</option>
            <option value="HIGH">≥ 5.5</option>
          </select>

          <select
            aria-label="Período"
            value={filters.period}
            onChange={(e) =>
              onChange({
                ...filters,
                period: e.target.value as PeriodFilter,
              })
            }
            className="rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2.5 text-xs font-medium text-zinc-100 focus:border-emerald-500 focus:outline-none cursor-pointer"
          >
            <option value="ALL">Tudo</option>
            <option value="7D">7 dias</option>
            <option value="30D">30 dias</option>
            <option value="90D">90 dias</option>
          </select>
        </div>
      </div>
    </div>
  );
}
