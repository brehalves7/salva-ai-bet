"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { BillingCycle, Role } from "@prisma/client";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  DollarSign,
  Lock,
  Pencil,
  RefreshCw,
  Search,
  ShieldCheck,
  Ticket,
  Unlock,
  UserRound,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/bets/Modal";
import { CatalogAdminView } from "@/components/admin/CatalogAdminView";
import { parseDecimal, readApiError } from "@/lib/bet-ui";
import { ACCESS_STATE_LABELS, type AccessState } from "@/lib/billing/access";
import { BILLING_CYCLES, CYCLE_LABELS, DEFAULT_CYCLE_PRICE, planDisplayName } from "@/lib/billing/plans";
import { cn, formatBRL } from "@/lib/utils";
import type {
  AdminApiQuotaView,
  AdminOverviewView,
  AdminUserView,
  CatalogProductView,
} from "@/lib/view-types";

type ActionBody =
  | { action: "ACTIVATE"; billingCycle?: BillingCycle; planPrice?: number; currentPeriodEnd?: string }
  | { action: "BLOCK"; reason: string }
  | { action: "UNBLOCK" | "SET_FREE" | "CANCEL" }
  | { action: "EXTEND_TRIAL"; days: number }
  | { action: "UPDATE"; role?: Role; billingCycle?: BillingCycle; planPrice?: number | null; currentPeriodEnd?: string | null };

type Tab = "subscribers" | "catalog";

const STATE_STYLES: Record<AccessState, string> = {
  ACTIVE: "border-emerald-500/30 bg-emerald-500/15 text-emerald-400",
  TRIAL: "border-sky-500/30 bg-sky-500/15 text-sky-400",
  FREE: "border-zinc-600/40 bg-zinc-700/20 text-zinc-300",
  BLOCKED: "border-red-500/30 bg-red-500/15 text-red-400",
  CANCELED: "border-amber-500/30 bg-amber-500/15 text-amber-400",
};

const STATE_FILTERS: { id: "ALL" | AccessState | "OVERDUE"; label: string }[] = [
  { id: "ALL", label: "Todos" },
  { id: "ACTIVE", label: "Pagantes" },
  { id: "OVERDUE", label: "Atraso D+1" },
  { id: "BLOCKED", label: "Bloqueados" },
  { id: "TRIAL", label: "Teste" },
  { id: "FREE", label: "Free" },
  { id: "CANCELED", label: "Cancelados" },
];

const dateFmt = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  timeZone: "America/Sao_Paulo",
});
const fmtDate = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : "—");
const isOverdue = (u: AdminUserView) =>
  u.accessState === "BLOCKED" && (u.blockReason?.startsWith("Inadimplência") ?? false);

/** "AAAA-MM-DD" de hoje + N dias no fuso de Brasília (valor de <input type="date">). */
function brDateInput(daysAhead: number, from?: string | null): string {
  const base = from && new Date(from).getTime() > Date.now() ? new Date(from) : new Date();
  const target = new Date(base.getTime() + daysAhead * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(target);
}

function StateBadge({ state }: { state: AccessState }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase",
        STATE_STYLES[state]
      )}
    >
      {state === "ACTIVE" ? "Ativo" : ACCESS_STATE_LABELS[state]}
    </span>
  );
}

function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "zinc",
}: {
  label: string;
  value: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: "zinc" | "emerald" | "red";
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border bg-zinc-900/80 p-5",
        tone === "emerald" ? "border-emerald-500/30" : tone === "red" ? "border-red-500/30" : "border-zinc-800"
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{label}</span>
        <div
          className={cn(
            "rounded-xl p-2",
            tone === "red" ? "bg-red-500/15 text-red-400" : "bg-emerald-500/15 text-emerald-400"
          )}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p
        className={cn(
          "mt-3 text-3xl font-bold tabular-nums",
          tone === "emerald" ? "text-emerald-400" : tone === "red" ? "text-red-400" : "text-zinc-50"
        )}
      >
        {value}
      </p>
      <p className="mt-1.5 text-xs text-zinc-500 tabular-nums">{hint}</p>
    </div>
  );
}

