"use client";

import { Fragment, useMemo, useState } from "react";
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
  Plus,
  Gavel,
  Pencil,
  Settings2,
  ChevronDown,
  Ticket,
  ScanText,
  Sparkles,
} from "lucide-react";
import { AvulsoPanel } from "@/components/dashboard/AvulsoPanel";
import { PlayStyleDialog } from "@/components/dashboard/PlayStyleDialog";
import type { PlayStyleView } from "@/lib/onboarding";
import { NewBetDialog } from "@/components/bets/NewBetDialog";
import { SettleBetDialog } from "@/components/bets/SettleBetDialog";
import { BankrollDialog } from "@/components/bets/BankrollDialog";
import { BankrollSwitcher } from "@/components/bets/BankrollSwitcher";
import { STATUS_LABELS } from "@/lib/bet-ui";
import { avulsoInPlay, formatPct } from "@/lib/avulso";
import { computeBankrollMetrics } from "@/lib/metrics";
import { ALL_BANKROLLS, type BankrollView, type BetView, type SelectionView } from "@/lib/view-types";
import {
  cn,
  formatBRL,
  formatOdd,
  formatPercent,
  formatUnits,
} from "@/lib/utils";

const BET_TYPE_LABELS: Record<BetType | "ALL", string> = {
  ALL: "Todos os tipos",
  SIMPLES: "Simples",
  DUPLA: "Dupla",
  TRIPLA: "Tripla",
  MULTIPLA: "Múltipla",
  CRIAR_APOSTA: "Criar Aposta",
};

type StatusFilter = "ALL" | "PENDING" | "SETTLED";

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "ALL", label: "Todos" },
  { value: "PENDING", label: "Pendentes" },
  { value: "SETTLED", label: "Liquidados" },
];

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

const LEG_COLORS: Record<BetStatus, string> = {
  GREEN: "bg-emerald-400",
  HALF_GREEN: "bg-emerald-300/70",
  RED: "bg-red-400",
  HALF_RED: "bg-red-300/70",
  VOID: "bg-zinc-500",
  CASHOUT: "bg-emerald-300",
  PENDING: "bg-amber-400",
};

const LEG_TEXT: Record<BetStatus, string> = {
  GREEN: "text-emerald-400",
  HALF_GREEN: "text-emerald-300",
  RED: "text-red-400",
  HALF_RED: "text-red-300",
  VOID: "text-zinc-400",
  CASHOUT: "text-emerald-300",
  PENDING: "text-amber-400",
};

