"use client";

import { useMemo, useState } from "react";
import {
  Users,
  CheckCircle2,
  Clock,
  AlertTriangle,
  DollarSign,
  Search,
  MessageSquare,
  Send,
} from "lucide-react";
import type { SubscriberView } from "@/lib/view-types";
import type { AccessState } from "@/lib/billing/access";
import { cn, formatBRL } from "@/lib/utils";

type CrmFilter = "ALL" | AccessState | "INACTIVE_5D";

function getDaysSince(isoDate: string): number {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function PlanStatusBadge({ status }: { status: AccessState }) {
  switch (status) {
    case "ACTIVE":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
          ATIVO
        </span>
      );
    case "TRIAL":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-400">
          TRIAL
        </span>
      );
    case "BLOCKED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-400">
          BLOQUEADO
        </span>
      );
    case "CANCELED":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-red-400">
          CANCELADO
        </span>
      );
    case "FREE":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-zinc-600/40 bg-zinc-700/20 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-400">
          FREE
        </span>
      );
  }
}

export function CrmView({ subscribers }: { subscribers: SubscriberView[] }) {
  const [filter, setFilter] = useState<CrmFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const metrics = useMemo(() => {
    const trialCount = subscribers.filter(
      (u) => u.accessState === "TRIAL"
    ).length;
    const activeCount = subscribers.filter(
      (u) => u.accessState === "ACTIVE"
    ).length;
    const inactive5dCount = subscribers.filter(
      (u) =>
        (u.accessState === "TRIAL" || u.accessState === "ACTIVE") &&
        getDaysSince(u.lastInteractionAt) >= 5
    ).length;
    const mrr = subscribers.filter(
      (u) => u.accessState === "ACTIVE"
    ).reduce((acc, u) => acc + u.mrrAmount, 0);

    return {
      trialCount,
      activeCount,
      inactive5dCount,
      mrr,
    };
  }, [subscribers]);

  const filteredUsers = useMemo<SubscriberView[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    return subscribers.filter((user) => {
      if (filter === "INACTIVE_5D") {
        const isInactive =
          (user.accessState === "TRIAL" || user.accessState === "ACTIVE") &&
          getDaysSince(user.lastInteractionAt) >= 5;
        if (!isInactive) return false;
      } else if (filter !== "ALL" && user.accessState !== filter) {
        return false;
      }

      if (q) {
        const matches =
          user.name.toLowerCase().includes(q) ||
          user.email.toLowerCase().includes(q) ||
          user.linkCode.toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [filter, searchQuery, subscribers]);

  return (
    <>
      <div className="space-y-8">
        {/* Header */}
        <div className="border-b border-zinc-800/80 pb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
              Administração SaaS
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-zinc-50">
              CRM Admin &amp; Retenção
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Monitoramento de assinaturas, MRR e alertas automáticos de
              inatividade (+5 dias sem registrar apostas).
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 text-xs text-zinc-400 tabular-nums">
            <Users className="h-3.5 w-3.5 text-emerald-400" />
            {subscribers.length} contas monitoradas
          </span>
        </div>

        {/* Cards de Métricas */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Em Trial (7D)
              </span>
              <div className="rounded-xl bg-sky-500/15 p-2 text-sky-400">
                <Clock className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-bold text-zinc-50 tabular-nums">
              {metrics.trialCount}
            </p>
            <p className="mt-1.5 text-xs text-zinc-500">
              Contas em avaliação ativa
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/30 bg-zinc-900/80 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Assinantes Ativos
              </span>
              <div className="rounded-xl bg-emerald-500/15 p-2 text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-bold text-emerald-400 tabular-nums">
              {metrics.activeCount}
            </p>
            <p className="mt-1.5 text-xs text-zinc-500">
              Planos recorrentes em dia
            </p>
          </div>

          <div className="rounded-2xl border border-amber-500/30 bg-zinc-900/80 p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Inativos +5 dias
              </span>
              <div className="rounded-xl bg-amber-500/15 p-2 text-amber-400">
                <AlertTriangle className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-bold text-amber-400 tabular-nums">
              {metrics.inactive5dCount}
            </p>
            <p className="mt-1.5 text-xs text-zinc-500">
              Risco de churn • acionar via bot
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-500/30 bg-zinc-900/80 p-5 shadow-lg shadow-emerald-500/5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                MRR Atual
              </span>
              <div className="rounded-xl bg-emerald-500/15 p-2 text-emerald-400">
                <DollarSign className="h-4 w-4" />
              </div>
            </div>
            <p className="mt-3 text-3xl font-bold text-zinc-50 tabular-nums">
              {formatBRL(metrics.mrr)}
            </p>
            <p className="mt-1.5 text-xs text-emerald-400 tabular-nums">
              Receita mensal recorrente
            </p>
          </div>
        </section>

        {/* Tabela de Usuários */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 overflow-hidden">
          <div className="flex flex-col gap-4 border-b border-zinc-800 p-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full lg:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar nome, e-mail ou SAB-XXXX..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              {(
                [
                  { id: "ALL", label: "Todos" },
                  { id: "ACTIVE", label: "Ativos" },
                  { id: "TRIAL", label: "Trial" },
                  { id: "INACTIVE_5D", label: "Inativos +5d" },
                  { id: "BLOCKED", label: "Bloqueados" },
                  { id: "CANCELED", label: "Cancelados" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={cn(
                    "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                    filter === item.id
                      ? "bg-emerald-500 text-zinc-950 font-semibold"
                      : "text-zinc-400 hover:text-zinc-100"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-800 bg-zinc-950/60 text-[11px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Assinante</th>
                  <th className="px-4 py-3.5 font-semibold">Código</th>
                  <th className="px-4 py-3.5 font-semibold">Canais Bot</th>
                  <th className="px-4 py-3.5 font-semibold">Plano</th>
                  <th className="px-4 py-3.5 font-semibold text-right">
                    Apostas (30d)
                  </th>
                  <th className="px-4 py-3.5 font-semibold">
                    Última Interação
                  </th>
                  <th className="px-5 py-3.5 font-semibold text-right">MRR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {filteredUsers.map((user) => {
                  const daysSince = getDaysSince(user.lastInteractionAt);
                  const isInactiveAlert =
                    (user.accessState === "TRIAL" ||
                      user.accessState === "ACTIVE") &&
                    daysSince >= 5;

                  return (
                    <tr
                      key={user.id}
                      className="hover:bg-zinc-950/50 transition-colors"
                    >
                      <td className="px-5 py-4">
                        <p className="font-semibold text-zinc-100">
                          {user.name}
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-500">
                          {user.email}
                        </p>
                      </td>

                      <td className="px-4 py-4">
                        <span className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-400 tabular-nums">
                          {user.linkCode}
                        </span>
                      </td>

                      <td className="px-4 py-4">
                        <div className="flex flex-col gap-1 text-[11px] text-zinc-400">
                          {user.whatsappPhone && (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <MessageSquare className="h-3 w-3" />
                              {user.whatsappPhone}
                            </span>
                          )}
                          {user.telegramId && (
                            <span className="inline-flex items-center gap-1 text-sky-400">
                              <Send className="h-3 w-3" />
                              {user.telegramId}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-4">
                        <div className="flex flex-col items-start gap-1">
                          <PlanStatusBadge status={user.accessState} />
                          <span className="text-[10px] text-zinc-500">
                            {user.planName}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-4 text-right font-mono font-semibold text-zinc-200 tabular-nums">
                        {user.betsLast30d}
                      </td>

                      <td className="px-4 py-4">
                        {isInactiveAlert ? (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-400 tabular-nums">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Há {daysSince} dias sem apostar
                          </span>
                        ) : (
                          <span className="text-zinc-400 tabular-nums">
                            {daysSince === 0
                              ? "Hoje"
                              : `Há ${daysSince} ${
                                  daysSince === 1 ? "dia" : "dias"
                                }`}
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-4 text-right font-mono font-semibold text-zinc-100 tabular-nums">
                        {formatBRL(user.mrrAmount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
