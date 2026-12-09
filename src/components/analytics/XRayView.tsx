"use client";

import { useMemo, useState } from "react";
import type { MarketCategory } from "@prisma/client";
import Link from "next/link";
import { Plus, Radar } from "lucide-react";
import { selectionOutcome, ticketOutcome } from "@/lib/metrics";
import type { BankrollView, BetView, SelectionView } from "@/lib/view-types";
import { BankrollSwitcher } from "@/components/bets/BankrollSwitcher";
import { normalizeEntityName } from "@/lib/normalize";
import {
  XRayFilterBar,
  type XRayFilters,
} from "@/components/analytics/XRayFilterBar";
import { ProbabilityCards } from "@/components/analytics/ProbabilityCards";
import {
  TopMarketsRanking,
  type RankingItem,
} from "@/components/analytics/TopMarketsRanking";
import { SelectionHistoryTable } from "@/components/analytics/SelectionHistoryTable";

const DEFAULT_FILTERS: XRayFilters = {
  entityQuery: "",
  category: "ALL",
  period: "ALL",
  oddRange: "ALL",
  lineRange: "ALL",
};

export function XRayView({
  bets,
  bankrolls = [],
  activeBankrollId = "",
}: {
  bets: BetView[];
  bankrolls?: BankrollView[];
  /** Id da banca ativa ou ALL_BANKROLLS. */
  activeBankrollId?: string;
}) {
  const [filters, setFilters] = useState<XRayFilters>(DEFAULT_FILTERS);
  // Referência de tempo fixada na montagem (render precisa ser puro).
  const [now] = useState(() => Date.now());

  const allSelections = useMemo<SelectionView[]>(() => {
    return bets.flatMap((bet) => bet.selections);
  }, [bets]);

  const filteredSelections = useMemo(() => {
    const normalizedQuery = normalizeEntityName(filters.entityQuery);

    return allSelections.filter((sel) => {
      if (normalizedQuery) {
        const haystacks = [
          sel.normalizedTeamName ?? "",
          sel.normalizedPlayerName ?? "",
          normalizeEntityName(sel.matchName),
          normalizeEntityName(sel.market),
        ];
        if (!haystacks.some((text) => text.includes(normalizedQuery))) {
          return false;
        }
      }

      if (filters.category !== "ALL" && sel.marketCategory !== filters.category) {
        return false;
      }

      if (filters.period !== "ALL") {
        const days =
          filters.period === "7D" ? 7 : filters.period === "30D" ? 30 : 90;
        const cutoff = now - days * 24 * 60 * 60 * 1000;
        if (new Date(sel.createdAt).getTime() < cutoff) return false;
      }

      if (filters.oddRange !== "ALL" && sel.odd === null) return false;
      const odd = sel.odd ?? 0;
      if (filters.oddRange === "LOW" && (odd < 1.2 || odd > 1.6)) {
        return false;
      }
      if (filters.oddRange === "MID" && (odd <= 1.6 || odd > 2.0)) {
        return false;
      }
      if (filters.oddRange === "HIGH" && odd <= 2.0) {
        return false;
      }

      if (filters.lineRange !== "ALL") {
        if (sel.lineValue === null) return false;
        const absLine = Math.abs(sel.lineValue);
        if (filters.lineRange === "LOW" && absLine > 1.5) return false;
        if (filters.lineRange === "MID" && (absLine < 2.0 || absLine > 4.5)) {
          return false;
        }
        if (filters.lineRange === "HIGH" && absLine < 5.5) return false;
      }

      return true;
    });
  }, [allSelections, filters, now]);

  const analytics = useMemo(() => {
    const settledSelections = filteredSelections.filter(
      (s) => selectionOutcome(s.status) !== null
    );
    const fieldHits = settledSelections.filter(
      (s) => selectionOutcome(s.status) === "hit"
    ).length;
    const fieldTotal = settledSelections.length;
    const fieldHitRate = fieldTotal > 0 ? (fieldHits / fieldTotal) * 100 : 0;

    // Bilhetes associados às seleções filtradas
    const relevantBetIds = new Set(filteredSelections.map((s) => s.betId));
    const settledBets = bets.filter(
      (b) => relevantBetIds.has(b.id) && ticketOutcome(b) !== null
    );
    const ticketHits = settledBets.filter(
      (b) => ticketOutcome(b) === "hit"
    ).length;
    const ticketTotal = settledBets.length;
    const ticketHitRate =
      ticketTotal > 0 ? (ticketHits / ticketTotal) * 100 : 0;

    const multiLegLossCount = settledSelections.filter(
      (s) => selectionOutcome(s.status) === "hit" && s.ticketStatus === "RED"
    ).length;

    // Ranking de categorias
    const marketMap = new Map<
      MarketCategory,
      { hits: number; total: number }
    >();
    for (const sel of settledSelections) {
      const current = marketMap.get(sel.marketCategory) ?? {
        hits: 0,
        total: 0,
      };
      current.total += 1;
      if (selectionOutcome(sel.status) === "hit") current.hits += 1;
      marketMap.set(sel.marketCategory, current);
    }

    const marketRanking: RankingItem[] = Array.from(marketMap.entries())
      .map(([category, stats]) => ({
        label: category,
        category,
        hits: stats.hits,
        total: stats.total,
        rate: (stats.hits / stats.total) * 100,
      }))
      .sort((a, b) => b.rate - a.rate || b.total - a.total);

    // Ranking de times & jogadores normalizados
    const entityMap = new Map<string, { hits: number; total: number }>();
    for (const sel of settledSelections) {
      const entityKey = sel.normalizedPlayerName || sel.normalizedTeamName;
      if (!entityKey) continue;
      const current = entityMap.get(entityKey) ?? { hits: 0, total: 0 };
      current.total += 1;
      if (selectionOutcome(sel.status) === "hit") current.hits += 1;
      entityMap.set(entityKey, current);
    }

    const entityRanking: RankingItem[] = Array.from(entityMap.entries())
      .map(([label, stats]) => ({
        label,
        hits: stats.hits,
        total: stats.total,
        rate: (stats.hits / stats.total) * 100,
      }))
      .sort((a, b) => b.rate - a.rate || b.total - a.total)
      .slice(0, 6);

    return {
      fieldHitRate,
      fieldHits,
      fieldTotal,
      ticketHitRate,
      ticketHits,
      ticketTotal,
      multiLegLossCount,
      marketRanking,
      entityRanking,
    };
  }, [filteredSelections, bets]);

  return (
    <div className="space-y-6">
      <div className="border-b border-zinc-800/80 pb-6">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-400">
          <Radar className="h-3.5 w-3.5" />
          <span>Raio-X Estatístico por Seleção</span>
        </div>
        <h1 className="mt-2.5 text-2xl sm:text-3xl font-bold tracking-tight text-zinc-50">
          Raio-X &amp; Probabilidades
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Compare sua taxa real de acerto no campo contra o resultado financeiro
          dos bilhetes e descubra seus mercados mais lucrativos.
        </p>
        {bankrolls.length > 0 && (
          <div className="mt-3">
            <BankrollSwitcher bankrolls={bankrolls} activeId={activeBankrollId} />
          </div>
        )}
      </div>

      {bets.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/80 px-6 py-14 text-center">
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-400">
            <Radar className="h-6 w-6" />
          </div>
          <div className="max-w-md space-y-1">
            <p className="text-base font-semibold text-zinc-100">O Raio-X começa no primeiro bilhete</p>
            <p className="text-sm text-zinc-400">
              Registre apostas com todas as seleções e liquide cada perna. Aqui você vai ver seu acerto real no
              campo, o acerto financeiro dos bilhetes e os mercados, times e jogadores em que você mais acerta.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Registrar aposta no painel
          </Link>
        </div>
      ) : (
      <>
      <XRayFilterBar
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(DEFAULT_FILTERS)}
      />

      <ProbabilityCards
        fieldHitRate={analytics.fieldHitRate}
        fieldHits={analytics.fieldHits}
        fieldTotal={analytics.fieldTotal}
        ticketHitRate={analytics.ticketHitRate}
        ticketHits={analytics.ticketHits}
        ticketTotal={analytics.ticketTotal}
        multiLegLossCount={analytics.multiLegLossCount}
      />

      <TopMarketsRanking
        marketRanking={analytics.marketRanking}
        entityRanking={analytics.entityRanking}
      />

      <SelectionHistoryTable selections={filteredSelections} />
      </>
      )}
    </div>
  );
}
