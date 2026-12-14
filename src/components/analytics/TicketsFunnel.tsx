"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, Ticket } from "lucide-react";
import { HitsOf } from "@/components/analytics/GroupStats";
import { SelectionStatusBadge } from "@/components/analytics/SelectionHistoryTable";
import { TicketBadge } from "@/components/analytics/TicketBadge";
import {
  isPartial,
  missBucket,
  summarizeTickets,
  type MissBucket,
  type XRayTicket,
} from "@/lib/analytics/tickets";
import { BET_TYPE_LABELS } from "@/lib/bet-ui";
import { cn, formatBRL, formatOdd, formatPercent } from "@/lib/utils";

const PAGE = 10;
const TOP_BREAKERS = 5;

type TicketFilter = "ALL" | "WON" | "LOST" | "PARTIAL" | "OPEN" | MissBucket;

const matchesFilter = (t: XRayTicket, filter: TicketFilter) => {
  if (filter === "ALL") return true;
  if (filter === "WON") return t.outcome === "hit";
  if (filter === "OPEN") return t.outcome === null;
  if (filter === "PARTIAL") return isPartial(t);
  if (filter === "LOST") return t.outcome === "miss";
  return t.outcome === "miss" && t.multiple && missBucket(t) === filter;
};

const BUCKET_LABELS: Record<MissBucket, string> = {
  ONE: "Faltou 1 perna",
  TWO: "Faltaram 2 pernas",
  MORE: "Faltaram 3 ou mais",
  NONE: "Sem detalhe do que errou",
};

const dateFmt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
});

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const toneOf = (value: number) => (value > 0 ? "text-emerald-400" : value < 0 ? "text-red-400" : undefined);

function Stat({ label, value, hint, className }: { label: string; value: ReactNode; hint: string; className?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-zinc-500">{label}</dt>
      <dd className={cn("text-xl font-bold tabular-nums text-zinc-100", className)}>{value}</dd>
      <dd className="text-xs tabular-nums text-zinc-500">{hint}</dd>
    </div>
  );
}

/** Um traço por perna, na ordem certas, erradas e sem resultado. */
function LegMeter({ ticket }: { ticket: XRayTicket }) {
  const legs = [
    ...Array<string>(ticket.hits).fill("bg-emerald-500"),
    ...Array<string>(ticket.misses).fill("bg-red-500"),
    ...Array<string>(ticket.pending + ticket.voids).fill("bg-zinc-700"),
  ];
  return (
    <span aria-hidden className="flex gap-0.5">
      {legs.map((tone, i) => (
        <span key={i} className={cn("h-1.5 min-w-0 max-w-5 flex-1 rounded-full", tone)} />
      ))}
    </span>
  );
}

