"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Plus, Scale, Settings2, Trophy, Wallet } from "lucide-react";
import { BankrollDialog } from "@/components/bets/BankrollDialog";
import { BANKROLL_TYPE_LABELS } from "@/lib/bankroll-ui";
import { AUDIT_MIN_TICKETS, type AuditVerdict } from "@/lib/metrics";
import type { BankrollView } from "@/lib/view-types";
import { cn, formatBRL, formatPercent, formatUnits } from "@/lib/utils";

/** Linha já calculada no servidor (computeTipsterAudit). */
export interface AuditRow {
  bankroll: BankrollView;
  settledProfit: number;
  ticketTotal: number;
  pendingCount: number;
  ticketHitRate: number;
  roi: number;
  totalProfit: number;
  totalUnitsProfit: number;
  longestRedStreak: number;
  months: number;
  subscriptionTotal: number;
  netProfit: number;
  netUnitsProfit: number;
  verdict: AuditVerdict;
}

function signClass(value: number) {
  return value > 0 ? "text-emerald-400" : value < 0 ? "text-red-400" : "text-zinc-300";
}

function VerdictBadge({ row }: { row: AuditRow }) {
  const paid = row.bankroll.subscriptionCost > 0;
  const map: Record<AuditVerdict, { label: string; className: string }> = {
    VALE: {
      label: paid ? "Vale a assinatura" : "Lucrativo",
      className: "border-emerald-500/30 bg-emerald-500/15 text-emerald-400",
    },
    EMPATA: { label: "Empata", className: "border-zinc-700 bg-zinc-800 text-zinc-300" },
    NAO_VALE: {
      label: paid ? "Não se paga" : "No prejuízo",
      className: "border-red-500/30 bg-red-500/15 text-red-400",
    },
    POUCOS_DADOS: {
      label: `Poucos dados (<${AUDIT_MIN_TICKETS})`,
      className: "border-amber-500/30 bg-amber-500/10 text-amber-400",
    },
  };
  const v = map[row.verdict];
  return (
    <span className={cn("whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", v.className)}>
      {v.label}
    </span>
  );
}

/**
 * Auditoria de Tipsters: bancas lado a lado (ROI, winrate, lucro em R$ e u,
 * maior sequência de RED e lucro líquido descontando o VIP).
 */
