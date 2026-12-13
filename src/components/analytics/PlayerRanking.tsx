"use client";

import { useState } from "react";
import { ChevronDown, TrendingDown, TrendingUp, Users } from "lucide-react";
import {
  HitsMisses,
  isBeating,
  ProfitCell,
  RateBar,
  SMALL_SAMPLE,
} from "@/components/analytics/GroupStats";
import { SelectionStatusBadge } from "@/components/analytics/SelectionHistoryTable";
import {
  groupByLine,
  matchesOutcome,
  sortGroups,
  ticketReturn,
  type OutcomeFilter,
  type XRayEntry,
  type XRayGroup,
} from "@/lib/analytics/xray";
import { BET_TYPE_LABELS, STATUS_LABELS } from "@/lib/bet-ui";
import { cn, formatBRL, formatOdd, formatPercent } from "@/lib/utils";

const PAGE = 20;
const TOP = 5;

const dateFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
});

function Figure({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <span className="block">
      <span className="block text-[10px] text-zinc-500">{label}</span>
      <span className={cn("block font-semibold text-zinc-200", className)}>{value}</span>
    </span>
  );
}

function EntryRow({ entry }: { entry: XRayEntry }) {
  const { sel, bet } = entry;
  const returned = ticketReturn(bet);
  return (
    <li className="grid grid-cols-1 gap-x-4 gap-y-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
      <div className="min-w-0">
        <p className="break-words text-xs font-semibold text-zinc-100">{sel.matchName}</p>
        <p className="mt-0.5 break-words text-[11px] text-zinc-400">
          {sel.market} · {dateFmt.format(new Date(sel.createdAt))}
        </p>
        <p className="mt-0.5 break-words text-[11px] text-zinc-500">
          {BET_TYPE_LABELS[bet.type]}, bilhete {STATUS_LABELS[bet.status].toLowerCase()}
          {sel.ticketReason ? `. ${sel.ticketReason}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs tabular-nums">
        <Figure label="Odd" value={entry.odd !== null ? formatOdd(entry.odd) : "—"} />
        <Figure label="Valor" value={formatBRL(bet.stake)} />
        <Figure label="Retorno" value={returned === null ? "—" : formatBRL(returned)} />
        <Figure
          label="Lucro"
          value={returned === null ? "—" : formatBRL(bet.profit, { showSign: true })}
          className={
            returned === null || bet.profit === 0
              ? undefined
              : bet.profit > 0
                ? "text-emerald-400"
                : "text-red-400"
          }
        />
        <SelectionStatusBadge status={sel.status} />
      </div>
    </li>
  );
}

function LineDetail({ line, outcome }: { line: XRayGroup; outcome: OutcomeFilter }) {
  const sections = [
    { title: "Acertos", items: line.items.filter((e) => e.outcome === "hit"), show: outcome !== "MISS" },
    { title: "Erros", items: line.items.filter((e) => e.outcome === "miss"), show: outcome !== "HIT" },
    { title: "Sem resultado", items: line.items.filter((e) => e.outcome === null), show: outcome === "ALL" },
  ].filter((s) => s.show && s.items.length > 0);

  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/60">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-zinc-800 px-4 py-2.5">
        <p className="min-w-0 break-words text-xs font-semibold text-zinc-100">{line.label}</p>
        <p className="flex flex-wrap items-center gap-x-3">
          <HitsMisses stats={line} />
          <span
            className={cn(
              "text-xs font-bold tabular-nums",
              line.rate === null ? "text-zinc-500" : isBeating(line.rate) ? "text-emerald-400" : "text-red-400"
            )}
          >
            {line.rate === null ? "—" : formatPercent(line.rate)}
          </span>
        </p>
      </div>
      {sections.map((section) => (
        <div key={section.title}>
          <p className="px-4 pt-3 text-[11px] font-semibold text-zinc-400">
            {section.title} <span className="tabular-nums">({section.items.length})</span>
          </p>
          <ul className="divide-y divide-zinc-800/70">
            {section.items.map((entry) => (
              <EntryRow key={entry.sel.id} entry={entry} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function HighlightPanel({
  title,
  hint,
  empty,
  groups,
  positive,
  onPick,
}: {
  title: string;
  hint: string;
  empty: string;
  groups: XRayGroup[];
  positive: boolean;
  onPick: (key: string) => void;
}) {
  const Icon = positive ? TrendingUp : TrendingDown;
  return (
    <div className="p-5">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
        <Icon className={cn("h-4 w-4", positive ? "text-emerald-400" : "text-red-400")} />
        {title}
      </h3>
      <p className="mt-0.5 text-xs text-zinc-500">{hint}</p>
      {groups.length === 0 ? (
        <p className="py-4 text-xs text-zinc-500">{empty}</p>
      ) : (
        <ol className="mt-3 space-y-1">
          {groups.map((g) => (
            <li key={g.key}>
              <button
                type="button"
                onClick={() => onPick(g.key)}
                className="group flex w-full cursor-pointer items-baseline justify-between gap-3 py-1 text-left text-xs"
              >
                <span className="min-w-0 break-words font-medium text-zinc-200 group-hover:text-white">{g.label}</span>
                <span className="shrink-0 tabular-nums text-zinc-400">
                  {positive ? `acertou ${g.hits}` : `errou ${g.misses}`} de {g.hits + g.misses}{" "}
                  <strong className={cn("ml-1", positive ? "text-emerald-400" : "text-red-400")}>
                    {formatPercent(g.rate ?? 0)}
                  </strong>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * Todos os jogadores do recorte, inclusive os com 0% de acerto. As taxas usam
 * acertos e erros; o filtro de resultado só decide quem e o que aparece.
 */
export function PlayerRanking({
  players,
  scopeLabel,
  outcome,
  withoutPlayer,
}: {
  /** Já filtrados e ordenados. */
  players: XRayGroup[];
  /** Recorte atual, ex.: "Pontos 15+". */
  scopeLabel: string | null;
  outcome: OutcomeFilter;
  withoutPlayer: number;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const settled = players.filter((p) => p.rate !== null);
  const best = sortGroups(settled.filter((p) => isBeating(p.rate)), "RATE_DESC").slice(0, TOP);
  const worst = sortGroups(settled.filter((p) => !isBeating(p.rate)), "RATE_ASC").slice(0, TOP);

  const open = (key: string) => {
    const index = players.findIndex((p) => p.key === key);
    if (index >= limit) setLimit(index + 1);
    setExpanded(key);
    requestAnimationFrame(() =>
      document.getElementById(`xray-player-${index}`)?.scrollIntoView({ block: "start", behavior: "smooth" })
    );
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
      <div className="flex flex-col gap-2 border-b border-zinc-800 p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-50">
            <Users className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="min-w-0 break-words">Jogadores{scopeLabel ? `: ${scopeLabel}` : ""}</span>
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Toque em um jogador para ver cada acerto e erro por linha. O resultado em R$ soma os bilhetes em que ele
            apareceu.
          </p>
        </div>
        <span className="shrink-0 text-xs tabular-nums text-zinc-400">
          {players.length} {players.length === 1 ? "jogador" : "jogadores"}
        </span>
      </div>

      {players.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-zinc-500">
          Nenhum jogador para os filtros atuais. Tente outra linha ou retire algum filtro.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-1 divide-y divide-zinc-800 border-b border-zinc-800 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            <HighlightPanel
              title="Maior assertividade"
              hint="Acertam 50% ou mais"
              empty="Ninguém com 50% ou mais de acerto neste recorte."
              groups={best}
              positive
              onPick={open}
            />
            <HighlightPanel
              title="Não estão batendo"
              hint="Acertam menos de 50%"
              empty="Ninguém abaixo de 50% neste recorte."
              groups={worst}
              positive={false}
              onPick={open}
            />
          </div>

          <ul className="divide-y divide-zinc-800/70">
            {players.slice(0, limit).map((player, index) => {
              const isOpen = expanded === player.key;
              const sample = player.hits + player.misses;
              return (
                <li key={player.key} id={`xray-player-${index}`} className="scroll-mt-20">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setExpanded(isOpen ? null : player.key)}
                    className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_5.5rem_1rem] items-center gap-x-4 gap-y-2 px-5 py-3.5 text-left transition-colors hover:bg-zinc-950/50 sm:grid-cols-[minmax(0,1fr)_8rem_6.5rem_1rem]"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-zinc-100">{player.label}</p>
                      <p className="mt-0.5">
                        <HitsMisses stats={player} />
                        {sample > 0 && sample < SMALL_SAMPLE && (
                          <span className="text-xs text-amber-400"> · amostra pequena</span>
                        )}
                      </p>
                    </div>
                    <RateBar stats={player} />
                    <div className="order-last col-span-3 sm:order-none sm:col-span-1 sm:text-right">
                      <ProfitCell stats={player} />
                    </div>
                    <ChevronDown
                      className={cn("h-4 w-4 text-zinc-500 transition-transform", isOpen && "rotate-180")}
                    />
                  </button>
                  {isOpen && (
                    <div className="space-y-3 px-3 pb-4 sm:px-5">
                      {sortGroups(groupByLine(player.items), "ENTRIES")
                        .filter((line) => line.items.some((e) => matchesOutcome(e.outcome, outcome)))
                        .map((line) => (
                          <LineDetail key={line.key} line={line} outcome={outcome} />
                        ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {players.length > limit && (
            <button
              type="button"
              onClick={() => setLimit((n) => n + PAGE)}
              className="w-full cursor-pointer border-t border-zinc-800 px-5 py-3 text-xs font-semibold text-zinc-300 transition-colors hover:text-white"
            >
              Ver mais jogadores ({players.length - limit})
            </button>
          )}
        </>
      )}

      {withoutPlayer > 0 && (
        <p className="border-t border-zinc-800 px-5 py-3 text-xs text-zinc-500">
          <span className="tabular-nums">{withoutPlayer}</span>{" "}
          {withoutPlayer === 1
            ? "seleção sem jogador (time ou jogo) aparece"
            : "seleções sem jogador (time ou jogo) aparecem"}{" "}
          só na comparação de linhas e no histórico.
        </p>
      )}
    </section>
  );
}