function SourceBadge({ bet }: { bet: BetView }) {
  const channelLabel =
    bet.source === "WHATSAPP" ? "WhatsApp" : bet.source === "TELEGRAM" ? "Telegram" : "Web";
  const ChannelIcon =
    bet.source === "WHATSAPP" ? MessageSquare : bet.source === "TELEGRAM" ? Send : Globe;
  const MediaIcon =
    bet.mediaType === "IMAGE" ? ImageIcon : bet.mediaType === "AUDIO" ? Mic : FileText;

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

/** Lista das pernas do bilhete com o resultado de cada uma. */
function LegList({ selections }: { selections: SelectionView[] }) {
  return (
    <ul className="space-y-1.5">
      {selections.map((sel, i) => (
        <li key={sel.id} className="flex items-start gap-2 text-[11px]">
          <span className={cn("mt-1 h-2 w-2 shrink-0 rounded-full", LEG_COLORS[sel.status])} />
          <div className="min-w-0 flex-1">
            <p className="text-zinc-200">
              <span className="mr-1 text-zinc-500 tabular-nums">{i + 1}.</span>
              {sel.matchName}
              <span className="text-zinc-500"> — {sel.market}</span>
            </p>
          </div>
          {sel.odd !== null && (
            <span className="shrink-0 font-mono text-zinc-400 tabular-nums">{formatOdd(sel.odd)}</span>
          )}
          <span className={cn("w-16 shrink-0 text-right font-semibold", LEG_TEXT[sel.status])}>
            {STATUS_LABELS[sel.status]}
          </span>
        </li>
      ))}
    </ul>
  );
}

function formatBetDate(iso: string) {
  return new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Peso da stake: unidades na Banca Definida, % no Avulso. */
function StakeWeight({ bet, bankroll }: { bet: BetView; bankroll: BankrollView }) {
  if (!bankroll.avulso) return <p className="text-[11px] text-zinc-500">{formatUnits(bet.units)}</p>;
  if (!bet.avulso) return <p className="text-[11px] text-zinc-500">Fora dos aportes</p>;
  return (
    <>
      <p className="text-[11px] font-medium text-amber-400">{formatPct(bet.avulso.pctAvailable)} do saldo</p>
      <p className="text-[11px] text-zinc-500">{formatPct(bet.avulso.pctDay)} do dia</p>
    </>
  );
}

function ResultCell({ bet, bankroll }: { bet: BetView; bankroll: BankrollView }) {
  const { unitValue } = bankroll;
  if (bet.status === "PENDING") {
    return (
      <div>
        <p className="font-medium text-zinc-400">Pot. {formatBRL(bet.potentialReturn)}</p>
        <p className="text-[11px] text-zinc-500">Aguardando</p>
      </div>
    );
  }
  return (
    <div>
      <p
        className={cn(
          "font-semibold",
          bet.profit > 0 ? "text-emerald-400" : bet.profit < 0 ? "text-red-400" : "text-zinc-300"
        )}
      >
        {formatBRL(bet.profit, { showSign: true })}
      </p>
      {!bankroll.avulso && (
        <p className="text-[11px] text-zinc-500">
          {formatUnits(unitValue > 0 ? bet.profit / unitValue : 0, { showSign: true })}
        </p>
      )}
    </div>
  );
}

function BetActions({
  bet,
  onSettle,
  onEdit,
}: {
  bet: BetView;
  onSettle: () => void;
  onEdit: () => void;
}) {
  return (
    <div className="flex items-center justify-end gap-1.5">
      <button
        type="button"
        onClick={onEdit}
        title="Editar stake, odds, casa ou seleções"
        aria-label="Editar aposta"
        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-100 cursor-pointer"
      >
        <Pencil className="h-3.5 w-3.5" />
        <span className="sm:hidden min-[1400px]:inline">Editar</span>
      </button>
      {bet.status === "PENDING" ? (
        <button
          type="button"
          onClick={onSettle}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-400 transition-colors hover:bg-amber-500/20 cursor-pointer"
        >
          <Gavel className="h-3.5 w-3.5" />
          Liquidar
        </button>
      ) : (
        <button
          type="button"
          onClick={onSettle}
          title="Corrigir resultado ou excluir"
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-100 cursor-pointer"
        >
          <Gavel className="h-3.5 w-3.5" />
          Resultado
        </button>
      )}
    </div>
  );
}

const MISSING_BANKROLL: BankrollView = {
  id: "",
  name: "Banca Principal",
  type: "PERSONAL",
  tipsterName: null,
  subscriptionCost: 0,
  initialBalance: 0,
  unitValue: 50,
  currency: "BRL",
  isDefault: true,
  createdAt: new Date(0).toISOString(),
};

export function DashboardOverview({
  bankrolls,
  bankroll: activeBankroll,
  isAll,
  bets,
  playStyle = null,
  askPlayStyle = false,
}: {
  bankrolls: BankrollView[];
  /** Banca ativa (ou todas combinadas quando `isAll`); null se o usuário não tem banca. */
  bankroll: BankrollView | null;
  isAll: boolean;
  bets: BetView[];
  /** Estilo de jogo do funil Free (Avulso / Banca Definida). */
  playStyle?: PlayStyleView | null;
  /** Abre o funil automaticamente (Free que ainda não respondeu nem pulou). */
  askPlayStyle?: boolean;
}) {
  const bankroll = activeBankroll ?? MISSING_BANKROLL;
  const canConfigure = Boolean(bankroll.id) && !isAll;
  const bankrollOf = (bet: BetView) => bankrolls.find((b) => b.id === bet.bankrollId) ?? bankroll;
  const [selectedType, setSelectedType] = useState<BetType | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [newBetOpen, setNewBetOpen] = useState(false);
  const [imageBetOpen, setImageBetOpen] = useState(false);
  const [playStyleOpen, setPlayStyleOpen] = useState(askPlayStyle);
  const defaultBankroll = bankrolls.find((b) => b.isDefault) ?? bankrolls[0] ?? null;
  const [bankrollOpen, setBankrollOpen] = useState(false);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const settlingBet = settlingId ? bets.find((b) => b.id === settlingId) ?? null : null;
  const editingBet = editingId ? bets.find((b) => b.id === editingId) ?? null : null;
  const unitValue = bankroll.unitValue;
  const avulso = bankroll.avulso ?? null;

  const filteredBets = useMemo(() => {
    return bets.filter((bet) => {
      if (selectedType !== "ALL" && bet.type !== selectedType) return false;
      if (statusFilter === "PENDING" && bet.status !== "PENDING") return false;
      if (statusFilter === "SETTLED" && bet.status === "PENDING") return false;
      return true;
    });
  }, [selectedType, statusFilter, bets]);

  const metrics = useMemo(() => computeBankrollMetrics(bankroll, bets), [bankroll, bets]);

  function toggleExpanded(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const hasBets = bets.length > 0;
  // No Avulso o cartão de saldo soma só o que está vinculado aos aportes, para
  // "Aportado + lucro" fechar com o saldo (bilhetes "Fora dos aportes" ficam no ROI).
  const cardProfit = avulso ? avulso.balance - avulso.totalDeposited : metrics.totalProfit;
  const cardInPlay = avulso ? avulsoInPlay(avulso) : metrics.pendingStake;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-6 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Visão Geral da Banca
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
            {bankroll.name}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            {isAll ? (
              <>
                Somando {bankrolls.length} bancas. Totais em u usam a unidade da banca padrão (1u ={" "}
                <span className="tabular-nums">{formatBRL(unitValue)}</span>); cada bilhete usa a da própria banca.
              </>
            ) : avulso ? (
              <>Estilo Avulso: cada aposta é uma porcentagem do que você aportou, sem unidade fixa.</>
            ) : (
              <>
                Acompanhamento em Reais (R$) e Unidades (u). 1u ={" "}
                <span className="tabular-nums">{formatBRL(unitValue)}</span>.
              </>
            )}
          </p>
          {bankrolls.length > 0 && (
            <div className="mt-3">
              <BankrollSwitcher bankrolls={bankrolls} activeId={isAll ? ALL_BANKROLLS : bankroll.id} />
            </div>
          )}
          {defaultBankroll && (playStyle || askPlayStyle) && (
            <button
              type="button"
              onClick={() => setPlayStyleOpen(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900 px-3 py-1 text-xs text-zinc-400 transition-colors hover:text-zinc-200 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              Estilo de jogo:{" "}
              <span className="font-semibold text-zinc-200">
                {playStyle?.style === "AVULSO"
                  ? "Avulso"
                  : playStyle?.style === "BANCA"
                    ? "Banca Definida"
                    : "não definido"}
              </span>
              <span className="text-emerald-400">· alterar</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 whitespace-nowrap sm:flex sm:shrink-0">
          <button
            type="button"
            onClick={() => setNewBetOpen(true)}
            disabled={!bankroll.id}
            className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 cursor-pointer sm:col-span-1"
          >
            <Plus className="h-4 w-4" />
            <span>Nova Aposta</span>
          </button>
          <button
            type="button"
            onClick={() => setImageBetOpen(true)}
            disabled={!bankroll.id}
            className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer sm:col-span-1"
          >
            <ScanText className="h-4 w-4" />
            <span>Salvar por print</span>
          </button>
          <button
            type="button"
            onClick={() => setBankrollOpen(true)}
            disabled={!canConfigure}
            title={isAll ? "Escolha uma banca no seletor para configurar" : undefined}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-zinc-200 transition-colors hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
          >
            <Settings2 className="h-4 w-4" />
            <span>Banca</span>
          </button>
          <Link
            href="/dashboard/analytics"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/20"
          >
            <Radar className="h-4 w-4" />
            <span>Raio-X</span>
            <ArrowRight className="hidden h-4 w-4 sm:block" />
          </Link>
        </div>
      </div>

      {!bankroll.id && (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
          Não encontramos sua banca. Saia e entre novamente; se continuar, a conta precisa ser recriada.
        </p>
      )}

      {avulso && <AvulsoPanel summary={avulso} />}

      {/* KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-emerald-500/30 bg-zinc-900/80 p-5 shadow-lg shadow-emerald-500/5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {avulso ? "Saldo Avulso" : "Saldo da Banca"}
            </span>
            <button
              type="button"
              onClick={() => setBankrollOpen(true)}
              disabled={!canConfigure}
              title={isAll ? "Escolha uma banca no seletor para configurar" : "Configurar saldo inicial e unidade"}
              className="rounded-xl bg-emerald-500/15 p-2 text-emerald-400 transition-colors hover:bg-emerald-500/25 cursor-pointer"
            >
              <Wallet className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-3 text-2xl font-bold text-zinc-50 tabular-nums">
            {formatBRL(metrics.currentBalance)}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs tabular-nums">
            <span className="text-zinc-500">{avulso
                ? `Aportado: ${formatBRL(avulso.totalDeposited)}`
                : `Inicial: ${formatBRL(bankroll.initialBalance)}`}</span>
            <span
              className={cn(
                "font-semibold",
                cardProfit > 0 ? "text-emerald-400" : cardProfit < 0 ? "text-red-400" : "text-zinc-400"
              )}
            >
              {formatBRL(cardProfit, { showSign: true })}
            </span>
          </div>
          {cardInPlay > 0 && (
            <p className="mt-1 text-[11px] text-amber-400 tabular-nums">
              Em jogo: {formatBRL(cardInPlay)} • Livre:{" "}
              {formatBRL(avulso ? avulso.available : metrics.availableBalance)}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">ROI Geral</span>
            <div className="rounded-xl bg-zinc-800 p-2 text-emerald-400">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <p
            className={cn(
              "mt-3 text-2xl font-bold tabular-nums",
              metrics.roi > 0 ? "text-emerald-400" : metrics.roi < 0 ? "text-red-400" : "text-zinc-50"
            )}
          >
            {metrics.roi > 0 ? "+" : ""}
            {formatPercent(metrics.roi)}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-zinc-400 tabular-nums">
            <span>Lucro:{" "}
              {avulso
                ? formatBRL(metrics.totalProfit, { showSign: true })
                : formatUnits(metrics.totalUnitsProfit, { showSign: true })}</span>
            <span>
              {metrics.settledCount} {metrics.settledCount === 1 ? "liquidado" : "liquidados"}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Acerto no Campo
            </span>
            <div className="rounded-xl bg-zinc-800 p-2 text-emerald-400">
              <Target className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-zinc-50 tabular-nums">
            {metrics.fieldTotal > 0 ? formatPercent(metrics.fieldHitRate) : "—"}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-zinc-400 tabular-nums">
            <span>
              {metrics.fieldHits}/{metrics.fieldTotal} seleções bateram
            </span>
            <span>
              Bilhetes: {metrics.ticketTotal > 0 ? formatPercent(metrics.ticketHitRate) : "—"}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {avulso ? "Apostado Hoje" : "Unidade Base (u)"}
            </span>
            <div className="rounded-xl bg-zinc-800 p-2 text-amber-400">
              <Coins className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-zinc-50 tabular-nums">
            {avulso ? formatPct(avulso.pctStakedToday) : formatBRL(unitValue)}
          </p>
          <div className="mt-2 flex items-center justify-between text-xs text-zinc-400 tabular-nums">
            <span>
              {avulso
                ? `${formatBRL(avulso.stakedToday)} de ${formatBRL(avulso.dayBase)}`
                : `Volume: ${formatUnits(metrics.totalUnitsStaked)}`}
            </span>
            <span className={metrics.pendingCount > 0 ? "text-amber-400" : undefined}>
              {metrics.pendingCount} {metrics.pendingCount === 1 ? "pendente" : "pendentes"}
            </span>
          </div>
        </div>
      </section>

      {/* Bilhetes */}
      <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
        <div className="flex flex-col gap-3 border-b border-zinc-800 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-zinc-50">Bilhetes</h2>
            <p className="text-xs text-zinc-400 tabular-nums">
              {hasBets
                ? `${filteredBets.length} de ${bets.length} bilhetes • toque em “seleções” para ver cada perna.`
                : "Classificação automática em Simples, Dupla, Tripla, Múltipla e Criar Aposta."}
            </p>
          </div>

          {hasBets && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="flex rounded-xl border border-zinc-800 bg-zinc-950 p-1">
                {STATUS_FILTERS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStatusFilter(opt.value)}
                    className={cn(
                      "flex-1 rounded-lg px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                      statusFilter === opt.value
                        ? "bg-emerald-500 font-semibold text-zinc-950"
                        : "text-zinc-400 hover:text-zinc-100"
                    )}
                  >
                    {opt.label}
                    {opt.value === "PENDING" && metrics.pendingCount > 0 && (
                      <span className="ml-1 tabular-nums">({metrics.pendingCount})</span>
                    )}
                  </button>
                ))}
              </div>
              <select
                aria-label="Filtrar por tipo de bilhete"
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value as BetType | "ALL")}
                className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-100 focus:border-emerald-500 focus:outline-none cursor-pointer"
              >
                {(Object.keys(BET_TYPE_LABELS) as Array<BetType | "ALL">).map((typeKey) => (
                  <option key={typeKey} value={typeKey}>
                    {BET_TYPE_LABELS[typeKey]}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {!hasBets ? (
          <div className="flex flex-col items-center gap-4 px-6 py-14 text-center">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-400">
              <Ticket className="h-6 w-6" />
            </div>
            <div className="max-w-md space-y-1">
              <p className="text-base font-semibold text-zinc-100">Registre seu primeiro bilhete</p>
              <p className="text-sm text-zinc-400">
                Cadastre cada seleção (jogo, mercado, linha e odd). Depois é só liquidar perna a perna: o painel
                atualiza saldo, ROI, {avulso ? "porcentagens" : "unidades"} e o Raio-X sozinho.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => setNewBetOpen(true)}
                disabled={!bankroll.id}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Nova Aposta
              </button>
              <button
                type="button"
                onClick={() => setImageBetOpen(true)}
                disabled={!bankroll.id}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-400 transition-colors hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
              >
                <ScanText className="h-4 w-4" />
                Salvar por print
              </button>
              <button
                type="button"
                onClick={() => setBankrollOpen(true)}
                disabled={!canConfigure}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
              >
                <Settings2 className="h-4 w-4" />
                {avulso ? "Configurar banca" : "Ajustar saldo e unidade"}
              </button>
            </div>
          </div>
        ) : filteredBets.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-zinc-500">
            Nenhum bilhete com esses filtros.{" "}
            <button
              type="button"
              onClick={() => {
                setSelectedType("ALL");
                setStatusFilter("ALL");
              }}
              className="font-medium text-emerald-400 hover:underline cursor-pointer"
            >
              Limpar filtros
            </button>
          </div>
        ) : (
          <>
            {/* Celular e telas médias: cartões (com a lateral aberta a tabela não cabe antes do xl) */}
            <ul className="divide-y divide-zinc-800/70 xl:hidden">
              {filteredBets.map((bet) => {
                const primary = bet.selections[0];
                const isOpen = expanded.has(bet.id) || bet.selections.length === 1;
                return (
                  <li key={bet.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-zinc-100">
                          {primary?.matchName ?? "Evento"}
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-500">
                          {BET_TYPE_LABELS[bet.type]} • {bet.bookmaker ?? "Casa não informada"} •{" "}
                          {formatBetDate(bet.createdAt)}
                        </p>
                      </div>
                      <StatusPill status={bet.status} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-zinc-800 bg-zinc-950/50 p-2.5 text-xs tabular-nums">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-zinc-500">Odd</p>
                        <p className="font-mono font-semibold text-zinc-100">{formatOdd(bet.totalOdd)}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wider text-zinc-500">Stake</p>
                        <p className="font-semibold text-zinc-100">{formatBRL(bet.stake)}</p>
                        <StakeWeight bet={bet} bankroll={bankrollOf(bet)} />
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] uppercase tracking-wider text-zinc-500">Resultado</p>
                        <ResultCell bet={bet} bankroll={bankrollOf(bet)} />
                      </div>
                    </div>

                    {bet.selections.length > 1 && (
                      <button
                        type="button"
                        onClick={() => toggleExpanded(bet.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 cursor-pointer"
                      >
                        {bet.selections.length} seleções
                        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", isOpen && "rotate-180")} />
                      </button>
                    )}
                    {isOpen && <LegList selections={bet.selections} />}

                    <BetActions
                      bet={bet}
                      onSettle={() => setSettlingId(bet.id)}
                      onEdit={() => setEditingId(bet.id)}
                    />
                  </li>
                );
              })}
            </ul>

            {/* Desktop: tabela */}
            <div className="hidden overflow-x-auto xl:block">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950/60 text-[11px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Evento / Seleções</th>
                    <th className="px-4 py-3.5 font-semibold">Tipo</th>
                    <th className="hidden px-4 py-3.5 font-semibold min-[1400px]:table-cell">Canal</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Odd</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Stake</th>
                    <th className="px-4 py-3.5 text-right font-semibold">Resultado</th>
                    <th className="px-4 py-3.5 text-center font-semibold">Status</th>
                    <th className="px-5 py-3.5 text-right font-semibold">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {filteredBets.map((bet) => {
                    const primary = bet.selections[0];
                    const extraCount = bet.selections.length - 1;
                    const isOpen = expanded.has(bet.id);

                    return (
                      <Fragment key={bet.id}>
                        <tr className="transition-colors hover:bg-zinc-950/50">
                          <td className="px-5 py-4">
                            <p className="font-semibold text-zinc-100">{primary?.matchName ?? "Evento"}</p>
                            <p className="mt-0.5 text-[11px] text-zinc-400">
                              {primary?.market}
                              {extraCount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => toggleExpanded(bet.id)}
                                  className="ml-1.5 inline-flex items-center gap-0.5 font-medium text-emerald-400 hover:underline cursor-pointer"
                                >
                                  +{extraCount} {extraCount === 1 ? "seleção" : "seleções"}
                                  <ChevronDown
                                    className={cn("h-3 w-3 transition-transform", isOpen && "rotate-180")}
                                  />
                                </button>
                              )}
                            </p>
                            <p className="mt-0.5 text-[10px] text-zinc-500">
                              {bet.bookmaker ?? "Casa não informada"} • {formatBetDate(bet.createdAt)}
                              {isAll && <> • {bankrollOf(bet).name}</>}
                            </p>
                          </td>

                          <td className="px-4 py-4">
                            <span className="whitespace-nowrap rounded-md border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200">
                              {BET_TYPE_LABELS[bet.type]}
                            </span>
                          </td>

                          <td className="hidden px-4 py-4 min-[1400px]:table-cell">
                            <SourceBadge bet={bet} />
                          </td>

                          <td className="px-4 py-4 text-right font-mono font-semibold text-zinc-100 tabular-nums">
                            {formatOdd(bet.totalOdd)}
                          </td>

                          <td className="whitespace-nowrap px-4 py-4 text-right tabular-nums">
                            <p className="font-semibold text-zinc-100">{formatBRL(bet.stake)}</p>
                            <StakeWeight bet={bet} bankroll={bankrollOf(bet)} />
                          </td>

                          <td className="whitespace-nowrap px-4 py-4 text-right tabular-nums">
                            <ResultCell bet={bet} bankroll={bankrollOf(bet)} />
                          </td>

                          <td className="px-4 py-4 text-center">
                            <StatusPill status={bet.status} />
                          </td>

                          <td className="px-5 py-4 text-right">
                            <BetActions
                              bet={bet}
                              onSettle={() => setSettlingId(bet.id)}
                              onEdit={() => setEditingId(bet.id)}
                            />
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="bg-zinc-950/40">
                            <td colSpan={8} className="px-5 py-3">
                              <LegList selections={bet.selections} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {newBetOpen && (
        <NewBetDialog
          open
          onClose={() => setNewBetOpen(false)}
          bankrolls={bankrolls}
          defaultBankrollId={isAll ? bankrolls[0]?.id : bankroll.id}
        />
      )}
      {imageBetOpen && (
        <NewBetDialog
          open
          startWithImage
          onClose={() => setImageBetOpen(false)}
          bankrolls={bankrolls}
          defaultBankrollId={isAll ? bankrolls[0]?.id : bankroll.id}
        />
      )}
      {playStyleOpen && defaultBankroll && (
        <PlayStyleDialog
          open
          current={playStyle}
          unitValue={defaultBankroll.unitValue}
          initialBalance={defaultBankroll.initialBalance}
          onClose={() => setPlayStyleOpen(false)}
        />
      )}
      {editingBet && (
        <NewBetDialog
          key={`edit-${editingBet.id}`}
          open
          bet={editingBet}
          bankrolls={bankrolls}
          defaultBankrollId={editingBet.bankrollId}
          onClose={() => setEditingId(null)}
        />
      )}
      {settlingBet && (
        <SettleBetDialog
          key={settlingBet.id}
          bet={settlingBet}
          bankroll={bankrollOf(settlingBet)}
          onClose={() => setSettlingId(null)}
        />
      )}
      {bankrollOpen && canConfigure && (
        <BankrollDialog
          open
          bankroll={bankroll}
          settledProfit={metrics.totalProfit}
          otherBankrolls={bankrolls.filter((b) => b.id !== bankroll.id)}
          onClose={() => setBankrollOpen(false)}
        />
      )}
    </div>
  );
}

