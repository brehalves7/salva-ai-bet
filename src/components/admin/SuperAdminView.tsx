"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Plan, PlanStatus, Role } from "@prisma/client";
import {
  Activity,
  CheckCircle2,
  DollarSign,
  Pencil,
  Power,
  Search,
  ShieldCheck,
  Ticket,
  Unlock,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Modal } from "@/components/bets/Modal";
import { parseDecimal, readApiError } from "@/lib/bet-ui";
import {
  DEFAULT_PLAN_PRICE,
  PLANS,
  PLAN_LABELS,
  PLAN_STATUSES,
  PLAN_STATUS_LABELS,
} from "@/lib/plans";
import { cn, formatBRL } from "@/lib/utils";
import type { AdminApiQuotaView, AdminOverviewView, AdminUserView } from "@/lib/view-types";

type PatchBody = {
  plan?: Plan;
  planStatus?: PlanStatus;
  role?: Role;
  planPrice?: number | null;
  extendTrialDays?: number;
};

const STATUS_STYLES: Record<PlanStatus, string> = {
  ACTIVE: "border-emerald-500/30 bg-emerald-500/15 text-emerald-400",
  TRIAL: "border-sky-500/30 bg-sky-500/15 text-sky-400",
  PAST_DUE: "border-amber-500/30 bg-amber-500/15 text-amber-400",
  CANCELED: "border-red-500/30 bg-red-500/15 text-red-400",
  INACTIVE: "border-zinc-600/40 bg-zinc-700/20 text-zinc-400",
};

const PLAN_STYLES: Record<Plan, string> = {
  FREE: "text-zinc-400",
  PRO: "text-emerald-400",
  ANNUAL: "text-amber-400",
};

const dateFmt = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  timeZone: "America/Sao_Paulo",
});

const fmtDate = (iso: string | null) => (iso ? dateFmt.format(new Date(iso)) : "—");

