"use client";

import type { ReactNode } from "react";
import type { MarketCategory } from "@prisma/client";
import { Search, RotateCcw, Filter, Ruler } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatLineValue,
  parseLineQuery,
  SORT_LABELS,
  STAT_LABELS,
  type LineMatchMode,
  type OutcomeFilter,
  type StatKey,
  type XRaySort,
} from "@/lib/analytics/xray";

export type OddRangeFilter = "ALL" | "LOW" | "MID" | "HIGH";
export type PeriodFilter = "7D" | "30D" | "90D" | "ALL";

export interface XRayFilters {
  entityQuery: string;
  category: MarketCategory | "ALL";
  period: PeriodFilter;
  oddRange: OddRangeFilter;
  /** Mercado lido do texto da aposta (pontos, rebotes, escanteios...). */
  stat: StatKey | "ALL";
  /** Texto livre: "15", "15+ pontos", "menos de 8,5", "10-20". */
  lineQuery: string;
  lineMode: LineMatchMode;
  /** Nome normalizado do jogador ou "ALL". */
  player: string;
  /** Chave do time (`TeamRef.key`) ou "ALL". */
  team: string;
  outcome: OutcomeFilter;
  sort: XRaySort;
  minEntries: number;
}

export const DEFAULT_FILTERS: XRayFilters = {
  entityQuery: "",
  category: "ALL",
  period: "ALL",
  oddRange: "ALL",
  stat: "ALL",
  lineQuery: "",
  lineMode: "EXACT",
  player: "ALL",
  team: "ALL",
  outcome: "ALL",
  sort: "RATE_DESC",
  minEntries: 1,
};

interface XRayFilterBarProps {
  filters: XRayFilters;
  onChange: (next: XRayFilters) => void;
  onReset: () => void;
  /** Só os mercados que existem nas apostas do usuário. */
  statOptions: StatKey[];
  playerOptions: { key: string; label: string; count: number }[];
  teamOptions: { key: string; label: string; count: number }[];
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

const OUTCOMES: { value: OutcomeFilter; label: string; active: string }[] = [
  { value: "ALL", label: "Todos", active: "bg-zinc-700 text-zinc-50" },
  { value: "HIT", label: "Acertos", active: "bg-emerald-500/20 text-emerald-400" },
  { value: "MISS", label: "Erros", active: "bg-red-500/20 text-red-400" },
];

const FIELD =
  "w-full min-w-0 rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none transition-colors";

function SelectField({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="block min-w-0 space-y-1">
      <span className="block text-[11px] font-medium text-zinc-500">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(FIELD, "cursor-pointer px-3 font-medium")}
      >
        {children}
      </select>
    </label>
  );
}

