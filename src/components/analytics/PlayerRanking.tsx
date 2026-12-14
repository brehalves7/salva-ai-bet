"use client";

import { useState } from "react";
import { ChevronDown, CircleX, TrendingDown, TrendingUp, Users, type LucideIcon } from "lucide-react";
import {
  DeltaText,
  ExposureText,
  HitsMisses,
  HitsOf,
  ProfitCell,
  RateBar,
  rateTone,
  SampleNote,
} from "@/components/analytics/GroupStats";
import { PickList } from "@/components/analytics/PickList";
import {
  averageMark,
  groupByLine,
  highlightPlayers,
  isBeating,
  matchesOutcome,
  playerStyle,
  rateDelta,
  settledOf,
  sortGroups,
  type OutcomeFilter,
  type PlayerAverages,
  type PlayerStyle,
  type XRayGroup,
} from "@/lib/analytics/xray";
import { cn, formatBRL, formatPercent } from "@/lib/utils";

const PAGE = 20;
const TOP = 5;
/** Mercados no resumo do jogador; o resto aparece ao abrir. */
const CHIPS = 5;

function Figure({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <span className="block">
      <span className="block text-[10px] text-zinc-500">{label}</span>
      <span className={cn("block font-semibold text-zinc-200", className)}>{value}</span>
    </span>
  );
}

function LineDetail({ line, outcome }: { line: XRayGroup; outcome: OutcomeFilter }) {
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/60">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-zinc-800 px-4 py-2.5">
        <p className="min-w-0 break-words text-xs font-semibold text-zinc-100">{line.label}</p>
        <p className="flex flex-wrap items-center gap-x-3">
          <HitsMisses stats={line} />
          <ExposureText stats={line} />
          <span className={cn("text-xs font-bold tabular-nums", rateTone(line.rate))}>
            {line.rate === null ? "—" : formatPercent(line.rate)}
          </span>
        </p>
      </div>
      <PickList entries={line.items} outcome={outcome} />
    </div>
  );
}

const avgText = (value: number | null) => (value === null ? "—" : value.toFixed(1).replace(".", ","));
const moneyText = (value: number | null) => (value === null ? "—" : formatBRL(value, { showSign: true }));

/** "Pontos, 63% das apostas únicas"; com empate no topo, o estilo é variado. */
function styleText({ leaders, share }: PlayerStyle) {
  if (leaders.length === 0) return null;
  if (leaders.length > 2) return "Variado, sem mercado predominante";
  if (leaders.length === 2) return `Divide entre ${leaders[0].label} e ${leaders[1].label}`;
  return `${leaders[0].label}, ${formatPercent(share, 0)} das apostas únicas`;
}

/** Mercados em uma linha ("Pontos 7 de 8"), para o resumo do jogador ainda fechado. */
function MarketChips({ stats }: { stats: XRayGroup[] }) {
  const extra = stats.length - CHIPS;
  return (
    <span className="mt-1.5 flex flex-wrap gap-1.5">
      {stats.slice(0, CHIPS).map((g) => (
        <span
          key={g.key}
          className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] tabular-nums text-zinc-300"
        >
          {g.label}{" "}
          {g.rate === null ? (
            <span className="text-zinc-500">sem resultado</span>
          ) : (
            <HitsOf hits={g.hits} total={settledOf(g)} />
          )}
        </span>
      ))}
      {extra > 0 && <span className="py-0.5 text-[11px] tabular-nums text-zinc-500">mais {extra}</span>}
    </span>
  );
}

/** Um mercado do jogador ao lado da média de todos os jogadores naquele mercado. */
function MarketCard({
  group,
  averages,
  active,
  onToggle,
}: {
  group: XRayGroup;
  averages: PlayerAverages;
  active: boolean;
  onToggle: () => void;
}) {
  const average = averages.stats.find((a) => a.stat === group.items[0].stat);
  const compared = average?.comparable ? average : undefined;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onToggle}
      className={cn(
        "cursor-pointer space-y-3 rounded-xl border p-4 text-left transition-colors",
        active ? "border-emerald-500/50 bg-emerald-500/10" : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
      )}
    >
      <span className="block">
        <span className="block break-words text-sm font-semibold text-zinc-100">{group.label}</span>
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-xs tabular-nums text-zinc-500">
            {group.games} {group.games === 1 ? "jogo" : "jogos"}, {group.tickets}{" "}
            {group.tickets === 1 ? "bilhete" : "bilhetes"}
          </span>
          <SampleNote stats={group} />
        </span>
      </span>
      <RateBar stats={group} />
      <span className="block">
        <HitsMisses stats={group} />
        <span className="block">
          {compared ? (
            <DeltaText delta={rateDelta(group, compared)} of="da média do mercado" />
          ) : (
            <span className="text-xs text-zinc-500">sem outro jogador para comparar</span>
          )}
        </span>
      </span>
      <span className="grid grid-cols-2 gap-3 text-xs tabular-nums">
        <span>
          <Figure label="Linha média" value={avgText(averageMark(group.items))} />
          {compared && <span className="block text-zinc-500">geral {avgText(compared.avgMark)}</span>}
        </span>
        <span>
          <Figure
            label="Resultado"
            value={group.roi === null ? "—" : moneyText(group.profit)}
            className={group.profit > 0 ? "text-emerald-400" : group.profit < 0 ? "text-red-400" : undefined}
          />
          {group.avgProfit !== null && (
            <span className="block text-zinc-500">{moneyText(group.avgProfit)} por bilhete</span>
          )}
        </span>
      </span>
    </button>
  );
}

