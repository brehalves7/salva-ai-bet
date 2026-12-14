"use client";

import { useState } from "react";
import { ChevronDown, Shield } from "lucide-react";
import { ExposureText, HitsMisses, ProfitCell, RateBar, SampleNote } from "@/components/analytics/GroupStats";
import { PickList } from "@/components/analytics/PickList";
import { summarize, type OutcomeFilter, type XRayTeam } from "@/lib/analytics/xray";
import type { MatchSummary } from "@/lib/sports-providers/service";
import { formatKickoff } from "@/lib/sports-ui";
import { cn } from "@/lib/utils";

const PAGE = 10;

function TodayTag({ match }: { match: MatchSummary | undefined }) {
  if (!match) return null;
  return (
    <span
      className={cn(
        "whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums",
        match.isMock
          ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
          : "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
      )}
    >
      {match.isMock ? "demonstração" : "joga hoje"} {formatKickoff(match.startsAt)}
    </span>
  );
}

const ROW =
  "grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_6.5rem_1rem] items-center gap-x-4 gap-y-2 text-left transition-colors hover:bg-zinc-950/50 sm:grid-cols-[minmax(0,1fr)_8rem_6.5rem_1rem]";

function TeamDetail({
  team,
  outcome,
  activePlayer,
  onPickPlayer,
}: {
  team: XRayTeam;
  outcome: OutcomeFilter;
  activePlayer: string;
  onPickPlayer: (key: string) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const rows = [
    ...team.players,
    ...(team.ownItems.length > 0
      ? [{ key: "", label: "Apostas no time ou no jogo", items: team.ownItems, confirmed: true, ...summarize(team.ownItems) }]
      : []),
  ];
  return (
    <ul className="mx-3 mb-4 divide-y divide-zinc-800 overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/60 sm:mx-5">
      {rows.map((row) => {
        const isOpen = expanded === row.key;
        return (
          <li key={row.key}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setExpanded(isOpen ? null : row.key)}
              className={cn(ROW, "px-4 py-3")}
            >
              <span className="block min-w-0">
                <span className="block break-words text-xs font-semibold text-zinc-100">{row.label}</span>
                <span className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <HitsMisses stats={row} />
                  <ExposureText stats={row} />
                  {!row.confirmed && <span className="text-xs text-amber-400">time a confirmar</span>}
                </span>
              </span>
              <RateBar stats={row} />
              <span className="order-last col-span-3 block sm:order-none sm:col-span-1 sm:text-right">
                <ProfitCell stats={row} />
              </span>
              <ChevronDown className={cn("h-4 w-4 text-zinc-500 transition-transform", isOpen && "rotate-180")} />
            </button>
            {isOpen && (
              <div className="border-t border-zinc-800">
                {row.key && (
                  <button
                    type="button"
                    onClick={() => onPickPlayer(row.key)}
                    className="cursor-pointer px-4 pt-3 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                  >
                    {activePlayer === row.key ? "Tirar o filtro deste jogador" : "Filtrar o Raio-X por este jogador"}
                  </button>
                )}
                <PickList entries={row.items} outcome={outcome} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Times → jogadores → jogos e bilhetes. */
export function TeamFunnel({
  teams,
  today,
  outcome,
  activeTeam,
  activePlayer,
  withoutTeam,
  onPickTeam,
  onPickPlayer,
}: {
  /** Já filtrados e ordenados. */
  teams: XRayTeam[];
  /** Chave do time → jogo de hoje. */
  today: Map<string, MatchSummary>;
  outcome: OutcomeFilter;
  activeTeam: string;
  activePlayer: string;
  /** Seleções em que o nome do jogo não traz os times. */
  withoutTeam: number;
  onPickTeam: (key: string) => void;
  onPickPlayer: (key: string) => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [onlyToday, setOnlyToday] = useState(false);

  const playing = teams.filter((t) => today.has(t.key));
  const filtering = onlyToday && playing.length > 0;
  const list = filtering ? playing : teams;
  const unconfirmed = teams.some((t) => t.players.some((p) => !p.confirmed));

  return (
    <section id="raio-x-times" className="scroll-mt-20 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
      <div className="flex flex-col gap-3 border-b border-zinc-800 p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-50">
            <Shield className="h-4 w-4 shrink-0 text-emerald-400" />
            Times, jogadores e bilhetes
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Abra um time para ver os jogadores dele, e um jogador para ver cada jogo e os bilhetes em que entrou.
            {unconfirmed &&
              " “Time a confirmar” é quando as apostas não dizem em qual dos dois times do confronto o jogador está; ele aparece nos dois."}
          </p>
        </div>
        {playing.length > 0 && (
          <button
            type="button"
            aria-pressed={filtering}
            onClick={() => setOnlyToday((v) => !v)}
            className={cn(
              "shrink-0 cursor-pointer self-start rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors",
              filtering
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
                : "border-zinc-800 text-zinc-400 hover:text-zinc-100"
            )}
          >
            Só quem joga hoje ({playing.length})
          </button>
        )}
      </div>

      {list.length === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-zinc-500">Nenhum time para os filtros atuais.</p>
      ) : (
        <ul className="divide-y divide-zinc-800/70">
          {list.slice(0, limit).map((team) => {
            const isOpen = expanded === team.key;
            return (
              <li key={team.key}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setExpanded(isOpen ? null : team.key)}
                  className={cn(ROW, "px-5 py-3.5")}
                >
                  <span className="block min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 break-words text-sm font-semibold text-zinc-100">{team.label}</span>
                      <TodayTag match={today.get(team.key)} />
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                      <span className="text-xs tabular-nums text-zinc-300">
                        {team.players.length} {team.players.length === 1 ? "jogador" : "jogadores"}
                      </span>
                      <HitsMisses stats={team} />
                      <ExposureText stats={team} />
                      <SampleNote stats={team} />
                    </span>
                  </span>
                  <RateBar stats={team} />
                  <span className="order-last col-span-3 block sm:order-none sm:col-span-1 sm:text-right">
                    <ProfitCell stats={team} />
                  </span>
                  <ChevronDown className={cn("h-4 w-4 text-zinc-500 transition-transform", isOpen && "rotate-180")} />
                </button>
                {isOpen && (
                  <>
                    <button
                      type="button"
                      onClick={() => onPickTeam(team.key)}
                      className="mb-3 cursor-pointer px-5 text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                    >
                      {activeTeam === team.key ? "Tirar o filtro deste time" : "Filtrar o Raio-X por este time"}
                    </button>
                    <TeamDetail team={team} outcome={outcome} activePlayer={activePlayer} onPickPlayer={onPickPlayer} />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {list.length > limit && (
        <button
          type="button"
          onClick={() => setLimit((n) => n + PAGE)}
          className="w-full cursor-pointer border-t border-zinc-800 px-5 py-3 text-xs font-semibold text-zinc-300 transition-colors hover:text-white"
        >
          Ver mais times ({list.length - limit})
        </button>
      )}

      {withoutTeam > 0 && (
        <p className="border-t border-zinc-800 px-5 py-3 text-xs text-zinc-500">
          <span className="tabular-nums">{withoutTeam}</span>{" "}
          {withoutTeam === 1 ? "seleção ficou de fora" : "seleções ficaram de fora"} porque o nome do jogo não traz os
          dois times. Escreva como “Lakers x Celtics” ao registrar.
        </p>
      )}
    </section>
  );
}
