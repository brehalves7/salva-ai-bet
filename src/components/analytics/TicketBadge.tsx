import { Check, Clock, RotateCcw, X } from "lucide-react";
import { ticketOutcome } from "@/lib/metrics";
import { STATUS_LABELS } from "@/lib/bet-ui";
import type { BetView } from "@/lib/view-types";
import { cn } from "@/lib/utils";

/** Verde = bilhete acertado, vermelho = perdido, cinza = pendente ou anulado. */
export function TicketBadge({ bet }: { bet: Pick<BetView, "status" | "profit"> }) {
  const outcome = ticketOutcome(bet);
  const Icon = outcome === "hit" ? Check : outcome === "miss" ? X : bet.status === "VOID" ? RotateCcw : Clock;
  const plain = bet.status === "GREEN" || bet.status === "RED";
  const label = outcome === null ? (bet.status === "VOID" ? "Anulado" : "Pendente") : outcome === "hit" ? "Acertado" : "Perdido";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
        outcome === "hit"
          ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-400"
          : outcome === "miss"
            ? "border-red-500/30 bg-red-500/15 text-red-400"
            : "border-zinc-700 bg-zinc-800 text-zinc-300"
      )}
    >
      <Icon className="h-3 w-3" />
      {label}
      {outcome !== null && !plain && ` (${STATUS_LABELS[bet.status]})`}
    </span>
  );
}
