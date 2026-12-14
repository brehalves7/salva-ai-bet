"use client";

import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { HitsOf } from "@/components/analytics/GroupStats";
import { settledOf } from "@/lib/analytics/xray";
import type { TodayGame, TodaySide } from "@/lib/analytics/today";
import type { MatchSummary } from "@/lib/sports-providers/service";
import { formatKickoff, MATCH_STATUS_LABELS } from "@/lib/sports-ui";

const PLAYERS = 8;

export type TodayState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; matches: MatchSummary[]; demo: boolean };

function Side({
  side,
  onPickTeam,
  onPickPlayer,
}: {
  side: TodaySide;
  onPickTeam: (key: string) => void;
  onPickPlayer: (key: string) => void;
}) {
  const { team, history } = side;
  if (!history) {
    return (
      <div className="min-w-0 text-xs">
        <p className="break-words font-semibold text-zinc-400">{team.label}</p>
        <p className="mt-1 text-zinc-500">Você ainda não apostou neste time.</p>
      </div>
    );
  }
  const extra = history.players.length - PLAYERS;
  return (
    <div className="min-w-0 text-xs">
      <button
        type="button"
        onClick={() => onPickTeam(team.key)}
        className="cursor-pointer break-words text-left font-semibold text-zinc-100 underline decoration-zinc-700 underline-offset-4 hover:decoration-emerald-400"
      >
        {team.label}
      </button>
      <p className="mt-1 tabular-nums text-zinc-400">
        <HitsOf hits={history.hits} total={settledOf(history)} /> certas, em {history.tickets}{" "}
        {history.tickets === 1 ? "bilhete" : "bilhetes"}
      </p>
      {history.players.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {history.players.slice(0, PLAYERS).map((p) => (
            <li key={p.key}>
              <button
                type="button"
                onClick={() => onPickPlayer(p.key)}
                className="cursor-pointer rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-left text-[11px] text-zinc-200 transition-colors hover:border-zinc-600"
              >
                {p.label} <HitsOf hits={p.hits} total={settledOf(p)} />
                {!p.confirmed && <span className="text-amber-400"> time a confirmar</span>}
              </button>
            </li>
          ))}
          {extra > 0 && <li className="py-1 text-[11px] tabular-nums text-zinc-500">mais {extra}</li>}
        </ul>
      )}
    </div>
  );
}

/** Agenda de hoje (mesma fonte e cache do Radar) cruzada com o histórico do usuário. */
export function TodayPanel({
  state,
  games,
  onPickTeam,
  onPickPlayer,
}: {
  state: TodayState;
  /** Só os jogos com time do histórico. */
  games: TodayGame[];
  onPickTeam: (key: string) => void;
  onPickPlayer: (key: string) => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800 p-5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-50">
            <CalendarClock className="h-4 w-4 shrink-0 text-emerald-400" />
            Do seu histórico, jogam hoje
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Times e jogadores em que você já apostou e que estão na agenda do dia. Toque em um para filtrar o Raio-X.
          </p>
        </div>
        <Link href="/dashboard/radar" className="text-xs font-semibold text-emerald-400 hover:text-emerald-300">
          Abrir Radar
        </Link>
      </div>

      {state.status === "ready" && state.demo && (
        <p className="border-b border-zinc-800 px-5 py-3 text-xs text-amber-400">
          Há jogos de demonstração nesta lista, porque a agenda real não está disponível agora. Eles aparecem marcados
          e não são partidas de verdade.
        </p>
      )}

      {games.length === 0 ? (
        <p role="status" className="px-5 py-8 text-center text-sm text-zinc-500">
          {state.status === "loading"
            ? "Carregando a agenda de hoje."
            : state.status === "error"
              ? "Não foi possível carregar a agenda agora. O resto do Raio-X segue normal."
              : state.matches.length === 0
                ? "Nenhum jogo na agenda de hoje."
                : `Nenhum time do seu histórico joga hoje. A agenda tem ${state.matches.length} ${
                    state.matches.length === 1 ? "jogo" : "jogos"
                  }.`}
        </p>
      ) : (
        <ul className="divide-y divide-zinc-800/70">
          {games.map(({ match, sides }) => (
            <li key={match.id} className="space-y-3 px-5 py-4">
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs tabular-nums text-zinc-400">
                <strong className="text-sm text-zinc-50">{formatKickoff(match.startsAt)}</strong>
                <span className="break-words">{match.leagueName}</span>
                {match.status !== "SCHEDULED" && <span>{MATCH_STATUS_LABELS[match.status]}</span>}
                {match.isMock && <span className="text-amber-400">demonstração</span>}
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {sides.map((side) => (
                  <Side key={side.team.key} side={side} onPickTeam={onPickTeam} onPickPlayer={onPickPlayer} />
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