function QuotaRow({ quota }: { quota: AdminApiQuotaView }) {
  const pct = quota.limit > 0 ? Math.min(100, (quota.usedInWindow / quota.limit) * 100) : 0;
  const tone = pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-emerald-500";

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-zinc-200">{quota.label}</span>
        <span className="text-zinc-400 tabular-nums">
          {quota.usedInWindow}/{quota.limit} por {quota.window}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-[11px] text-zinc-500 tabular-nums">
        {quota.keyConfigured ? (
          <>
            {quota.usedToday} chamadas hoje (UTC)
            {quota.reserve > 0 ? ` • reserva de ${quota.reserve}` : ""}
          </>
        ) : (
          <span className="text-amber-400">Sem chave no .env • modo demonstração</span>
        )}
      </p>
    </div>
  );
}

export function SuperAdminView({
  overview,
  users,
  totalUsers,
  products,
  currentAdminId,
}: {
  overview: AdminOverviewView;
  users: AdminUserView[];
  totalUsers: number;
  products: CatalogProductView[];
  currentAdminId: string;
}) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [tab, setTab] = useState<Tab>("subscribers");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState<(typeof STATE_FILTERS)[number]["id"]>("ALL");
  const [dialog, setDialog] = useState<{ kind: "renew" | "block" | "edit"; user: AdminUserView } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (stateFilter === "OVERDUE" ? !isOverdue(u) : stateFilter !== "ALL" && u.accessState !== stateFilter) {
        return false;
      }
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.linkCode ?? "").toLowerCase().includes(q)
      );
    });
  }, [users, search, stateFilter]);

  async function act(user: AdminUserView, body: ActionBody, success: string) {
    setBusyId(user.id);
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        toast.error(await readApiError(res, "Não foi possível atualizar o cliente."));
        return false;
      }
      toast.success(success);
      startTransition(() => router.refresh());
      return true;
    } catch {
      toast.error("Falha de rede. Tente de novo.");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  const closeAfter = async (promise: Promise<boolean>) => {
    if (await promise) setDialog(null);
  };

  const btn =
    "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 cursor-pointer";

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-zinc-800/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">Painel Super Admin</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
            Assinaturas, bloqueios &amp; catálogo
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Pagantes, bloqueio automático no dia seguinte ao vencimento (D+1), MRR (anuais ÷ 12) e a
            vitrine de Livros &amp; Cursos.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 px-3 py-1.5 text-xs text-zinc-400 tabular-nums">
          <Activity className={cn("h-3.5 w-3.5 text-emerald-400", refreshing && "animate-pulse")} />
          Atualizado às{" "}
          {new Intl.DateTimeFormat("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "America/Sao_Paulo",
          }).format(new Date(overview.generatedAt))}
        </span>
      </div>

      {/* Abas */}
      <div className="flex gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 p-1 w-fit" role="tablist">
        {(
          [
            { id: "subscribers", label: "Assinantes & Bloqueios", icon: Users },
            { id: "catalog", label: `Livros & Cursos (${products.length})`, icon: BookOpen },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer tabular-nums",
              tab === item.id ? "bg-emerald-500 text-zinc-950" : "text-zinc-400 hover:text-zinc-100"
            )}
          >
            <item.icon className="h-3.5 w-3.5" />
            {item.label}
          </button>
        ))}
      </div>

      {tab === "catalog" ? (
        <CatalogAdminView products={products} />
      ) : (
        <>
          {/* Métricas */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Pagantes Ativos"
              value={String(overview.activeSubscribers)}
              hint={`${overview.expiringSoon} vencem nos próximos 3 dias`}
              icon={CheckCircle2}
              tone="emerald"
            />
            <MetricCard
              label="Bloqueados D+1"
              value={String(overview.blockedOverdue)}
              hint={`+ ${overview.blockedManual} bloqueados manualmente`}
              icon={AlertTriangle}
              tone="red"
            />
            <MetricCard
              label="Usuários Free"
              value={String(overview.freeUsers)}
              hint={`${overview.trialUsers} em teste • ${overview.canceledUsers} cancelados • ${overview.totalUsers} no total`}
              icon={UserRound}
            />
            <MetricCard
              label="MRR"
              value={formatBRL(overview.mrr)}
              hint={`${formatBRL(overview.mrrFromAnnual)} de anuais (÷ 12)`}
              icon={DollarSign}
              tone="emerald"
            />
          </section>

          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <MetricCard
              label="Apostas Totais"
              value={overview.totalBets.toLocaleString("pt-BR")}
              hint="Bilhetes cadastrados por todos"
              icon={Ticket}
            />
            <div className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Cota Gratuita das APIs
              </span>
              {overview.apiQuota.map((quota) => (
                <QuotaRow key={quota.provider} quota={quota} />
              ))}
            </div>
          </section>

          {/* Clientes */}
          <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80">
            <div className="flex flex-col gap-3 border-b border-zinc-800 p-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="relative w-full lg:max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar nome, e-mail ou SAB-XXXX..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {STATE_FILTERS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setStateFilter(item.id)}
                    className={cn(
                      "rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer",
                      stateFilter === item.id
                        ? "bg-zinc-800 text-zinc-50"
                        : "text-zinc-400 hover:text-zinc-100"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
                <span className="ml-1 text-xs text-zinc-500 tabular-nums">
                  {filtered.length} de {totalUsers}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1080px] text-left text-sm">
                <thead className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Cliente</th>
                    <th className="px-3 py-3 font-semibold">Plano</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">Vencimento</th>
                    <th className="px-3 py-3 font-semibold">Bloqueio</th>
                    <th className="px-3 py-3 text-right font-semibold">MRR</th>
                    <th className="px-5 py-3 text-right font-semibold">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-10 text-center text-sm text-zinc-500">
                        Nenhum cliente com esses filtros.
                      </td>
                    </tr>
                  )}
                  {filtered.map((user) => {
                    const busy = busyId === user.id;
                    const blocked = user.accessState === "BLOCKED";
                    return (
                      <tr key={user.id} className="align-top hover:bg-zinc-900/60">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-1.5">
                            <p className="font-medium text-zinc-100">{user.name}</p>
                            {user.role === "ADMIN" && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-400">
                                <ShieldCheck className="h-2.5 w-2.5" /> Admin
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-500">{user.email}</p>
                          <p className="font-mono text-[11px] text-zinc-600 tabular-nums">{user.linkCode ?? "—"}</p>
                        </td>
                        <td className="px-3 py-3">
                          <p
                            className={cn(
                              "text-xs font-semibold",
                              user.plan === "PAID" ? "text-emerald-400" : "text-zinc-400"
                            )}
                          >
                            {planDisplayName(user.plan, user.billingCycle)}
                          </p>
                          <p className="text-[11px] text-zinc-500 tabular-nums">
                            {user.plan === "PAID" && user.planPrice !== null
                              ? `${formatBRL(user.planPrice)}${user.billingCycle === "ANNUAL" ? "/ano" : "/mês"}`
                              : "—"}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <StateBadge state={user.accessState} />
                          {user.accessState === "TRIAL" && (
                            <p className="mt-1 text-[11px] text-zinc-500 tabular-nums">
                              teste até {fmtDate(user.trialEndsAt)}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-3 text-xs text-zinc-300 tabular-nums">
                          {user.plan === "PAID" ? fmtDate(user.currentPeriodEnd) : "—"}
                        </td>
                        <td className="max-w-[240px] px-3 py-3 text-xs">
                          {blocked ? (
                            <>
                              <p className="font-medium text-red-400 tabular-nums">{fmtDate(user.blockedAt)}</p>
                              <p className="mt-0.5 leading-snug text-zinc-400">{user.blockReason ?? "Sem motivo"}</p>
                            </>
                          ) : (
                            <span className="text-zinc-600">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-zinc-100 tabular-nums">
                          {user.mrrAmount > 0 ? formatBRL(user.mrrAmount) : "—"}
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setDialog({ kind: "renew", user })}
                              className={cn(btn, "border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10")}
                              title="Ativar ou renovar o plano pago"
                            >
                              <RefreshCw className="h-3 w-3" />
                              {user.plan === "PAID" && !blocked ? "Renovar" : "Ativar"}
                            </button>
                            {blocked ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => act(user, { action: "UNBLOCK" }, `${user.name} desbloqueado.`)}
                                className={cn(btn, "border-amber-500/30 text-amber-400 hover:bg-amber-500/10")}
                                title="Tirar o bloqueio (pago vencido volta para Free)"
                              >
                                <Unlock className="h-3 w-3" />
                                Desbloquear
                              </button>
                            ) : (
                              user.role !== "ADMIN" && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setDialog({ kind: "block", user })}
                                  className={cn(btn, "border-red-500/30 text-red-400 hover:bg-red-500/10")}
                                  title="Bloquear manualmente com motivo"
                                >
                                  <Lock className="h-3 w-3" />
                                  Bloquear
                                </button>
                              )
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                act(user, { action: "EXTEND_TRIAL", days: 7 }, `+7 dias de teste para ${user.name}.`)
                              }
                              className={cn(btn, "border-sky-500/30 text-sky-400 hover:bg-sky-500/10")}
                              title="Liberar acesso: +7 dias de teste"
                            >
                              +7 dias
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setDialog({ kind: "edit", user })}
                              className={cn(btn, "border-zinc-700 text-zinc-300 hover:bg-zinc-800")}
                              title="Editar role, ciclo, preço, vencimento ou rebaixar"
                            >
                              <Pencil className="h-3 w-3" />
                              Editar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {dialog?.kind === "renew" && (
        <RenewDialog
          key={dialog.user.id}
          user={dialog.user}
          busy={busyId === dialog.user.id}
          onClose={() => setDialog(null)}
          onSave={(body) =>
            closeAfter(act(dialog.user, body, `Plano de ${dialog.user.name} ativo até ${fmtDate(`${body.currentPeriodEnd}T15:00:00Z`)}.`))
          }
        />
      )}
      {dialog?.kind === "block" && (
        <BlockDialog
          key={dialog.user.id}
          user={dialog.user}
          busy={busyId === dialog.user.id}
          onClose={() => setDialog(null)}
          onSave={(reason) => closeAfter(act(dialog.user, { action: "BLOCK", reason }, `${dialog.user.name} bloqueado.`))}
        />
      )}
      {dialog?.kind === "edit" && (
        <EditUserDialog
          key={dialog.user.id}
          user={dialog.user}
          isSelf={dialog.user.id === currentAdminId}
          busy={busyId === dialog.user.id}
          onClose={() => setDialog(null)}
          onSave={(body, message) => closeAfter(act(dialog.user, body, message))}
        />
      )}
    </div>
  );
}

const field =
  "w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none disabled:opacity-50";

function DialogFooter({
  busy,
  onClose,
  onConfirm,
  disabled,
  label,
  danger,
}: {
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
  disabled?: boolean;
  label: string;
  danger?: boolean;
}) {
  return (
    <div className="flex justify-end gap-2">
      <button
        type="button"
        onClick={onClose}
        disabled={busy}
        className="rounded-xl border border-zinc-800 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-900 cursor-pointer"
      >
        Cancelar
      </button>
      <button
        type="button"
        onClick={onConfirm}
        disabled={busy || disabled}
        className={cn(
          "rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-50 cursor-pointer",
          danger ? "bg-red-500 text-zinc-50 hover:bg-red-400" : "bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
        )}
      >
        {busy ? "Salvando..." : label}
      </button>
    </div>
  );
}

function RenewDialog({
  user,
  busy,
  onClose,
  onSave,
}: {
  user: AdminUserView;
  busy: boolean;
  onClose: () => void;
  onSave: (body: Extract<ActionBody, { action: "ACTIVATE" }> & { currentPeriodEnd: string }) => void;
}) {
  const inGoodStanding = user.plan === "PAID" && user.accessState === "ACTIVE";
  const [cycle, setCycle] = useState<BillingCycle>(user.billingCycle ?? "MONTHLY");
  const [price, setPrice] = useState(
    String(user.planPrice ?? DEFAULT_CYCLE_PRICE[user.billingCycle ?? "MONTHLY"]).replace(".", ",")
  );
  const days = (c: BillingCycle) => (c === "ANNUAL" ? 365 : 30);
  const [periodEnd, setPeriodEnd] = useState(
    brDateInput(days(user.billingCycle ?? "MONTHLY"), inGoodStanding ? user.currentPeriodEnd : null)
  );

  const changeCycle = (next: BillingCycle) => {
    setCycle(next);
    setPrice(String(DEFAULT_CYCLE_PRICE[next]).replace(".", ","));
    setPeriodEnd(brDateInput(days(next), inGoodStanding ? user.currentPeriodEnd : null));
  };

  const parsedPrice = parseDecimal(price);
  const invalid = parsedPrice === null || parsedPrice < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd);
  const monthly = parsedPrice === null ? 0 : cycle === "ANNUAL" ? parsedPrice / 12 : parsedPrice;

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={inGoodStanding ? `Renovar ${user.name}` : `Ativar plano de ${user.name}`}
      description="Plano pago ativo até a data abaixo. Sem nova renovação, o acesso trava no dia seguinte (D+1)."
      footer={
        <DialogFooter
          busy={busy}
          onClose={onClose}
          disabled={invalid}
          label={inGoodStanding ? "Renovar" : "Ativar"}
          onConfirm={() =>
            !invalid &&
            onSave({ action: "ACTIVATE", billingCycle: cycle, planPrice: parsedPrice!, currentPeriodEnd: periodEnd })
          }
        />
      }
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">Ciclo</span>
          <select value={cycle} onChange={(e) => changeCycle(e.target.value as BillingCycle)} className={field}>
            {BILLING_CYCLES.map((c) => (
              <option key={c} value={c}>
                {CYCLE_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">
            Preço {cycle === "ANNUAL" ? "anual" : "mensal"} (R$)
          </span>
          <input
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className={cn(field, "tabular-nums", parsedPrice === null && "border-red-500")}
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">Vence em</span>
          <input
            type="date"
            value={periodEnd}
            onChange={(e) => setPeriodEnd(e.target.value)}
            className={cn(field, "tabular-nums")}
          />
        </label>
      </div>
      <p className="mt-3 text-xs text-zinc-500 tabular-nums">
        Entra no MRR: {formatBRL(monthly)}/mês{cycle === "ANNUAL" ? " (÷ 12)" : ""}. Tira qualquer bloqueio.
      </p>
    </Modal>
  );
}

function BlockDialog({
  user,
  busy,
  onClose,
  onSave,
}: {
  user: AdminUserView;
  busy: boolean;
  onClose: () => void;
  onSave: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const valid = reason.trim().length >= 3;
  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={`Bloquear ${user.name}`}
      description="Trava Radar, análise de confronto, múltiplas bancas e o bot. Os dados do cliente continuam salvos."
      footer={
        <DialogFooter
          busy={busy}
          onClose={onClose}
          disabled={!valid}
          label="Bloquear"
          danger
          onConfirm={() => valid && onSave(reason.trim())}
        />
      }
    >
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-zinc-400">Motivo (aparece para o cliente no site e no chat)</span>
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={200}
          rows={3}
          placeholder="Ex.: Chargeback no cartão em 05/12."
          className={field}
        />
      </label>
    </Modal>
  );
}

function EditUserDialog({
  user,
  isSelf,
  busy,
  onClose,
  onSave,
}: {
  user: AdminUserView;
  isSelf: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (body: ActionBody, message: string) => void;
}) {
  const [role, setRole] = useState<Role>(user.role);
  const [cycle, setCycle] = useState<BillingCycle>(user.billingCycle ?? "MONTHLY");
  const [price, setPrice] = useState(user.planPrice !== null ? String(user.planPrice).replace(".", ",") : "");
  const [periodEnd, setPeriodEnd] = useState(
    user.currentPeriodEnd
      ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(user.currentPeriodEnd))
      : ""
  );
  const roleLocked = user.role === "ADMIN" && (isSelf || user.isEnvAdmin);
  const isPaid = user.plan === "PAID";
  const parsedPrice = price.trim() === "" ? null : parseDecimal(price);
  const priceInvalid = price.trim() !== "" && (parsedPrice === null || parsedPrice < 0);

  const submit = () => {
    if (priceInvalid) return;
    const body: Extract<ActionBody, { action: "UPDATE" }> = { action: "UPDATE" };
    if (role !== user.role) body.role = role;
    if (isPaid) {
      if (cycle !== (user.billingCycle ?? "MONTHLY")) body.billingCycle = cycle;
      if (parsedPrice !== user.planPrice) body.planPrice = parsedPrice;
      const currentEnd = user.currentPeriodEnd
        ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(user.currentPeriodEnd))
        : "";
      if (periodEnd !== currentEnd) body.currentPeriodEnd = periodEnd || null;
    }
    if (Object.keys(body).length === 1) {
      onClose();
      return;
    }
    onSave(body, `${user.name} atualizado.`);
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={`Editar ${user.name}`}
      description={user.email}
      footer={<DialogFooter busy={busy} onClose={onClose} disabled={priceInvalid} label="Salvar" onConfirm={submit} />}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">Role</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            disabled={roleLocked}
            className={field}
          >
            <option value="USER">Usuário</option>
            <option value="ADMIN">Admin</option>
          </select>
          {roleLocked && (
            <span className="block text-[11px] text-zinc-500">
              {isSelf ? "Você não pode rebaixar a própria conta." : "Admin fixado por ADMIN_EMAIL no .env."}
            </span>
          )}
        </label>
        {isPaid ? (
          <>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-zinc-400">Ciclo</span>
              <select value={cycle} onChange={(e) => setCycle(e.target.value as BillingCycle)} className={field}>
                {BILLING_CYCLES.map((c) => (
                  <option key={c} value={c}>
                    {CYCLE_LABELS[c]}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-zinc-400">
                Preço {cycle === "ANNUAL" ? "anual" : "mensal"} (R$)
              </span>
              <input
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder={String(DEFAULT_CYCLE_PRICE[cycle]).replace(".", ",")}
                className={cn(field, "tabular-nums", priceInvalid && "border-red-500")}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-zinc-400">Vencimento</span>
              <input
                type="date"
                value={periodEnd}
                onChange={(e) => setPeriodEnd(e.target.value)}
                className={cn(field, "tabular-nums")}
              />
            </label>
          </>
        ) : (
          <p className="self-end text-xs text-zinc-500">
            Cliente no Free. Use <strong className="text-zinc-300">Ativar</strong> na tabela para liberar o plano pago.
          </p>
        )}
      </div>

      {(isPaid || user.accessState === "BLOCKED") && (
        <div className="mt-5 flex flex-wrap gap-2 border-t border-zinc-800 pt-4">
          <button
            type="button"
            disabled={busy}
            onClick={() => onSave({ action: "SET_FREE" }, `${user.name} rebaixado para o Free.`)}
            className="rounded-xl border border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
          >
            Rebaixar para Free
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onSave({ action: "CANCEL" }, `Assinatura de ${user.name} cancelada.`)}
            className="rounded-xl border border-amber-500/30 px-3 py-1.5 text-xs font-medium text-amber-400 hover:bg-amber-500/10 disabled:opacity-50 cursor-pointer"
          >
            Cancelar assinatura
          </button>
        </div>
      )}
    </Modal>
  );
}