function TicketDetail({ ticket }: { ticket: XRayTicket }) {
  return (
    <div className="space-y-3 px-3 pb-4 sm:px-5">
      {ticket.bet.status === "PENDING" && (
        <p className="text-xs tabular-nums text-zinc-400">
          Se bater tudo, volta {formatBRL(ticket.bet.potentialReturn)}.
        </p>
      )}
      {!ticket.detailed && (
        <p className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3 text-xs text-zinc-400">
          {ticket.games.length === 0 ? "Este bilhete foi salvo sem as pernas" : "Este bilhete foi salvo com uma perna só"},
          então não dá para saber quantas você acertou. Para ver o placar, edite o bilhete na Visão Geral e inclua cada
          seleção.
        </p>
      )}
      {ticket.games.map((game) => {
        const hits = game.legs.filter((l) => l.outcome === "hit").length;
        const settled = game.legs.filter((l) => l.outcome !== null).length;
        return (
          <div key={game.name} className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950/60">
            <p className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-zinc-800 px-4 py-2.5 text-xs">
              <span className="min-w-0 break-words font-semibold text-zinc-100">{game.name}</span>
              <span className="text-zinc-400">
                {settled > 0 ? (
                  <>
                    <HitsOf hits={hits} total={settled} /> {settled === 1 ? "certa" : "certas"}
                  </>
                ) : (
                  "sem resultado"
                )}
              </span>
            </p>
            <ul className="divide-y divide-zinc-800/70">
              {game.legs.map(({ sel, lineLabel, odd }) => {
                const who = sel.playerName ?? sel.teamName;
                return (
                  <li key={sel.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                    <div className="min-w-0 text-xs">
                      <p className="break-words font-semibold text-zinc-100">{who ?? lineLabel}</p>
                      {who && <p className="break-words tabular-nums text-zinc-300">{lineLabel}</p>}
                      {sel.market.trim() !== lineLabel && (
                        <p className="break-words text-[11px] text-zinc-500">{sel.market}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs tabular-nums text-zinc-400">
                      <span>
                        {odd !== null ? (
                          <>
                            Odd <strong className="text-zinc-100">{formatOdd(odd)}</strong>
                          </>
                        ) : (
                          "sem odd própria"
                        )}
                      </span>
                      <SelectionStatusBadge status={sel.status} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/** Funil dos bilhetes: acertados, perdidos e parciais, o que faltou e cada um aberto perna a perna. */
export function TicketsFunnel({
  tickets,
  visibleIds,
}: {
  /** Bilhetes com ao menos uma perna nos filtros; o placar é do bilhete inteiro. */
  tickets: XRayTicket[];
  /** Bilhetes que sobram no filtro de acertos ou erros: limita só a lista. */
  visibleIds: Set<string>;
}) {
  const [picked, setPicked] = useState<TicketFilter>("ALL");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const summary = summarizeTickets(tickets);
  // Mudar os filtros do Raio-X pode esvaziar a etapa escolhida.
  const filter = tickets.some((t) => matchesFilter(t, picked)) ? picked : "ALL";
  const list = tickets.filter((t) => visibleIds.has(t.bet.id) && matchesFilter(t, filter));

  const pick = (next: TicketFilter) => {
    setPicked(filter === next ? "ALL" : next);
    setLimit(PAGE);
  };

  const tabs: { value: TicketFilter; label: string; count: number }[] = [
    { value: "ALL", label: "Todos", count: summary.total },
    { value: "WON", label: "Acertados", count: summary.won },
    { value: "LOST", label: "Perdidos", count: summary.lost },
    { value: "PARTIAL", label: "Parciais", count: summary.partial },
    { value: "OPEN", label: "Pendentes ou anulados", count: summary.open },
  ];
  const buckets = (Object.keys(BUCKET_LABELS) as MissBucket[]).filter(
    (bucket) => bucket !== "NONE" || summary.buckets.NONE > 0
  );

  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
      <div className="border-b border-zinc-800 p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-50">
          <Ticket className="h-4 w-4 shrink-0 text-emerald-400" />
          Bilhetes
        </h2>
        <p className="mt-0.5 text-xs text-zinc-400">
          O placar mostra as pernas certas do total com resultado: 3 de 5 são 3 certas e 2 erradas. Parcial é o
          bilhete perdido com pelo menos uma perna certa.
        </p>
        {summary.total > 0 && (
          <dl className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat
              label="Acertados"
              value={String(summary.won)}
              hint={
                summary.ticketRate === null ? "nenhum liquidado" : `${formatPercent(summary.ticketRate)} dos liquidados`
              }
              className={summary.won > 0 ? "text-emerald-400" : undefined}
            />
            <Stat
              label="Perdidos"
              value={String(summary.lost)}
              hint={`${plural(summary.partial, "parcial", "parciais")}, com perna certa`}
              className={summary.lost > 0 ? "text-red-400" : undefined}
            />
            <Stat
              label="Pernas certas"
              value={<HitsOf hits={summary.hits} total={summary.hits + summary.misses} />}
              hint={
                summary.legRate === null
                  ? "nenhuma liquidada"
                  : `${plural(summary.misses, "errada", "erradas")}, ${formatPercent(summary.legRate)} de acerto`
              }
            />
            <Stat
              label="Resultado"
              value={summary.roi === null ? "—" : formatBRL(summary.profit, { showSign: true })}
              hint={summary.roi === null ? "sem bilhete liquidado" : `${formatPercent(summary.roi)} do apostado`}
              className={toneOf(summary.profit)}
            />
          </dl>
        )}
      </div>

      {summary.total === 0 ? (
        <p className="px-5 py-10 text-center text-sm text-zinc-500">
          Nenhum bilhete nos filtros atuais.
        </p>
      ) : (
        <>
          {summary.lostMultiples > 0 && (
            <div className="grid grid-cols-1 divide-y divide-zinc-800 border-b border-zinc-800 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
              <div className="p-5">
                <h3 className="text-sm font-semibold text-zinc-100">Quanto faltou nas múltiplas perdidas</h3>
                <ul className="-mx-2 mt-3 space-y-1">
                  {buckets.map((bucket) => {
                    const count = summary.buckets[bucket];
                    return (
                      <li key={bucket}>
                        <button
                          type="button"
                          disabled={count === 0}
                          aria-pressed={filter === bucket}
                          onClick={() => pick(bucket)}
                          className={cn(
                            "grid w-full grid-cols-[minmax(0,1fr)_6rem_2rem] items-center gap-3 rounded-lg px-2 py-1.5 text-left text-xs transition-colors",
                            count > 0 && "cursor-pointer hover:bg-zinc-950/60",
                            filter === bucket && "bg-emerald-500/10"
                          )}
                        >
                          <span className={count > 0 ? "text-zinc-200" : "text-zinc-500"}>{BUCKET_LABELS[bucket]}</span>
                          <span className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
                            <span
                              className="block h-full rounded-full bg-amber-400"
                              style={{ width: `${(count / summary.lostMultiples) * 100}%` }}
                            />
                          </span>
                          <span className="text-right font-semibold tabular-nums text-zinc-200">{count}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <div className="p-5">
                <h3 className="text-sm font-semibold text-zinc-100">Mercados que mais derrubam</h3>
                {summary.breakers.length === 0 ? (
                  <p className="mt-3 text-xs text-zinc-500">Nenhuma perna marcada como erro.</p>
                ) : (
                  <ol className="mt-3 space-y-1">
                    {summary.breakers.slice(0, TOP_BREAKERS).map((g) => (
                      <li key={g.key} className="flex items-baseline justify-between gap-3 py-1.5 text-xs">
                        <span className="min-w-0 break-words text-zinc-200">{g.label}</span>
                        <span className="shrink-0 tabular-nums text-zinc-400">
                          <strong className="text-red-400">{plural(g.ticketMisses, "erro", "erros")}</strong>
                          {" · "}
                          <span className="text-emerald-400">{plural(g.ticketHits, "acerto", "acertos")}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          )}

          <div
            role="group"
            aria-label="Situação do bilhete"
            className="flex flex-wrap gap-2 border-b border-zinc-800 p-4 sm:px-5"
          >
            {tabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                disabled={tab.count === 0}
                aria-pressed={filter === tab.value}
                onClick={() => pick(tab.value)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums transition-colors",
                  filter === tab.value
                    ? "border-zinc-600 bg-zinc-700 text-zinc-50"
                    : "border-zinc-800 text-zinc-400 enabled:cursor-pointer enabled:hover:text-zinc-100 disabled:opacity-50"
                )}
              >
                {tab.label} ({tab.count})
              </button>
            ))}
          </div>

          {list.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-zinc-500">
              Nenhum bilhete com esse resultado nos filtros atuais.
            </p>
          ) : (
            <ul className="divide-y divide-zinc-800/70">
              {list.slice(0, limit).map((ticket) => {
                const { bet } = ticket;
                const isOpen = expanded === bet.id;
                const settled = ticket.hits + ticket.misses;
                return (
                  <li key={bet.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setExpanded(isOpen ? null : bet.id)}
                      className="grid w-full cursor-pointer grid-cols-[6.5rem_minmax(0,1fr)_1rem] items-center gap-x-4 gap-y-2 px-5 py-3.5 text-left transition-colors hover:bg-zinc-950/50 sm:grid-cols-[7rem_minmax(0,1fr)_auto_1rem]"
                    >
                      <span className="block space-y-1.5">
                        <span className="block text-sm font-bold tabular-nums text-zinc-50">
                          {!ticket.detailed ? (
                            "Sem placar"
                          ) : settled > 0 ? (
                            <HitsOf hits={ticket.hits} total={settled} />
                          ) : (
                            "Sem resultado"
                          )}
                        </span>
                        <LegMeter ticket={ticket} />
                        {isPartial(ticket) && <span className="block text-[11px] text-amber-400">parcial</span>}
                      </span>
                      <span className="block min-w-0 text-xs">
                        <span className="block break-words font-semibold text-zinc-100">
                          {ticket.games[0]?.name ?? "Seleções não discriminadas"}
                          {ticket.games.length > 1 && ` e mais ${plural(ticket.games.length - 1, "jogo", "jogos")}`}
                        </span>
                        <span className="block break-words tabular-nums text-zinc-400">
                          {BET_TYPE_LABELS[bet.type]}, {dateFmt.format(new Date(bet.createdAt))}
                          {ticket.players > 0 && `, ${plural(ticket.players, "jogador", "jogadores")}`}
                        </span>
                        {settled > 0 && ticket.voids + ticket.pending > 0 && (
                          <span className="block tabular-nums text-zinc-500">
                            {[
                              ticket.pending > 0 && plural(ticket.pending, "perna pendente", "pernas pendentes"),
                              ticket.voids > 0 && plural(ticket.voids, "perna anulada", "pernas anuladas"),
                            ]
                              .filter(Boolean)
                              .join(", ")}
                          </span>
                        )}
                      </span>
                      <span className="order-last col-span-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums sm:order-none sm:col-span-1 sm:flex-col sm:items-end">
                        <span className="flex items-center gap-2">
                          <TicketBadge bet={bet} />
                          {ticket.outcome !== null && (
                            <strong className={toneOf(bet.profit)}>{formatBRL(bet.profit, { showSign: true })}</strong>
                          )}
                        </span>
                        <span className="text-zinc-400">
                          Odd <strong className="text-zinc-100">{formatOdd(bet.totalOdd)}</strong>, {formatBRL(bet.stake)}
                        </span>
                      </span>
                      <ChevronDown
                        className={cn("h-4 w-4 text-zinc-500 transition-transform", isOpen && "rotate-180")}
                      />
                    </button>
                    {isOpen && <TicketDetail ticket={ticket} />}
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
              Ver mais bilhetes ({list.length - limit})
            </button>
          )}
        </>
      )}
    </section>
  );
}
