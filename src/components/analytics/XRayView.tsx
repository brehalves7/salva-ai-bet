"use client";

import { useEffect, useMemo, useState } from "react";
import type { MarketCategory } from "@prisma/client";
import Link from "next/link";
import { Plus, Radar } from "lucide-react";
import { selectionOutcome, ticketOutcome } from "@/lib/metrics";
import type { BankrollView, BetView } from "@/lib/view-types";
import { toTickets } from "@/lib/analytics/tickets";
import { todayByTeam, todayWithHistory, toTodayMatches } from "@/lib/analytics/today";
import { BankrollSwitcher } from "@/components/bets/BankrollSwitcher";
import { normalizeEntityName } from "@/lib/normalize";
import {
  formatLineValue,
  groupByLine,
  groupByPlayer,
  groupByStat,
  groupByTeam,
  indexTeams,
  lineQueryOf,
  matchesLine,
  matchesOutcome,
  parseLineQuery,
  playerAverages,
  sortGroups,
  STAT_KEYS,
  STAT_LABELS,
  toXRayEntries,
  uniquePicks,
  type XRayGroup,
} from "@/lib/analytics/xray";
import {
  DEFAULT_FILTERS,
  XRayFilterBar,
  type XRayFilters,
} from "@/components/analytics/XRayFilterBar";
import { LineComparison, type CompareBy } from "@/components/analytics/LineComparison";
import { PlayerAveragesPanel } from "@/components/analytics/PlayerAveragesPanel";
import { PlayerRanking } from "@/components/analytics/PlayerRanking";
import { ProbabilityCards } from "@/components/analytics/ProbabilityCards";
import {
  TopMarketsRanking,
  type RankingItem,
} from "@/components/analytics/TopMarketsRanking";
import { SelectionHistoryTable } from "@/components/analytics/SelectionHistoryTable";
import { TeamFunnel } from "@/components/analytics/TeamFunnel";
import { TicketsFunnel } from "@/components/analytics/TicketsFunnel";
import { TodayPanel, type TodayState } from "@/components/analytics/TodayPanel";
import type { ListMatchesResult } from "@/lib/sports-providers/service";

const LINE_MODE_SUFFIX = { EXACT: "", GTE: " ou maior", LTE: " ou menor" } as const;

/** Início do período em ms; "Tudo" não corta nada. */
const periodStart = (period: XRayFilters["period"], now: number) =>
  period === "ALL" ? -Infinity : now - { "7D": 7, "30D": 30, "90D": 90 }[period] * 86_400_000;

/** Agenda do dia pela rota do Radar: cache, cota e modo demonstração já tratados lá. */
function useTodayMatches(enabled: boolean): TodayState {
  const [state, setState] = useState<TodayState>({ status: "loading" });
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    fetch("/api/sports/matches", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("agenda indisponível");
        const { matches } = (await res.json()) as ListMatchesResult;
        setState({ status: "ready", matches, demo: matches.some((m) => m.isMock) });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "error" });
      });
    return () => controller.abort();
  }, [enabled]);
  return state;
}