export function TipsterAuditView({ rows, bankrolls }: { rows: AuditRow[]; bankrolls: BankrollView[] }) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AuditRow | null>(null);

  const ranked = rows.filter((r) => r.verdict !== "POUCOS_DADOS");
  const best = ranked.length > 0 ? ranked.reduce((a, b) => (b.netProfit > a.netProfit ? b : a)) : null;
  const vipSpent = rows.reduce((acc, r) => acc + r.subscriptionTotal, 0);
  const tipsterCount = rows.filter((r) => r.bankroll.type === "TIPSTER").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-400">
            <Scale className="h-3.5 w-3.5" />
            <span>Auditoria de Tipsters</span>
          </div>
          <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">Vale assinar esse tipster?</h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">
            Crie uma banca para cada tipster que você está testando e registre as tips nela. Aqui elas ficam lado a lado
            com a sua banca própria, e o lucro líquido já desconta o VIP (custo mensal × meses desde a criação da banca).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Banca de tipster
        </button>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-500/30 bg-zinc-900/80 p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Melhor lucro líquido
            <Trophy className="h-4 w-4 text-emerald-400" />
          </div>
          {best ? (
            <>
              <p className="mt-3 truncate text-lg font-bold text-zinc-50">{best.bankroll.name}</p>
              <p className={cn("mt-1 text-sm font-semibold tabular-nums", signClass(best.netProfit))}>
                {formatBRL(best.netProfit, { showSign: true })} • ROI {formatPercent(best.roi)}
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm text-zinc-500">
              Precisa de pelo menos {AUDIT_MIN_TICKETS} bilhetes liquidados numa banca.
            </p>
          )}
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Gasto com VIPs
            <Wallet className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-3 text-2xl font-bold text-amber-400 tabular-nums">{formatBRL(vipSpent)}</p>
          <p className="mt-1 text-xs text-zinc-500">Somando todas as bancas de tipster pagas</p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Bancas comparadas</div>
          <p className="mt-3 text-2xl font-bold text-zinc-50 tabular-nums">{rows.length}</p>
          <p className="mt-1 text-xs text-zinc-500 tabular-nums">
            {tipsterCount} de tipster • {rows.length - tipsterCount} própria(s)
          </p>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="border-b border-zinc-800 bg-zinc-950/60 text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="min-w-[13rem] px-5 py-3 font-semibold">Banca</th>
                <th className="px-4 py-3 text-right font-semibold">Bilhetes</th>
                <th className="px-4 py-3 text-right font-semibold">Winrate</th>
                <th className="px-4 py-3 text-right font-semibold">ROI</th>
                <th className="px-4 py-3 text-right font-semibold">Lucro</th>
                <th className="px-4 py-3 text-right font-semibold">Maior seq. Red</th>
                <th className="px-4 py-3 text-right font-semibold">Custo VIP</th>
                <th className="px-4 py-3 text-right font-semibold">Lucro líquido</th>
                <th className="px-4 py-3 text-center font-semibold">Veredito</th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {rows.map((row) => {
                const b = row.bankroll;
                const isBest = best?.bankroll.id === b.id;
                return (
                  <tr key={b.id} className={cn("transition-colors hover:bg-zinc-950/50", isBest && "bg-emerald-500/5")}>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-zinc-100">{b.name}</p>
                        {isBest && <Trophy className="h-3.5 w-3.5 text-emerald-400" />}
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        <span
                          className={cn(
                            "mr-1.5 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase",
                            b.type === "TIPSTER" ? "bg-amber-500/15 text-amber-400" : "bg-emerald-500/15 text-emerald-400"
                          )}
                        >
                          {BANKROLL_TYPE_LABELS[b.type]}
                        </span>
                        {b.type === "TIPSTER" && (b.tipsterName ?? "")}
                        {b.isDefault && " • padrão"}
                      </p>
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      <p className="font-semibold text-zinc-100">{row.ticketTotal}</p>
                      {row.pendingCount > 0 && (
                        <p className="text-[11px] text-amber-400">+{row.pendingCount} pend.</p>
                      )}
                    </td>
                    <td className="px-4 py-4 text-right font-semibold text-zinc-100 tabular-nums">
                      {row.ticketTotal > 0 ? formatPercent(row.ticketHitRate) : "—"}
                    </td>
                    <td className={cn("px-4 py-4 text-right font-semibold tabular-nums", signClass(row.roi))}>
                      {row.ticketTotal > 0 ? `${row.roi > 0 ? "+" : ""}${formatPercent(row.roi)}` : "—"}
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      <p className={cn("font-semibold", signClass(row.totalProfit))}>
                        {formatBRL(row.totalProfit, { showSign: true })}
                      </p>
                      {!b.avulso && (
                        <p className="text-[11px] text-zinc-500">{formatUnits(row.totalUnitsProfit, { showSign: true })}</p>
                      )}
                    </td>
                    <td
                      className={cn(
                        "px-4 py-4 text-right font-semibold tabular-nums",
                        row.longestRedStreak >= 5 ? "text-red-400" : "text-zinc-100"
                      )}
                    >
                      {row.longestRedStreak}
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      {b.subscriptionCost > 0 ? (
                        <>
                          <p className="font-semibold text-amber-400">{formatBRL(row.subscriptionTotal)}</p>
                          <p className="text-[11px] text-zinc-500">
                            {formatBRL(b.subscriptionCost)}/mês × {row.months}
                          </p>
                        </>
                      ) : (
                        <span className="text-zinc-500">{b.type === "TIPSTER" ? "Grátis" : "—"}</span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      <p className={cn("font-bold", signClass(row.netProfit))}>
                        {formatBRL(row.netProfit, { showSign: true })}
                      </p>
                      {!b.avulso && (
                        <p className="text-[11px] text-zinc-500">{formatUnits(row.netUnitsProfit, { showSign: true })}</p>
                      )}
                    </td>
                    <td className="px-4 py-4 text-center">
                      <VerdictBadge row={row} />
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditing(row)}
                          title="Editar banca"
                          aria-label={`Editar ${b.name}`}
                          className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 transition-colors hover:text-zinc-100 cursor-pointer"
                        >
                          <Settings2 className="h-3.5 w-3.5" />
                        </button>
                        <Link
                          href={`/dashboard?banca=${b.id}`}
                          title="Ver bilhetes no painel"
                          aria-label={`Ver bilhetes de ${b.name} no painel`}
                          className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 transition-colors hover:text-emerald-400"
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="border-t border-zinc-800 px-5 py-3 text-[11px] text-zinc-500">
          Winrate e ROI contam só bilhetes liquidados (VOID fica de fora). Lucro em u usa a unidade de cada banca. Maior
          sequência de Red em ordem de registro. Com menos de {AUDIT_MIN_TICKETS} bilhetes liquidados o resultado ainda é
          sorte demais para decidir.
        </p>
      </section>

      {creating && <BankrollDialog open initialType="TIPSTER" onClose={() => setCreating(false)} />}
      {editing && (
        <BankrollDialog
          key={editing.bankroll.id}
          open
          bankroll={editing.bankroll}
          settledProfit={editing.settledProfit}
          otherBankrolls={bankrolls.filter((b) => b.id !== editing.bankroll.id)}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
