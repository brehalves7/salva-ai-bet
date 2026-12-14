import { ChevronDown } from "lucide-react";
import { SelectionStatusBadge } from "@/components/analytics/SelectionHistoryTable";
import { TicketBadge } from "@/components/analytics/TicketBadge";
import {
  matchesOutcome,
  pickSentence,
  ticketReturn,
  uniquePicks,
  type OutcomeFilter,
  type XRayEntry,
  type XRayPick,
} from "@/lib/analytics/xray";
import { ticketOutcome } from "@/lib/metrics";
import { BET_TYPE_LABELS } from "@/lib/bet-ui";
import { cn, formatBRL, formatOdd } from "@/lib/utils";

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

/** Um bilhete em que a jogada entrou, com a odd da seleção e a do bilhete. */
function PickTicket({ entry }: { entry: XRayEntry }) {
  const { sel, bet } = entry;
  const returned = ticketReturn(bet);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5">
      <div className="min-w-0 text-xs">
        <p className="flex flex-wrap items-center gap-2 text-zinc-200">
          <TicketBadge bet={bet} /> {BET_TYPE_LABELS[bet.type]}
        </p>
        {sel.ticketReason && <p className="mt-1 break-words text-[11px] text-zinc-500">{sel.ticketReason}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs tabular-nums">
        <Figure label="Odd da seleção" value={entry.odd !== null ? formatOdd(entry.odd) : "—"} />
        <Figure label="Odd do bilhete" value={formatOdd(bet.totalOdd)} />
        <Figure label="Valor" value={formatBRL(bet.stake)} />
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
      </div>
    </li>
  );
}

/** Situação dos bilhetes da jogada: "1 acertado, 3 perdidos". */
function ticketsText({ entries }: XRayPick) {
  const bets = Array.from(new Map(entries.map((e) => [e.bet.id, e.bet])).values());
  const won = bets.filter((b) => ticketOutcome(b) === "hit").length;
  const lost = bets.filter((b) => ticketOutcome(b) === "miss").length;
  const open = bets.length - won - lost;
  return [
    won > 0 && `${won} ${won === 1 ? "acertado" : "acertados"}`,
    lost > 0 && `${lost} ${lost === 1 ? "perdido" : "perdidos"}`,
    open > 0 && `${open} sem resultado`,
  ]
    .filter(Boolean)
    .join(", ");
}

function PickRow({ pick }: { pick: XRayPick }) {
  const { sel } = pick.entries[0];
  const settled = pick.entries.find((e) => e.outcome === pick.outcome) ?? pick.entries[0];
  return (
    <li>
      <details className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-zinc-900 [&::-webkit-details-marker]:hidden">
          <span className="block min-w-0 text-xs">
            <span
              className={cn(
                "block break-words font-semibold",
                pick.conflict
                  ? "text-amber-400"
                  : pick.outcome === "hit"
                    ? "text-emerald-400"
                    : pick.outcome === "miss"
                      ? "text-red-400"
                      : "text-zinc-300"
              )}
            >
              {pickSentence(pick)}
            </span>
            <span className="mt-0.5 block break-words tabular-nums text-zinc-400">
              {sel.matchName}, {dateFmt.format(new Date(sel.createdAt))}
            </span>
            <span className="mt-0.5 block break-words tabular-nums text-zinc-500">
              Presente em {pick.tickets} {pick.tickets === 1 ? "bilhete" : "bilhetes"}: {ticketsText(pick)}
            </span>
          </span>
          <span className="flex items-center gap-3">
            {!pick.conflict && <SelectionStatusBadge status={settled.sel.status} />}
            <ChevronDown className="h-4 w-4 text-zinc-500 transition-transform group-open:rotate-180" />
          </span>
        </summary>
        <ul className="divide-y divide-zinc-800/70 border-t border-zinc-800/70 bg-zinc-900/60">
          {pick.entries.map((entry) => (
            <PickTicket key={entry.sel.id} entry={entry} />
          ))}
        </ul>
      </details>
    </li>
  );
}

/** Jogadas sem repetição: cada jogo aparece uma vez e abre os bilhetes em que entrou. */
export function PickList({ entries, outcome = "ALL" }: { entries: XRayEntry[]; outcome?: OutcomeFilter }) {
  const picks = uniquePicks(entries).filter((p) => p.conflict || matchesOutcome(p.outcome, outcome));
  return (
    <ul className="divide-y divide-zinc-800/70">
      {picks.map((pick) => (
        <PickRow key={pick.key} pick={pick} />
      ))}
    </ul>
  );
}