export function XRayFilterBar({
  filters,
  onChange,
  onReset,
  statOptions,
  playerOptions,
  teamOptions,
}: XRayFilterBarProps) {
  const set = (patch: Partial<XRayFilters>) => onChange({ ...filters, ...patch });
  const hasActiveFilters = (Object.keys(DEFAULT_FILTERS) as (keyof XRayFilters)[]).some(
    (key) => String(filters[key]).trim() !== String(DEFAULT_FILTERS[key])
  );
  const query = parseLineQuery(filters.lineQuery);
  const unreadable = filters.lineQuery.trim() !== "" && !query;
  const textStat = query?.stat ?? null;
  const stats = textStat && !statOptions.includes(textStat) ? [textStat, ...statOptions] : statOptions;

  return (
    <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-4 sm:p-5">
      <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-zinc-200">
          <Filter className="h-3.5 w-3.5 text-emerald-400" />
          <span>Filtros do Raio-X</span>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={onReset}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/80 px-2.5 py-1 text-xs font-medium text-zinc-300 transition-colors hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Limpar Filtros</span>
          </button>
        )}
      </div>

      {/* Linha e jogador */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="block min-w-0 space-y-1">
          <span className="block text-[11px] font-medium text-zinc-500">Linha ou valor</span>
          <span className="relative block">
            <Ruler className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={filters.lineQuery}
              onChange={(e) => {
                const lineQuery = e.target.value;
                // O mercado escrito no texto vence o do seletor.
                set({ lineQuery, ...(parseLineQuery(lineQuery)?.stat ? { stat: "ALL" as const } : {}) });
              }}
              placeholder="Ex.: 15+ pontos"
              className={cn(FIELD, "pl-9 pr-3 tabular-nums")}
            />
          </span>
        </label>

        <SelectField
          label="Mercado"
          value={filters.stat !== "ALL" ? filters.stat : textStat ?? "ALL"}
          onChange={(v) =>
            set({
              stat: v as StatKey | "ALL",
              // Tira o mercado do texto e mantém o valor, para os dois não brigarem.
              ...(query && textStat ? { lineQuery: formatLineValue(query) } : {}),
            })
          }
        >
          <option value="ALL">Todos os mercados</option>
          {stats.map((stat) => (
            <option key={stat} value={stat}>
              {STAT_LABELS[stat]}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Critério da linha"
          value={filters.lineMode}
          onChange={(v) => set({ lineMode: v as LineMatchMode })}
        >
          <option value="EXACT">Só esta linha</option>
          <option value="GTE">Esta linha ou maior</option>
          <option value="LTE">Esta linha ou menor</option>
        </SelectField>

        <SelectField label="Time" value={filters.team} onChange={(team) => set({ team })}>
          <option value="ALL">Todos os times ({teamOptions.length})</option>
          {teamOptions.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label} ({t.count})
            </option>
          ))}
        </SelectField>

        <SelectField label="Jogador" value={filters.player} onChange={(player) => set({ player })}>
          <option value="ALL">Todos os jogadores ({playerOptions.length})</option>
          {playerOptions.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label} ({p.count})
            </option>
          ))}
        </SelectField>
      </div>

      {unreadable && (
        <p className="text-xs text-amber-400">
          Não entendi essa linha. Use um valor (15 ou 15+), uma faixa (10-20) ou o mercado junto (15+ pontos).
        </p>
      )}

      {/* Desempenho */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="col-span-2 min-w-0 space-y-1">
          <span className="block text-[11px] font-medium text-zinc-500">Resultado da seleção</span>
          <div
            role="group"
            aria-label="Resultado da seleção"
            className="flex rounded-xl border border-zinc-800 bg-zinc-950 p-1"
          >
            {OUTCOMES.map((o) => (
              <button
                key={o.value}
                type="button"
                aria-pressed={filters.outcome === o.value}
                onClick={() => set({ outcome: o.value })}
                className={cn(
                  "flex-1 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                  filters.outcome === o.value ? o.active : "text-zinc-400 hover:text-zinc-100"
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <SelectField label="Ordenar por" value={filters.sort} onChange={(v) => set({ sort: v as XRaySort })}>
          {(Object.keys(SORT_LABELS) as XRaySort[]).map((sort) => (
            <option key={sort} value={sort}>
              {SORT_LABELS[sort]}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Mínimo de apostas únicas"
          value={filters.minEntries}
          onChange={(v) => set({ minEntries: Number(v) })}
        >
          <option value={1}>Todas</option>
          <option value={3}>3 ou mais</option>
          <option value={5}>5 ou mais</option>
          <option value={10}>10 ou mais</option>
        </SelectField>
      </div>

      {/* Contexto */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <label className="col-span-2 block min-w-0 space-y-1 sm:col-span-1">
          <span className="block text-[11px] font-medium text-zinc-500">Time, jogador ou jogo</span>
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={filters.entityQuery}
              onChange={(e) => set({ entityQuery: e.target.value })}
              placeholder="Ex.: Flamengo, Vini Jr"
              className={cn(FIELD, "pl-9 pr-3")}
            />
          </span>
        </label>

        <SelectField
          label="Categoria"
          value={filters.category}
          onChange={(v) => set({ category: v as MarketCategory | "ALL" })}
        >
          {(Object.keys(MARKET_CATEGORY_LABELS) as Array<MarketCategory | "ALL">).map((cat) => (
            <option key={cat} value={cat}>
              {MARKET_CATEGORY_LABELS[cat]}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="Faixa de odd"
          value={filters.oddRange}
          onChange={(v) => set({ oddRange: v as OddRangeFilter })}
        >
          <option value="ALL">Todas as Odds</option>
          <option value="LOW">Odd Baixa (1.20 – 1.60)</option>
          <option value="MID">Odd Média (1.61 – 2.00)</option>
          <option value="HIGH">Odd Alta (2.01+)</option>
        </SelectField>

        <SelectField label="Período" value={filters.period} onChange={(v) => set({ period: v as PeriodFilter })}>
          <option value="ALL">Tudo</option>
          <option value="7D">7 dias</option>
          <option value="30D">30 dias</option>
          <option value="90D">90 dias</option>
        </SelectField>
      </div>
    </div>
  );
}