/** Funil do jogador: mercados, depois as linhas do mercado escolhido e cada acerto e erro. */
function PlayerDetail({
  style,
  averages,
  outcome,
}: {
  style: PlayerStyle;
  averages: PlayerAverages;
  outcome: OutcomeFilter;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  // Um filtro novo pode tirar do recorte o mercado escolhido.
  const market = style.stats.find((g) => g.key === picked);
  const items = market ? market.items : style.stats.flatMap((g) => g.items);
  const lines = sortGroups(groupByLine(items), "ENTRIES").filter((line) =>
    line.items.some((e) => matchesOutcome(e.outcome, outcome))
  );

  return (
    <div className="space-y-3 px-3 pb-4 sm:px-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {style.stats.map((group) => (
          <MarketCard
            key={group.key}
            group={group}
            averages={averages}
            active={group.key === market?.key}
            onToggle={() => setPicked(group.key === market?.key ? null : group.key)}
          />
        ))}
      </div>
      {style.stats.length > 1 && (
        <p className="text-xs text-zinc-500">
          {market
            ? `Mostrando só ${market.label}. Toque de novo no mercado para ver todos.`
            : "Toque em um mercado para ver só as linhas dele."}
        </p>
      )}
      {lines.map((line) => (
        <LineDetail key={line.key} line={line} outcome={outcome} />
      ))}
    </div>
  );
}

function HighlightPanel({
  title,
  hint,
  empty,
  groups,
  icon: Icon,
  metric,
  onPick,
}: {
  title: string;
  hint: string;
  empty: string;
  groups: XRayGroup[];
  icon: LucideIcon;
  /** Número em destaque: taxa de acerto ou total de erros. */
  metric: "HIT_RATE" | "MISSES";
  onPick: (key: string) => void;
}) {
  const tone = (g: XRayGroup) =>
    metric === "HIT_RATE" && isBeating(g.rate) ? "text-emerald-400" : "text-red-400";
  return (
    <div className="p-5">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
        <Icon className={cn("h-4 w-4", groups[0] ? tone(groups[0]) : "text-zinc-500")} />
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
                <span className="min-w-0 break-words font-medium text-zinc-200 group-hover:text-white">
                  {g.label} <SampleNote stats={g} />
                </span>
                <span className="shrink-0 tabular-nums text-zinc-400">
                  {metric === "HIT_RATE" ? (
                    <>
                      acertou {g.hits} de {settledOf(g)}{" "}
                      <strong className={cn("ml-1", tone(g))}>{formatPercent(g.rate ?? 0)}</strong>
                    </>
                  ) : (
                    <>
                      <strong className="text-red-400">
                        {g.misses} {g.misses === 1 ? "erro" : "erros"}
                      </strong>
                      {" · "}
                      <span className="text-emerald-400">
                        {g.hits} {g.hits === 1 ? "acerto" : "acertos"}
                      </span>
                    </>
                  )}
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
  averages,
  scopeLabel,
  outcome,
  withoutPlayer,
}: {
  /** Já filtrados e ordenados. */
  players: XRayGroup[];
  averages: PlayerAverages;
  /** Recorte atual, ex.: "Pontos 15+". */
  scopeLabel: string | null;
  outcome: OutcomeFilter;
  withoutPlayer: number;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const best = highlightPlayers(players, "BEST").slice(0, TOP);
  const mostMisses = highlightPlayers(players, "MISSES").slice(0, TOP);
  const cold = highlightPlayers(players, "COLD").slice(0, TOP);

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
            A mesma linha no mesmo jogo conta uma vez, mesmo em vários bilhetes. Toque em um jogador para ver cada
            jogo e os bilhetes dele. O R$ soma os bilhetes em que ele apareceu.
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
          <div className="grid grid-cols-1 divide-y divide-zinc-800 border-b border-zinc-800 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            <HighlightPanel
              title="Quem mais acerta"
              hint="Maior taxa, com 50% ou mais de acerto"
              empty="Ninguém com 50% ou mais de acerto neste recorte."
              groups={best}
              icon={TrendingUp}
              metric="HIT_RATE"
              onPick={open}
            />
            <HighlightPanel
              title="Quem mais erra"
              hint="Maior número de erros, qualquer que seja a taxa"
              empty="Nenhum erro neste recorte."
              groups={mostMisses}
              icon={CircleX}
              metric="MISSES"
              onPick={open}
            />
            <HighlightPanel
              title="Quem não bate"
              hint="Menor taxa, abaixo de 50% de acerto"
              empty="Ninguém abaixo de 50% neste recorte."
              groups={cold}
              icon={TrendingDown}
              metric="HIT_RATE"
              onPick={open}
            />
          </div>

          <ul className="divide-y divide-zinc-800/70">
            {players.slice(0, limit).map((player, index) => {
              const isOpen = expanded === player.key;
              const style = playerStyle(player.items);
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
                      <p className="mt-0.5 break-words text-xs tabular-nums text-zinc-300">{styleText(style)}</p>
                      <p className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        <HitsMisses stats={player} />
                        <ExposureText stats={player} />
                        <DeltaText delta={rateDelta(player, averages.overall)} />
                        <SampleNote stats={player} />
                      </p>
                      <MarketChips stats={style.stats} />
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
                    <PlayerDetail style={style} averages={averages} outcome={outcome} />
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