function StatusBadge({ status }: { status: PlanStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase",
        STATUS_STYLES[status]
      )}
    >
      {PLAN_STATUS_LABELS[status]}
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
  tone?: "zinc" | "emerald";
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border bg-zinc-900/80 p-5",
        tone === "emerald" ? "border-emerald-500/30" : "border-zinc-800"
      )}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{label}</span>
        <div className="rounded-xl bg-emerald-500/15 p-2 text-emerald-400">
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p
        className={cn(
          "mt-3 text-3xl font-bold tabular-nums",
          tone === "emerald" ? "text-emerald-400" : "text-zinc-50"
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
  currentAdminId,
}: {
  overview: AdminOverviewView;
  users: AdminUserView[];
  totalUsers: number;
  currentAdminId: string;
}) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState<"ALL" | Plan | "ADMIN">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | PlanStatus>("ALL");
  const [editing, setEditing] = useState<AdminUserView | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (planFilter === "ADMIN" ? u.role !== "ADMIN" : planFilter !== "ALL" && u.plan !== planFilter) {
        return false;
      }
      if (statusFilter !== "ALL" && u.planStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.linkCode ?? "").toLowerCase().includes(q)
      );
    });
  }, [users, search, planFilter, statusFilter]);

  async function patchUser(user: AdminUserView, body: PatchBody, success: string) {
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

  const toggleActive = (user: AdminUserView) =>
    user.planStatus === "ACTIVE"
      ? patchUser(user, { planStatus: "INACTIVE" }, `Plano de ${user.name} desativado.`)
      : patchUser(
          user,
          // Ativar conta FREE vira Pro Mensal (preço de tabela); planos pagos mantêm o preço.
          user.plan === "FREE" ? { planStatus: "ACTIVE", plan: "PRO" } : { planStatus: "ACTIVE" },
          `Plano de ${user.name} ativado.`
        );

  const grantAccess = (user: AdminUserView) =>
    patchUser(user, { extendTrialDays: 7 }, `+7 dias de acesso liberados para ${user.name}.`);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-zinc-800/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Painel Super Admin
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-zinc-50 sm:text-3xl">
            Métricas do SaaS &amp; Clientes
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Usuários, assinantes, MRR (planos anuais ÷ 12), volume de apostas e consumo da cota
            gratuita das APIs esportivas.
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

      {/* Métricas */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="Usuários"
          value={String(overview.totalUsers)}
          hint={`${overview.trialUsers} em teste`}
          icon={Users}
        />
        <MetricCard
          label="Ativos"
          value={String(overview.activeSubscribers)}
          hint={`${overview.inactiveUsers} inativos, pendentes ou cancelados`}
          icon={CheckCircle2}
          tone="emerald"
        />
        <MetricCard
          label="MRR"
          value={formatBRL(overview.mrr)}
          hint={`${formatBRL(overview.mrrFromAnnual)} de anuais (÷ 12)`}
          icon={DollarSign}
          tone="emerald"
        />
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
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value as typeof planFilter)}
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 focus:border-emerald-500 focus:outline-none"
              aria-label="Filtrar por plano"
            >
              <option value="ALL">Todos os planos</option>
              {PLANS.map((plan) => (
                <option key={plan} value={plan}>
                  {PLAN_LABELS[plan]}
                </option>
              ))}
              <option value="ADMIN">Só admins</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 focus:border-emerald-500 focus:outline-none"
              aria-label="Filtrar por status"
            >
              <option value="ALL">Todos os status</option>
              {PLAN_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PLAN_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
            <span className="text-xs text-zinc-500 tabular-nums">
              {filtered.length} de {totalUsers}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Cliente</th>
                <th className="px-3 py-3 font-semibold">Plano</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 text-right font-semibold">MRR</th>
                <th className="px-3 py-3 text-right font-semibold">Apostas</th>
                <th className="px-3 py-3 font-semibold">Cadastro</th>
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
                const isActive = user.planStatus === "ACTIVE";
                return (
                  <tr key={user.id} className="hover:bg-zinc-900/60">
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
                      <p className="font-mono text-[11px] text-zinc-600 tabular-nums">
                        {user.linkCode ?? "—"}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <p className={cn("text-xs font-semibold", PLAN_STYLES[user.plan])}>
                        {PLAN_LABELS[user.plan]}
                      </p>
                      <p className="text-[11px] text-zinc-500 tabular-nums">
                        {user.planPrice !== null
                          ? `${formatBRL(user.planPrice)}${user.plan === "ANNUAL" ? "/ano" : "/mês"}`
                          : "—"}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={user.planStatus} />
                      {user.planStatus === "TRIAL" && (
                        <p className="mt-1 text-[11px] text-zinc-500 tabular-nums">
                          até {fmtDate(user.trialEndsAt)}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-semibold text-zinc-100 tabular-nums">
                      {user.mrrAmount > 0 ? formatBRL(user.mrrAmount) : "—"}
                    </td>
                    <td className="px-3 py-3 text-right text-zinc-300 tabular-nums">
                      {user.betsTotal}
                    </td>
                    <td className="px-3 py-3 text-xs text-zinc-400 tabular-nums">
                      {fmtDate(user.createdAt)}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => toggleActive(user)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors disabled:opacity-50 cursor-pointer",
                            isActive
                              ? "border-red-500/30 text-red-400 hover:bg-red-500/10"
                              : "border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"
                          )}
                          title={isActive ? "Desativar plano" : "Ativar plano"}
                        >
                          <Power className="h-3 w-3" />
                          {isActive ? "Desativar" : "Ativar"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => grantAccess(user)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/30 px-2 py-1 text-[11px] font-medium text-amber-400 transition-colors hover:bg-amber-500/10 disabled:opacity-50 cursor-pointer"
                          title="Liberar acesso: +7 dias de teste"
                        >
                          <Unlock className="h-3 w-3" />
                          +7 dias
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditing(user)}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
                          title="Editar plano, status e role"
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

      {editing && (
        <EditUserDialog
          key={editing.id}
          user={editing}
          isSelf={editing.id === currentAdminId}
          busy={busyId === editing.id}
          onClose={() => setEditing(null)}
          onSave={async (body) => {
            const ok = await patchUser(editing, body, `${editing.name} atualizado.`);
            if (ok) setEditing(null);
          }}
        />
      )}
    </div>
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
  onSave: (body: PatchBody) => void;
}) {
  const [plan, setPlan] = useState<Plan>(user.plan);
  const [status, setStatus] = useState<PlanStatus>(user.planStatus);
  const [role, setRole] = useState<Role>(user.role);
  const [price, setPrice] = useState(
    String(user.planPrice ?? DEFAULT_PLAN_PRICE[user.plan] ?? "").replace(".", ",")
  );
  const roleLocked = user.role === "ADMIN" && (isSelf || user.isEnvAdmin);

  const changePlan = (next: Plan) => {
    setPlan(next);
    setPrice(String(DEFAULT_PLAN_PRICE[next] ?? "").replace(".", ","));
  };

  const parsedPrice = plan === "FREE" ? null : parseDecimal(price);
  const monthly =
    parsedPrice === null ? 0 : plan === "ANNUAL" ? parsedPrice / 12 : parsedPrice;
  const priceInvalid = plan !== "FREE" && (parsedPrice === null || parsedPrice < 0);

  const submit = () => {
    if (priceInvalid) return;
    const body: PatchBody = {};
    if (plan !== user.plan) body.plan = plan;
    if (status !== user.planStatus) body.planStatus = status;
    if (role !== user.role) body.role = role;
    if (plan !== "FREE" && parsedPrice !== user.planPrice) body.planPrice = parsedPrice;
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    onSave(body);
  };

  const field =
    "w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none disabled:opacity-50";

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={`Editar ${user.name}`}
      description={user.email}
      footer={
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
            onClick={submit}
            disabled={busy || priceInvalid}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            {busy ? "Salvando..." : "Salvar"}
          </button>
        </div>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">Plano</span>
          <select value={plan} onChange={(e) => changePlan(e.target.value as Plan)} className={field}>
            {PLANS.map((p) => (
              <option key={p} value={p}>
                {PLAN_LABELS[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as PlanStatus)}
            className={field}
          >
            {PLAN_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PLAN_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-zinc-400">
            Preço {plan === "ANNUAL" ? "anual" : "mensal"} (R$)
          </span>
          <input
            inputMode="decimal"
            value={plan === "FREE" ? "" : price}
            onChange={(e) => setPrice(e.target.value)}
            disabled={plan === "FREE"}
            placeholder={plan === "FREE" ? "Sem cobrança" : "49,90"}
            className={cn(field, "tabular-nums", priceInvalid && "border-red-500")}
          />
          <span className="block text-[11px] text-zinc-500 tabular-nums">
            {status === "ACTIVE"
              ? `Entra no MRR: ${formatBRL(monthly)}/mês${plan === "ANNUAL" ? " (÷ 12)" : ""}`
              : "Fora do MRR (só status Ativo conta)"}
          </span>
        </label>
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
      </div>
    </Modal>
  );
}
