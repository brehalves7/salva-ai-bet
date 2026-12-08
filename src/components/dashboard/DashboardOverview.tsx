"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { BetStatus, BetType } from "@prisma/client";
import {
  Wallet,
  TrendingUp,
  Target,
  Coins,
  Radar,
  MessageSquare,
  Send,
  Globe,
  Image as ImageIcon,
  Mic,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  SlidersHorizontal,
  Plus,
  Gavel,
  PencilLine,
} from "lucide-react";
import { NewBetDialog } from "@/components/bets/NewBetDialog";
import { SettleBetDialog } from "@/components/bets/SettleBetDialog";
import type { BankrollView, BetView } from "@/lib/view-types";
import {
  cn,
  formatBRL,
  formatOdd,
  formatPercent,
  formatUnits,
} from "@/lib/utils";

const BET_TYPE_LABELS: Record<BetType | "ALL", string> = {
  ALL: "Todas",
  SIMPLES: "Simples",
  DUPLA: "Dupla",
  TRIPLA: "Tripla",
  MULTIPLA: "Múltipla",
  CRIAR_APOSTA: "Criar Aposta",
};

function StatusPill({ status }: { status: BetStatus }) {
  switch (status) {
    case "GREEN":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
          <CheckCircle2 className="h-3 w-3" />
          GREEN
        </span>
      );
    case "RED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-red-400">
          <XCircle className="h-3 w-3" />
          RED
        </span>
      );
    case "CASHOUT":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
          CASHOUT
        </span>
      );
    case "HALF_GREEN":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
          ½ GREEN
        </span>
      );
    case "HALF_RED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-red-300">
          ½ RED
        </span>
      );
    case "VOID":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-300">
          VOID
        </span>
      );
    case "PENDING":
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-400">
          <Clock className="h-3 w-3" />
          PENDENTE
        </span>
      );
  }
}

function SourceBadge({ bet }: { bet: BetView }) {
  const channelLabel =
    bet.source === "WHATSAPP"
      ? "WhatsApp"
      : bet.source === "TELEGRAM"
      ? "Telegram"
      : "Web";

  const ChannelIcon =
    bet.source === "WHATSAPP"
      ? MessageSquare
      : bet.source === "TELEGRAM"
      ? Send
      : Globe;

  const MediaIcon =
    bet.mediaType === "IMAGE"
      ? ImageIcon
      : bet.mediaType === "AUDIO"
      ? Mic
      : FileText;

  return (
    <div className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300">
      <ChannelIcon
        className={cn(
          "h-3 w-3",
          bet.source === "WHATSAPP"
            ? "text-emerald-400"
            : bet.source === "TELEGRAM"
            ? "text-sky-400"
            : "text-zinc-400"
        )}
      />
      <span>{channelLabel}</span>
      <span className="text-zinc-600">•</span>
      <MediaIcon className="h-3 w-3 text-zinc-400" />
    </div>
  );
}