export function XRayView({
  bets,
  bankrolls = [],
  activeBankrollId = "",
  rosterTeams,
}: {
  bets: BetView[];
  bankrolls?: BankrollView[];
  /** Id da banca ativa ou ALL_BANKROLLS. */
  activeBankrollId?: string;
  /** Jogador normalizado → time, dos elencos já em cache. */
  rosterTeams?: Record<string, string>;
}) {
  const [filters, setFilters] = useState<XRayFilters>(DEFAULT_FILTERS);
  const [compareBy, setCompareBy] = useState<CompareBy>("LINE");
  // Referência de tempo fixada na montagem (render precisa ser puro).
  const [now] = useState(() => Date.now());

  const entries = useMemo(() => toXRayEntries(bets), [bets]);
  const teamIndex = useMemo(() => indexTeams(entries, rosterTeams), [entries, rosterTeams]);
  const todayState = useTodayMatches(bets.length > 0);

  const options = useMemo(() => {
    const present = new Set(entries.map((e) => e.stat));
    return {
      stats: STAT_KEYS.filter((stat) => present.has(stat)),
      players: groupByPlayer(entries)
        .map((g) => ({ key: g.key, label: g.label, count: g.picks }))
        .sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
      teams: groupByTeam(entries, teamIndex)
        .map((g) => ({ key: g.key, label: g.label, count: g.picks }))
        .sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
    };
  }, [entries, teamIndex]);

  // Trocar de banca pode tirar da lista o jogador ou mercado escolhido.
  const active = useMemo<XRayFilters>(
    () => ({
      ...filters,
      player: options.players.some((p) => p.key === filters.player) ? filters.player : "ALL",
      team: options.teams.some((t) => t.key === filters.team) ? filters.team : "ALL",
      stat: filters.stat !== "ALL" && options.stats.includes(filters.stat) ? filters.stat : "ALL",
    }),
    [filters, options]
  );

  const query = useMemo(() => parseLineQuery(active.lineQuery), [active.lineQuery]);

  /** Categoria, período e odd: o que vale também para as médias de comparação. */
  const broadEntries = useMemo(() => {
    return entries.filter(({ sel, odd }) => {
      if (active.category !== "ALL" && sel.marketCategory !== active.category) return false;

      if (new Date(sel.createdAt).getTime() < periodStart(active.period, now)) return false;

      if (active.oddRange !== "ALL") {
        if (odd === null) return false;
        if (active.oddRange === "LOW" && (odd < 1.2 || odd > 1.6)) return false;
        if (active.oddRange === "MID" && (odd <= 1.6 || odd > 2.0)) return false;
        if (active.oddRange === "HIGH" && odd <= 2.0) return false;
      }

      return true;
    });
  }, [entries, active.category, active.period, active.oddRange, now]);

  /** Todos os filtros menos mercado, linha buscada e resultado. */
  const contextEntries = useMemo(() => {
    const normalizedQuery = normalizeEntityName(active.entityQuery);

    return broadEntries.filter((entry) => {
      const { sel, playerKey } = entry;
      if (active.player !== "ALL" && playerKey !== active.player) return false;
      if (active.team !== "ALL" && !teamIndex.teamsOf(entry).some((t) => t.key === active.team)) return false;
      if (!normalizedQuery) return true;
      const haystacks = [
        sel.normalizedTeamName ?? "",
        sel.normalizedPlayerName ?? "",
        normalizeEntityName(sel.matchName),
        normalizeEntityName(sel.market),
      ];
      return haystacks.some((text) => text.includes(normalizedQuery));
    });
  }, [broadEntries, active.entityQuery, active.player, active.team, teamIndex]);

  // A média ignora o jogador e o nome buscados; senão cada um seria comparado só consigo mesmo.
  const averages = useMemo(
    () =>
      playerAverages(
        broadEntries.filter(
          (e) =>
            (active.stat === "ALL" || e.stat === active.stat) &&
            (!query || matchesLine(e, query, active.lineMode))
        )
      ),
    [broadEntries, query, active.stat, active.lineMode]
  );

  const scopedEntries = useMemo(
    () =>
      contextEntries.filter(
        (e) =>
          (active.stat === "ALL" || e.stat === active.stat) &&
          (!query || matchesLine(e, query, active.lineMode))
      ),
    [contextEntries, query, active.stat, active.lineMode]
  );

  // Os filtros escolhem os bilhetes; o placar de cada um conta sempre todas as pernas.
  const tickets = useMemo(() => toTickets(bets, entries), [bets, entries]);
  const scopedTickets = useMemo(() => {
    const ids = new Set(scopedEntries.map((e) => e.bet.id));
    // Bilhete sem perna gravada não tem jogador, mercado nem odd para filtrar: só o período vale para ele.
    const onlyPeriod =
      !query &&
      !active.entityQuery.trim() &&
      active.category === "ALL" &&
      active.stat === "ALL" &&
      active.player === "ALL" &&
      active.team === "ALL" &&
      active.oddRange === "ALL";
    const cutoff = periodStart(active.period, now);
    return tickets.filter((t) =>
      t.bet.selections.length === 0
        ? onlyPeriod && new Date(t.bet.createdAt).getTime() >= cutoff
        : ids.has(t.bet.id)
    );
  }, [tickets, scopedEntries, query, active, now]);
  const visibleBetIds = useMemo(() => {
    const ids = scopedEntries.filter((e) => matchesOutcome(e.outcome, active.outcome)).map((e) => e.bet.id);
    const withoutLegs = scopedTickets.filter((t) => t.bet.selections.length === 0).map((t) => t.bet.id);
    return new Set(active.outcome === "ALL" ? [...ids, ...withoutLegs] : ids);
  }, [scopedEntries, scopedTickets, active.outcome]);

  const visibleSelections = useMemo(
    () => scopedEntries.filter((e) => matchesOutcome(e.outcome, active.outcome)).map((e) => e.sel),
    [scopedEntries, active.outcome]
  );

  const funnel = useMemo(() => {
    // As taxas usam acertos e erros; o resultado escolhido só define quem aparece.
    const visible = <T extends XRayGroup>(groups: T[]) =>
      sortGroups(
        groups.filter(
          (g) =>
            g.picks >= active.minEntries &&
            g.items.some((e) => matchesOutcome(e.outcome, active.outcome))
        ),
        active.sort
      );
    const group = compareBy === "LINE" ? groupByLine : groupByStat;
    // A linha escolhida aparece junto das outras do mesmo mercado; o mercado, junto dos outros mercados.
    const comparable =
      compareBy === "STAT"
        ? contextEntries
        : contextEntries.filter(
            (e) =>
              (active.stat === "ALL" || e.stat === active.stat) &&
              (!query || matchesLine(e, query, active.lineMode, true))
          );
    const hasValue = query !== null && query.min !== null;
    const stat = query?.stat ?? (active.stat !== "ALL" ? active.stat : null);

    return {
      lines: visible(group(comparable)),
      activeKeys: new Set(
        compareBy === "LINE"
          ? hasValue
            ? scopedEntries.map((e) => e.lineKey)
            : []
          : stat
            ? [stat as string]
            : []
      ),
      players: visible(groupByPlayer(scopedEntries)),
      teams: visible(groupByTeam(scopedEntries, teamIndex)),
      withoutTeam: scopedEntries.filter((e) => teamIndex.teamsOf(e).length === 0).length,
      withoutPlayer: scopedEntries.filter(
        (e) => !e.playerKey && matchesOutcome(e.outcome, active.outcome)
      ).length,
      scopeLabel: hasValue
        ? `${stat ? STAT_LABELS[stat] : "linha"} ${formatLineValue(query)}${
            query.max === null ? LINE_MODE_SUFFIX[active.lineMode] : ""
          }`
        : stat && STAT_LABELS[stat],
    };
  }, [contextEntries, scopedEntries, query, active, compareBy, teamIndex]);

  const today = useMemo(
    () => toTodayMatches(todayState.status === "ready" ? todayState.matches : []),
    [todayState]
  );
  const playingToday = useMemo(() => todayByTeam(today), [today]);
  // A agenda cruza com o histórico inteiro da banca: escolher um time não pode esconder os outros jogos.
  const todayGames = useMemo(
    () => todayWithHistory(today, groupByTeam(entries, teamIndex)),
    [today, entries, teamIndex]
  );
  const toggleTeam = (team: string) =>
    setFilters({ ...active, player: "ALL", team: active.team === team ? "ALL" : team });
  const togglePlayer = (player: string) =>
    setFilters({ ...active, player: active.player === player ? "ALL" : player });

  const pickLine = (group: XRayGroup) => {
    const sample = group.items[0];
    if (funnel.activeKeys.has(group.key)) {
      // Segundo toque desfaz a escolha.
      setFilters({ ...active, lineQuery: "", ...(compareBy === "STAT" ? { stat: "ALL" as const } : {}) });
      return;
    }
    setFilters({
      ...active,
      stat: sample.stat,
      lineQuery: compareBy === "LINE" ? lineQueryOf(sample) : "",
      lineMode: "EXACT",
    });
  };

  const analytics = useMemo(() => {
    const filteredSelections = scopedEntries.map((e) => e.sel);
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
    // Rankings contam a mesma aposta no mesmo jogo uma vez só.
    const settledPicks = uniquePicks(scopedEntries).filter((p) => p.outcome !== null);
    const marketMap = new Map<
      MarketCategory,
      { hits: number; total: number }
    >();
    for (const { entries: [{ sel }], outcome } of settledPicks) {
      const current = marketMap.get(sel.marketCategory) ?? {
        hits: 0,
        total: 0,
      };
      current.total += 1;
      if (outcome === "hit") current.hits += 1;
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
    for (const { entries: [{ sel }], outcome } of settledPicks) {
      const entityKey = sel.normalizedPlayerName || sel.normalizedTeamName;
      if (!entityKey) continue;
      const current = entityMap.get(entityKey) ?? { hits: 0, total: 0 };
      current.total += 1;
      if (outcome === "hit") current.hits += 1;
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
      uniqueHits: settledPicks.filter((p) => p.outcome === "hit").length,
      uniqueTotal: settledPicks.length,
      marketRanking,
      entityRanking,
    };
  }, [scopedEntries, bets]);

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
          Busque uma linha, como 15+ pontos, e veja quem mais acerta, quem não está
          batendo e quanto isso rendeu nos seus bilhetes.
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
        filters={active}
        onChange={setFilters}
        onReset={() => setFilters(DEFAULT_FILTERS)}
        statOptions={options.stats}
        playerOptions={options.players}
        teamOptions={options.teams}
      />

      <ProbabilityCards
        fieldHitRate={analytics.fieldHitRate}
        fieldHits={analytics.fieldHits}
        fieldTotal={analytics.fieldTotal}
        ticketHitRate={analytics.ticketHitRate}
        ticketHits={analytics.ticketHits}
        ticketTotal={analytics.ticketTotal}
        multiLegLossCount={analytics.multiLegLossCount}
        uniqueHits={analytics.uniqueHits}
        uniqueTotal={analytics.uniqueTotal}
      />

      <TodayPanel
        state={todayState}
        games={todayGames}
        onPickTeam={toggleTeam}
        onPickPlayer={(player) => setFilters({ ...active, team: "ALL", player: active.player === player ? "ALL" : player })}
      />

      <TicketsFunnel tickets={scopedTickets} visibleIds={visibleBetIds} />

      <TeamFunnel
        teams={funnel.teams}
        today={playingToday}
        outcome={active.outcome}
        activeTeam={active.team}
        activePlayer={active.player}
        withoutTeam={funnel.withoutTeam}
        onPickTeam={toggleTeam}
        onPickPlayer={togglePlayer}
      />

      <LineComparison
        groups={funnel.lines}
        by={compareBy}
        onByChange={setCompareBy}
        activeKeys={funnel.activeKeys}
        onPick={pickLine}
      />

      <PlayerAveragesPanel
        averages={averages}
        activePlayer={active.player}
        activeStat={query?.stat ?? (active.stat === "ALL" ? null : active.stat)}
        onPickStat={(stat) =>
          setFilters({
            ...active,
            stat: (query?.stat ?? active.stat) === stat ? "ALL" : stat,
            // O mercado escrito na busca sai do texto; o valor fica.
            lineQuery: query ? formatLineValue(query) : "",
          })
        }
        onPickPlayer={togglePlayer}
      />

      <PlayerRanking
        players={funnel.players}
        averages={averages}
        scopeLabel={funnel.scopeLabel}
        outcome={active.outcome}
        withoutPlayer={funnel.withoutPlayer}
      />

      <TopMarketsRanking
        marketRanking={analytics.marketRanking}
        entityRanking={analytics.entityRanking}
      />

      <SelectionHistoryTable selections={visibleSelections} />
      </>
      )}
    </div>
  );
}
