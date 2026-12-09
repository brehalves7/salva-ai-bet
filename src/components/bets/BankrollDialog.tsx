"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Modal, inputClass, labelClass } from "@/components/bets/Modal";
import { parseDecimal, readApiError } from "@/lib/bet-ui";
import type { BankrollView } from "@/lib/view-types";
import { cn, formatBRL, formatUnits } from "@/lib/utils";

const toInput = (value: number) => value.toFixed(2).replace(".", ",");

/**
 * Configuração da banca: nome, saldo inicial e valor da unidade (1u).
 * O saldo atual é sempre saldo inicial + lucro das apostas liquidadas.
 */
export function BankrollDialog({
  open,
  onClose,
  bankroll,
  settledProfit,
}: {
  open: boolean;
  onClose: () => void;
  bankroll: BankrollView;
  settledProfit: number;
}) {
  const router = useRouter();
  const [name, setName] = useState(bankroll.name);
  const [initialBalance, setInitialBalance] = useState(toInput(bankroll.initialBalance));
  const [unitValue, setUnitValue] = useState(toInput(bankroll.unitValue));
  const [recalculate, setRecalculate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initial = parseDecimal(initialBalance);
  const unit = parseDecimal(unitValue);
  const unitChanged = unit !== null && Math.abs(unit - bankroll.unitValue) > 0.0001;
  const projectedBalance = (initial ?? 0) + settledProfit;

  function close() {
    if (saving) return;
    setName(bankroll.name);
    setInitialBalance(toInput(bankroll.initialBalance));
    setUnitValue(toInput(bankroll.unitValue));
    setRecalculate(false);
    setError(null);
    onClose();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Dê um nome para a banca.");
    if (initial === null || initial < 0) return setError("Informe o saldo inicial em R$ (pode ser 0).");
    if (unit === null || unit <= 0) return setError("Informe quanto vale 1 unidade em R$ (maior que zero).");

    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/bankrolls/${bankroll.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          initialBalance: initial,
          unitValue: unit,
          recalculateUnits: unitChanged && recalculate,
        }),
      });
      if (!res.ok) {
        const message = await readApiError(res, "Não foi possível salvar a banca.");
        setError(message);
        toast.error(message);
        return;
      }
      toast.success("Banca atualizada.");
      setRecalculate(false);
      onClose();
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
      title="Configurar banca"
      description="Saldo inicial e valor da unidade usados em todos os cálculos de R$ e u."
      className="sm:max-w-lg"
      footer={
        <div className="flex justify-end gap-2">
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
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar banca
          </button>
        </div>
      }
    >
      <form id="bankroll-form" onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className={labelClass} htmlFor="bankroll-name">
            Nome
          </label>
          <input
            id="bankroll-name"
            className={inputClass}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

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

        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3 text-xs">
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

        {error && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">{error}</p>
        )}
      </form>
    </Modal>
  );
}
