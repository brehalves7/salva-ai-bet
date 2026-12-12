"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { HandCoins, Info, Loader2, Plus, Trash2 } from "lucide-react";
import { inputClass } from "@/components/bets/Modal";
import { parseDecimal, readApiError } from "@/lib/bet-ui";
import { formatPct, type AvulsoSummary } from "@/lib/avulso";
import { cn, formatBRL } from "@/lib/utils";

/** Campo + botão de aporte (painel e dentro do Nova Aposta). Grava em /api/avulso/deposits. */
export function DepositForm({
  suggested,
  onAdded,
}: {
  suggested?: number;
  onAdded?: (summary: AvulsoSummary) => void;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState(suggested ? suggested.toFixed(2).replace(".", ",") : "");
  const [saving, setSaving] = useState(false);

  async function add() {
    if (saving) return;
    const value = parseDecimal(amount);
    if (value === null || value <= 0) {
      toast.error("Informe o valor do aporte.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/avulso/deposits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: value }),
      });
      if (!res.ok) {
        toast.error(await readApiError(res, "Não foi possível salvar o aporte."));
        return;
      }
      const { summary } = (await res.json()) as { summary: AvulsoSummary };
      toast.success(`Aporte de ${formatBRL(value)} salvo. Disponível: ${formatBRL(summary.available)}.`);
      setAmount("");
      onAdded?.(summary);
      router.refresh();
    } catch {
      toast.error("Falha de conexão. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex gap-2">
      <input
        aria-label="Valor do aporte (R$)"
        className={cn(inputClass, "min-w-0 flex-1 tabular-nums")}
        inputMode="decimal"
        placeholder="Ex.: 20,00"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        onKeyDown={(e) => {
          // Dentro do Nova Aposta, Enter não pode enviar o bilhete.
          if (e.key === "Enter") {
            e.preventDefault();
            void add();
          }
        }}
      />
      <button
        type="button"
        onClick={() => void add()}
        disabled={saving}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-60 cursor-pointer"
      >
        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        Aporte
      </button>
    </div>
  );
}

/** Aportes do dia e explicação do percentual (só no estilo Avulso). */
export function AvulsoPanel({ summary }: { summary: AvulsoSummary }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  async function remove(id: string) {
    setRemoving(true);
    try {
      const res = await fetch(`/api/avulso/deposits/${id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error(await readApiError(res, "Não foi possível remover o aporte."));
        return;
      }
      toast.success("Aporte removido.");
      setConfirming(null);
      router.refresh();
    } catch {
      toast.error("Falha de conexão. Tente novamente.");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <section className="grid gap-5 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-5 lg:grid-cols-2">
      <div className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
          <HandCoins className="h-4 w-4 text-emerald-400" />
          Aportes de hoje
        </h2>
        <DepositForm />
        {summary.depositsToday.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Nenhum aporte hoje. Adicione quanto você colocou para as apostas contarem em %.
          </p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {summary.depositsToday.map((d) => (
              <li key={d.id} className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950/40 px-3 py-2">
                <span className="text-zinc-400 tabular-nums">
                  {new Date(d.createdAt).toLocaleTimeString("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: "America/Sao_Paulo",
                  })}
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-semibold text-zinc-100 tabular-nums">{formatBRL(d.amount)}</span>
                  {confirming === d.id ? (
                    <>
                      <button
                        type="button"
                        disabled={removing}
                        onClick={() => void remove(d.id)}
                        className="font-semibold text-red-400 disabled:opacity-50 cursor-pointer"
                      >
                        Remover
                      </button>
                      <button type="button" onClick={() => setConfirming(null)} className="text-zinc-400 cursor-pointer">
                        Manter
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Remover aporte de ${formatBRL(d.amount)}`}
                      onClick={() => setConfirming(d.id)}
                      className="text-zinc-500 hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-3 text-xs text-zinc-400">
        <dl className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-800 bg-zinc-950/40 p-3 tabular-nums">
          <div>
            <dt className="text-zinc-500">Saldo que veio de ontem</dt>
            <dd className="mt-0.5 font-semibold text-zinc-100">{formatBRL(summary.openingToday)}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">Aportado hoje</dt>
            <dd className="mt-0.5 font-semibold text-zinc-100">{formatBRL(summary.depositedToday)}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">Apostado hoje</dt>
            <dd className="mt-0.5 font-semibold text-zinc-100">
              {formatBRL(summary.stakedToday)}{" "}
              <span className="inline-block whitespace-nowrap text-amber-400">({formatPct(summary.pctStakedToday)} do dia)</span>
            </dd>
          </div>
          <div>
            <dt className="text-zinc-500">Disponível agora</dt>
            <dd className={cn("mt-0.5 font-semibold", summary.available < 0 ? "text-red-400" : "text-emerald-400")}>
              {formatBRL(summary.available)}
            </dd>
          </div>
        </dl>
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <div className="space-y-1">
            <p>
              <strong className="text-zinc-200">% do saldo</strong>: valor da aposta ÷ saldo disponível na hora dela. Fica
              gravado e não muda com novos aportes.
            </p>
            <p>
              <strong className="text-zinc-200">% do dia</strong>: valor da aposta ÷ (saldo que veio de ontem + aportes do
              dia). Se ajusta quando você aporta de novo no mesmo dia.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
