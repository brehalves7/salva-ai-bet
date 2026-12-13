import type { SelectionView } from "@/lib/view-types";
import { MARKET_CATEGORY_LABELS } from "@/components/analytics/XRayFilterBar";
import { formatOdd } from "@/lib/utils";
import { BET_TYPE_LABELS } from "@/lib/bet-ui";
import { Check, X, Clock, RotateCcw } from "lucide-react";

interface SelectionHistoryTableProps {
  selections: SelectionView[];
}

export function SelectionStatusBadge({ status }: { status: SelectionView["status"] }) {
  if (status === "GREEN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-400">
        BATEU <Check className="h-3 w-3" />
      </span>
    );
  }
  if (status === "RED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-bold text-red-400">
        ERROU <X className="h-3 w-3" />
      </span>
    );
  }
  if (status === "HALF_GREEN") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
        ½ BATEU <Check className="h-3 w-3" />
      </span>
    );
  }
  if (status === "HALF_RED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-0.5 text-[11px] font-bold text-red-300">
        ½ ERROU <X className="h-3 w-3" />
      </span>
    );
  }
  if (status === "CASHOUT") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
        CASHOUT
      </span>
    );
  }
  if (status === "VOID") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 text-[11px] font-bold text-zinc-300">
        <RotateCcw className="h-3 w-3" /> VOID
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-400">
      <Clock className="h-3 w-3" /> PENDENTE
    </span>
  );
}

function TicketStatusCell({ sel }: { sel: SelectionView }) {
  if (sel.ticketStatus === "GREEN") {
    return (
      <div className="flex flex-col items-end gap-0.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-400">
          GREEN <Check className="h-3 w-3" />
        </span>
        <span className="text-[10px] text-zinc-500">{BET_TYPE_LABELS[sel.ticketType]}</span>
      </div>
    );
  }

  if (sel.ticketStatus === "RED") {
    return (
      <div className="flex flex-col items-end gap-0.5 max-w-[230px] ml-auto">
        <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/15 px-2 py-0.5 text-[11px] font-bold text-red-400">
          RED <X className="h-3 w-3" />
        </span>
        {sel.ticketReason && (
          <span className="text-[10px] text-zinc-400 text-right leading-snug">
            {sel.ticketReason}
          </span>
        )}
      </div>
    );
  }

  if (sel.ticketStatus === "CASHOUT") {
    return (
      <div className="flex flex-col items-end gap-0.5">
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
          CASHOUT
        </span>
        {sel.ticketReason && (
          <span className="text-[10px] text-zinc-400 text-right">
            {sel.ticketReason}
          </span>
        )}
      </div>
    );
  }

  if (sel.ticketStatus === "HALF_GREEN" || sel.ticketStatus === "HALF_RED") {
    const isGreen = sel.ticketStatus === "HALF_GREEN";
    return (
      <span
        className={
          isGreen
            ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold text-emerald-300"
            : "inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2 py-0.5 text-[11px] font-bold text-red-300"
        }
      >
        {isGreen ? "½ GREEN" : "½ RED"}
      </span>
    );
  }

  if (sel.ticketStatus === "VOID") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] font-bold text-zinc-300">
        VOID
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[11px] font-bold text-amber-400">
      PENDENTE
    </span>
  );
}

export function SelectionHistoryTable({
  selections,
}: SelectionHistoryTableProps) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 overflow-hidden">
      <div className="border-b border-zinc-800 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-zinc-50">
            Histórico Granular de Seleções
          </h3>
          <p className="text-xs text-zinc-400">
            100% das pernas registradas com comparação direta entre acerto no
            campo e resultado financeiro do bilhete.
          </p>
        </div>
        <span className="text-xs font-mono text-zinc-400 tabular-nums">
          {selections.length} seleções exibidas
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-zinc-800 bg-zinc-950/60 text-[11px] uppercase tracking-wider text-zinc-500">
            <tr>
              <th className="px-5 py-3.5 font-semibold">Evento</th>
              <th className="px-4 py-3.5 font-semibold">Mercado / Linha</th>
              <th className="px-4 py-3.5 font-semibold">Categoria</th>
              <th className="px-4 py-3.5 font-semibold text-right">Odd</th>
              <th className="px-4 py-3.5 font-semibold text-center">
                Status Seleção
              </th>
              <th className="px-5 py-3.5 font-semibold text-right">
                Status Bilhete
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {selections.length === 0 ? (
              <tr>
                <td
                  colSpan={6}
                  className="px-5 py-12 text-center text-sm text-zinc-500"
                >
                  Nenhuma seleção encontrada para os filtros selecionados.
                </td>
              </tr>
            ) : (
              selections.map((sel) => (
                <tr
                  key={sel.id}
                  className="hover:bg-zinc-950/50 transition-colors"
                >
                  <td className="px-5 py-4">
                    <p className="font-semibold text-zinc-100">
                      {sel.matchName}
                    </p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      {sel.league ?? sel.sport}
                      {sel.teamName ? ` • ${sel.teamName}` : ""}
                      {sel.playerName ? ` • ${sel.playerName}` : ""}
                    </p>
                  </td>

                  <td className="px-4 py-4">
                    <p className="font-medium text-zinc-200">{sel.market}</p>
                    {sel.lineValue !== null && (
                      <span className="mt-0.5 inline-block font-mono text-[10px] text-zinc-400 tabular-nums">
                        Linha: {sel.lineValue}
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-4">
                    <span className="rounded-md border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
                      {MARKET_CATEGORY_LABELS[sel.marketCategory]}
                    </span>
                  </td>

                  <td className="px-4 py-4 text-right font-mono font-semibold text-zinc-100 tabular-nums">
                    {sel.odd !== null ? formatOdd(sel.odd) : "—"}
                  </td>

                  <td className="px-4 py-4 text-center">
                    <SelectionStatusBadge status={sel.status} />
                  </td>

                  <td className="px-5 py-4 text-right">
                    <TicketStatusCell sel={sel} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