export function DashboardOverview({
  bankroll,
  bets,
}: {
  bankroll: BankrollView;
  bets: BetView[];
}) {
  const [selectedType, setSelectedType] = useState<BetType | "ALL">("ALL");
  const [newBetOpen, setNewBetOpen] = useState(false);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const settlingBet = settlingId ? bets.find((b) => b.id === settlingId) ?? null : null;

  const filteredBets = useMemo(() => {
    if (selectedType === "ALL") return bets;
    return bets.filter((bet) => bet.type === selectedType);
  }, [selectedType, bets]);

  const metrics = useMemo(() => {
    const settledBets = bets.filter((b) => b.status !== "PENDING");
    const totalProfit = settledBets.reduce((sum, b) => sum + b.profit, 0);
    const totalStaked = settledBets.reduce((sum, b) => sum + b.stake, 0);
    const currentBalance = bankroll.initialBalance + totalProfit;
    const roi = totalStaked > 0 ? (totalProfit / totalStaked) * 100 : 0;

    const allSettledSelections = bets.flatMap((b) => b.selections).filter(
      (s) => s.status === "GREEN" || s.status === "RED"
    );
    const greenSelections = allSettledSelections.filter(
      (s) => s.status === "GREEN"
    ).length;
    const realWinrate =
      allSettledSelections.length > 0
        ? (greenSelections / allSettledSelections.length) * 100
        : 0;

    const totalUnitsProfit = totalProfit / bankroll.unitValue;
    const totalUnitsStaked = totalStaked / bankroll.unitValue;

    return {
      currentBalance,
      totalProfit,
      roi,
      realWinrate,
      greenSelections,
      totalSelections: allSettledSelections.length,
      totalUnitsProfit,
      totalUnitsStaked,
      settledCount: settledBets.length,
      pendingCount: bets.length - settledBets.length,
    };
  }, [bets, bankroll]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-zinc-800/80 pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Visão Geral da Banca
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-zinc-50">
            {bankroll.name}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Acompanhamento em Reais (R$) e Unidades (u) com ingestão via
            WhatsApp &amp; Telegram.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={() => setNewBetOpen(true)}
          disabled={!bankroll.id}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 transition-colors disabled:opacity-50 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Nova Aposta</span>
        </button>
        <Link
          href="/dashboard/analytics"
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-400 hover:bg-emerald-500/20 transition-colors"
        >
          <Radar className="h-4 w-4" />
          <span>Abrir Raio-X Estatístico</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-emerald-500/30 bg-zinc-900/80 p-5 shadow-lg shadow-emerald-500/5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Banca Principal
            </span>
            <div className="rounded-xl bg-emerald-500/15 p-2 text-emerald-400">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-zinc-50 tabular-nums">
            {formatBRL(metrics.currentBalance)}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs tabular-nums">
            <span className="text-zinc-500">
              Inicial: {formatBRL(bankroll.initialBalance)}
            </span>
            <span className="font-semibold text-emerald-400">
              {formatBRL(metrics.totalProfit, { showSign: true })}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              ROI Geral
            </span>
            <div className="rounded-xl bg-zinc-800 p-2 text-emerald-400">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <p
            className={cn(
              "mt-3 text-2xl font-bold tabular-nums",
              metrics.roi >= 0 ? "text-emerald-400" : "text-red-400"
            )}
          >
            {metrics.roi >= 0 ? "+" : ""}
            {formatPercent(metrics.roi)}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-zinc-400 tabular-nums">
            <span>
              Lucro: {formatUnits(metrics.totalUnitsProfit, { showSign: true })}
            </span>
            <span>{metrics.settledCount} liquidadas</span>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Winrate Real
            </span>
            <div className="rounded-xl bg-zinc-800 p-2 text-emerald-400">
              <Target className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-zinc-50 tabular-nums">
            {formatPercent(metrics.realWinrate)}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-zinc-400 tabular-nums">
            <span>
              {metrics.greenSelections}/{metrics.totalSelections} seleções no campo
            </span>
            <span className="text-emerald-400 font-medium">Raio-X</span>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Unidade Base (u)
            </span>
            <div className="rounded-xl bg-zinc-800 p-2 text-amber-400">
              <Coins className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-zinc-50 tabular-nums">
            {formatBRL(bankroll.unitValue)}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-zinc-400 tabular-nums">
            <span>Volume: {formatUnits(metrics.totalUnitsStaked)}</span>
            <span className="text-amber-400">
              {metrics.pendingCount} pendente
            </span>
          </div>
        </div>
      </section>

      {/* Listagem de Bilhetes Recentes */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 overflow-hidden">
        <div className="flex flex-col gap-4 border-b border-zinc-800 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-zinc-50">
              Bilhetes Recentes
            </h2>
            <p className="text-xs text-zinc-400">
              Classificação automática em Simples, Dupla, Tripla, Múltipla e
              Criar Aposta.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
            <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-500 mx-1.5 hidden sm:block" />
            {(Object.keys(BET_TYPE_LABELS) as Array<BetType | "ALL">).map(
              (typeKey) => (
                <button
                  key={typeKey}
                  type="button"
                  onClick={() => setSelectedType(typeKey)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                    selectedType === typeKey
                      ? "bg-emerald-500 text-zinc-950 font-semibold"
                      : "text-zinc-400 hover:text-zinc-100"
                  )}
                >
                  {BET_TYPE_LABELS[typeKey]}
                </button>
              )
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 bg-zinc-950/60 text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-5 py-3.5 font-semibold">Evento / Seleções</th>
                <th className="px-4 py-3.5 font-semibold">Tipo</th>
                <th className="px-4 py-3.5 font-semibold">Canal</th>
                <th className="px-4 py-3.5 font-semibold text-right">Odd</th>
                <th className="px-4 py-3.5 font-semibold text-right">Stake</th>
                <th className="px-4 py-3.5 font-semibold text-right">
                  Resultado
                </th>
                <th className="px-4 py-3.5 font-semibold text-center">Status</th>
                <th className="px-5 py-3.5 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {filteredBets.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-5 py-12 text-center text-sm text-zinc-500"
                  >
                    {bets.length === 0
                      ? "Nenhuma aposta registrada ainda. Clique em Nova Aposta ou envie seu primeiro bilhete pelo WhatsApp ou Telegram usando seu código de vínculo."
                      : "Nenhum bilhete deste tipo."}
                  </td>
                </tr>
              ) : (
              filteredBets.map((bet) => {
                const primarySelection = bet.selections[0];
                const extraCount = bet.selections.length - 1;

                return (
                  <tr
                    key={bet.id}
                    className="hover:bg-zinc-950/50 transition-colors"
                  >
                    <td className="px-5 py-4">
                      <p className="font-semibold text-zinc-100">
                        {primarySelection?.matchName ?? "Evento"}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        {primarySelection?.market}
                        {extraCount > 0 && (
                          <span className="ml-1.5 text-emerald-400 font-medium">
                            +{extraCount}{" "}
                            {extraCount === 1 ? "seleção" : "seleções"}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-[10px] text-zinc-500">
                        {bet.bookmaker ?? "Casa não informada"} •{" "}
                        {new Date(bet.createdAt).toLocaleDateString("pt-BR", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </td>

                    <td className="px-4 py-4">
                      <span className="rounded-md border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200">
                        {BET_TYPE_LABELS[bet.type]}
                      </span>
                    </td>

                    <td className="px-4 py-4">
                      <SourceBadge bet={bet} />
                    </td>

                    <td className="px-4 py-4 text-right font-mono font-semibold text-zinc-100 tabular-nums">
                      {formatOdd(bet.totalOdd)}
                    </td>

                    <td className="px-4 py-4 text-right tabular-nums">
                      <p className="font-semibold text-zinc-100">
                        {formatBRL(bet.stake)}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {formatUnits(bet.units)}
                      </p>
                    </td>

                    <td className="px-4 py-4 text-right tabular-nums">
                      {bet.status === "PENDING" ? (
                        <div>
                          <p className="font-medium text-zinc-400">
                            Pot. {formatBRL(bet.potentialReturn)}
                          </p>
                          <p className="text-[11px] text-zinc-500">
                            Aguardando
                          </p>
                        </div>
                      ) : (
                        <div>
                          <p
                            className={cn(
                              "font-semibold",
                              bet.profit > 0
                                ? "text-emerald-400"
                                : bet.profit < 0
                                ? "text-red-400"
                                : "text-zinc-300"
                            )}
                          >
                            {formatBRL(bet.profit, { showSign: true })}
                          </p>
                          <p className="text-[11px] text-zinc-500">
                            {formatUnits(
                              bet.profit / bankroll.unitValue,
                              { showSign: true }
                            )}
                          </p>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-4 text-center">
                      <StatusPill status={bet.status} />
                    </td>

                    <td className="px-5 py-4 text-right">
                      {bet.status === "PENDING" ? (
                        <button
                          type="button"
                          onClick={() => setSettlingId(bet.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-400 transition-colors hover:bg-amber-500/20 cursor-pointer"
                        >
                          <Gavel className="h-3.5 w-3.5" />
                          Liquidar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSettlingId(bet.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-100 cursor-pointer"
                        >
                          <PencilLine className="h-3.5 w-3.5" />
                          Corrigir
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <NewBetDialog
        open={newBetOpen}
        onClose={() => setNewBetOpen(false)}
        bankroll={bankroll}
      />
      {settlingBet && (
        <SettleBetDialog
          key={settlingBet.id}
          bet={settlingBet}
          bankroll={bankroll}
          onClose={() => setSettlingId(null)}
        />
      )}
    </div>
  );
}
