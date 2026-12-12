"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save, Trash2, User, UserCheck } from "lucide-react";
import type { BankrollType } from "@prisma/client";
import { Modal, inputClass, labelClass } from "@/components/bets/Modal";
import { parseDecimal, readApiError } from "@/lib/bet-ui";
import { bankrollLabel, setActiveBankrollCookie } from "@/lib/bankroll-ui";
import type { BankrollView } from "@/lib/view-types";
import { cn, formatBRL, formatUnits } from "@/lib/utils";

const toInput = (value: number) => value.toFixed(2).replace(".", ",");

type BetsOnDelete = "move" | "delete";

/**
 * Cria (sem `bankroll`) ou edita uma banca: nome, tipo (própria ou tipster),
 * tipster e custo mensal do VIP, saldo inicial e valor da unidade (1u).
 * O saldo atual é sempre saldo inicial + lucro das apostas liquidadas.
 */
export function BankrollDialog({
  open,
  onClose,
  bankroll,
  settledProfit = 0,
  otherBankrolls = [],
  initialType = "PERSONAL",
}: {
  open: boolean;
  onClose: () => void;
  bankroll?: BankrollView;
  settledProfit?: number;
  /** Demais bancas do usuário (destino dos bilhetes ao excluir). */
  otherBankrolls?: BankrollView[];
  /** Tipo pré-marcado ao criar. */
  initialType?: BankrollType;
}) {
  const router = useRouter();
  const isEdit = Boolean(bankroll);
  const [name, setName] = useState(bankroll?.name ?? "");
  const [type, setType] = useState<BankrollType>(bankroll?.type ?? initialType);
  const [tipsterName, setTipsterName] = useState(bankroll?.tipsterName ?? "");
  const [subscriptionCost, setSubscriptionCost] = useState(
    bankroll && bankroll.subscriptionCost > 0 ? toInput(bankroll.subscriptionCost) : ""
  );
  const [initialBalance, setInitialBalance] = useState(bankroll ? toInput(bankroll.initialBalance) : "");
  const [unitValue, setUnitValue] = useState(bankroll ? toInput(bankroll.unitValue) : "");
  const [isDefault, setIsDefault] = useState(bankroll?.isDefault ?? false);
  const [recalculate, setRecalculate] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [betsOnDelete, setBetsOnDelete] = useState<BetsOnDelete>("move");
  const [moveTo, setMoveTo] = useState(otherBankrolls[0]?.id ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initial = parseDecimal(initialBalance);
  const unit = parseDecimal(unitValue);
  const cost = subscriptionCost.trim() ? parseDecimal(subscriptionCost) : 0;
  const unitChanged = Boolean(bankroll) && unit !== null && Math.abs(unit - (bankroll?.unitValue ?? 0)) > 0.0001;
  const projectedBalance = (initial ?? 0) + settledProfit;
  const canDelete = isEdit && otherBankrolls.length > 0;

  function close() {
    if (saving) return;
    setError(null);
    setConfirmDelete(false);
    onClose();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Dê um nome para a banca.");
    if (initial === null || initial < 0) return setError("Informe o saldo inicial em R$ (pode ser 0).");
    if (unit === null || unit <= 0) return setError("Informe quanto vale 1 unidade em R$ (maior que zero).");
    if (type === "TIPSTER" && (cost === null || cost < 0)) {
      return setError("Informe o custo mensal do VIP em R$ (0 se for grátis).");
    }

    setError(null);
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        type,
        tipsterName: type === "TIPSTER" ? tipsterName.trim() || null : null,
        subscriptionCost: type === "TIPSTER" ? cost ?? 0 : 0,
        initialBalance: initial,
        unitValue: unit,
        ...(isEdit
          ? { recalculateUnits: unitChanged && recalculate, ...(isDefault && !bankroll!.isDefault ? { isDefault: true } : {}) }
          : { isDefault }),
      };
      const res = await fetch(isEdit ? `/api/bankrolls/${bankroll!.id}` : "/api/bankrolls", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const message = await readApiError(res, "Não foi possível salvar a banca.");
        setError(message);
        toast.error(message);
        return;
      }
      if (!isEdit) {
        const data = (await res.json()) as { bankroll: BankrollView };
        setActiveBankrollCookie(data.bankroll.id);
        toast.success(`Banca "${data.bankroll.name}" criada e selecionada.`);
      } else {
        toast.success("Banca atualizada.");
      }
      setRecalculate(false);
      onClose();
      router.refresh();
    } catch {
      setError("Falha de conexão. Verifique a internet e tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!bankroll) return;
    setError(null);
    setSaving(true);
    try {
      const params = new URLSearchParams({ bets: betsOnDelete });
      if (betsOnDelete === "move" && moveTo) params.set("moveTo", moveTo);
      const res = await fetch(`/api/bankrolls/${bankroll.id}?${params}`, { method: "DELETE" });
      if (!res.ok) {
        const message = await readApiError(res, "Não foi possível excluir a banca.");
        setError(message);
        toast.error(message);
        return;
      }
      const data = (await res.json()) as { moved: number; deleted: number; destinationId: string };
      setActiveBankrollCookie(data.destinationId);
      toast.success(
        data.deleted > 0
          ? `Banca excluída com ${data.deleted} bilhete(s).`
          : data.moved > 0
            ? `Banca excluída. ${data.moved} bilhete(s) movido(s).`
            : "Banca excluída."
      );
      onClose();
      router.replace(window.location.pathname);
      router.refresh();
    } catch {
      setError("Falha de conexão. Verifique a internet e tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      busy={saving}
      title={isEdit ? "Configurar banca" : "Nova banca"}
      description={
        isEdit
          ? "Saldo inicial e valor da unidade usados em todos os cálculos de R$ e u desta banca."
          : "Separe sua banca própria das bancas de teste de cada tipster (grátis ou VIP)."
      }
      className="sm:max-w-lg"
      footer={
        <div className="flex items-center justify-between gap-2">
          {canDelete && !confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-medium text-red-400 transition-colors hover:bg-red-500/10 disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              Excluir
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={close}
              disabled={saving}
              className="rounded-xl border border-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              form="bankroll-form"
              disabled={saving || confirmDelete}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isEdit ? "Salvar banca" : "Criar banca"}
            </button>
          </div>
        </div>
      }
    >
      <form id="bankroll-form" onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tipo de banca">
          {(
            [
              { value: "PERSONAL", label: "Banca própria", hint: "Suas apostas", icon: User },
              { value: "TIPSTER", label: "Banca de tipster", hint: "Tips grátis ou VIP", icon: UserCheck },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const active = type === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setType(opt.value)}
                className={cn(
                  "flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer",
                  active ? "border-emerald-500/40 bg-emerald-500/10" : "border-zinc-800 bg-zinc-950/40 hover:border-zinc-700"
                )}
              >
                <Icon className={cn("mt-0.5 h-4 w-4", active ? "text-emerald-400" : "text-zinc-500")} />
                <span>
                  <span className="block text-sm font-semibold text-zinc-100">{opt.label}</span>
                  <span className="block text-[11px] text-zinc-500">{opt.hint}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div>
          <label className={labelClass} htmlFor="bankroll-name">
            Nome
          </label>
          <input
            id="bankroll-name"
            className={inputClass}
            maxLength={60}
            placeholder={type === "TIPSTER" ? "Ex.: Tipster X - Teste Grátis" : "Ex.: Minha Banca"}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        {type === "TIPSTER" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="bankroll-tipster">
                Tipster
              </label>
              <input
                id="bankroll-tipster"
                className={inputClass}
                maxLength={60}
                placeholder="Nome ou @ do tipster"
                value={tipsterName}
                onChange={(e) => setTipsterName(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="bankroll-cost">
                Custo mensal do VIP (R$)
              </label>
              <input
                id="bankroll-cost"
                className={cn(inputClass, "tabular-nums")}
                inputMode="decimal"
                placeholder="0,00 = grátis"
                value={subscriptionCost}
                onChange={(e) => setSubscriptionCost(e.target.value)}
              />
            </div>
          </div>
        )}

        {bankroll?.avulso && (
          <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-zinc-300">
            Esta banca está no estilo <strong>Avulso</strong>: o saldo vem dos aportes e o peso das apostas é em %. Saldo
            inicial e unidade abaixo só valem se você trocar para Banca Definida.
          </p>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="bankroll-initial">
              Saldo inicial (R$)
            </label>
            <input
              id="bankroll-initial"
              className={cn(inputClass, "tabular-nums")}
              inputMode="decimal"
              placeholder="Ex.: 1.000,00"
              value={initialBalance}
              onChange={(e) => setInitialBalance(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="bankroll-unit">
              Valor de 1 unidade (R$)
            </label>
            <input
              id="bankroll-unit"
              className={cn(inputClass, "tabular-nums")}
              inputMode="decimal"
              placeholder="Ex.: 50,00"
              value={unitValue}
              onChange={(e) => setUnitValue(e.target.value)}
            />
          </div>
        </div>

        <dl
          className={cn(
            "grid grid-cols-2 gap-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3 text-xs",
            bankroll?.avulso && "hidden"
          )}
        >
          <div>
            <dt className="text-zinc-500">Saldo atual (inicial + lucro)</dt>
            <dd className="mt-0.5 font-semibold text-zinc-100 tabular-nums">{formatBRL(projectedBalance)}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">Saldo em unidades</dt>
            <dd className="mt-0.5 font-semibold text-amber-400 tabular-nums">
              {unit !== null && unit > 0 ? formatUnits(projectedBalance / unit) : "—"}
            </dd>
          </div>
        </dl>

        {!bankroll?.isDefault && (
          <label className="flex items-center gap-3 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="h-4 w-4 accent-emerald-500"
            />
            Usar como banca padrão (recebe as apostas do bot e abre primeiro no painel)
          </label>
        )}

        {unitChanged && (
          <label className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={recalculate}
              onChange={(e) => setRecalculate(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-emerald-500"
            />
            <span>
              <span className="block font-semibold text-zinc-100">
                Recalcular as unidades das apostas já registradas
              </span>
              <span className="mt-0.5 block text-zinc-400">
                Desmarcado, cada aposta antiga mantém a stake em u da época (recomendado se você subiu a unidade
                porque a banca cresceu). Lucro e ROI em u do painel usam sempre o valor atual.
              </span>
            </span>
          </label>
        )}

        {confirmDelete && bankroll && (
          <div className="space-y-3 rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-xs">
            <p className="font-semibold text-red-300">Excluir &quot;{bankroll.name}&quot;? O que fazer com os bilhetes dela?</p>
            <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
              <input
                type="radio"
                name="bets-on-delete"
                checked={betsOnDelete === "move"}
                onChange={() => setBetsOnDelete("move")}
                className="accent-emerald-500"
              />
              Mover para
              <select
                value={moveTo}
                onChange={(e) => setMoveTo(e.target.value)}
                disabled={betsOnDelete !== "move"}
                className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-100"
              >
                {otherBankrolls.map((b) => (
                  <option key={b.id} value={b.id}>
                    {bankrollLabel(b)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
              <input
                type="radio"
                name="bets-on-delete"
                checked={betsOnDelete === "delete"}
                onChange={() => setBetsOnDelete("delete")}
                className="accent-red-500"
              />
              Apagar os bilhetes junto (não dá para desfazer)
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                disabled={saving}
                className="rounded-lg border border-zinc-800 px-3 py-1.5 font-medium text-zinc-300 hover:bg-zinc-800 cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={remove}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-500 px-3 py-1.5 font-semibold text-white hover:bg-red-400 disabled:opacity-60 cursor-pointer"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Excluir banca
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{error}</p>
        )}
      </form>
    </Modal>
  );
}
