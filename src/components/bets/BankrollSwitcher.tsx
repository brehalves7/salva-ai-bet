"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Layers, Loader2, Plus, Wallet } from "lucide-react";
import { BankrollDialog } from "@/components/bets/BankrollDialog";
import { bankrollLabel, setActiveBankrollCookie } from "@/lib/bankroll-ui";
import { ALL_BANKROLLS, type BankrollView } from "@/lib/view-types";

/**
 * Seletor rápido da banca ativa (topo do painel e do Raio-X) + atalho para
 * criar banca. A escolha fica num cookie e vale para todas as telas.
 */
export function BankrollSwitcher({
  bankrolls,
  activeId,
}: {
  bankrolls: BankrollView[];
  /** Id da banca ativa ou ALL_BANKROLLS. */
  activeId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);

  function change(value: string) {
    setActiveBankrollCookie(value);
    startTransition(() => {
      // Tira um ?banca= antigo da URL para o cookie valer.
      router.replace(pathname);
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-2">
      <label className="relative flex min-w-0 items-center">
        <span className="sr-only">Banca ativa</span>
        <span className="pointer-events-none absolute left-3 text-emerald-400">
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : activeId === ALL_BANKROLLS ? (
            <Layers className="h-4 w-4" />
          ) : (
            <Wallet className="h-4 w-4" />
          )}
        </span>
        <select
          value={activeId}
          onChange={(e) => change(e.target.value)}
          disabled={pending}
          className="w-full max-w-[16rem] truncate rounded-xl border border-zinc-800 bg-zinc-900 py-2 pl-9 pr-8 text-sm font-medium text-zinc-100 transition-colors hover:border-zinc-700 focus:border-emerald-500/50 focus:outline-none disabled:opacity-60 cursor-pointer sm:max-w-xs"
        >
          {bankrolls.map((b) => (
            <option key={b.id} value={b.id}>
              {bankrollLabel(b)}
              {b.isDefault ? " ★" : ""}
            </option>
          ))}
          {bankrolls.length > 1 && <option value={ALL_BANKROLLS}>Todas as Bancas</option>}
        </select>
      </label>
      <button
        type="button"
        onClick={() => setCreating(true)}
        title="Criar banca (própria ou de tipster)"
        aria-label="Criar banca"
        className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-zinc-100 cursor-pointer"
      >
        <Plus className="h-4 w-4" />
        <span className="hidden sm:inline">Banca</span>
      </button>
      {creating && <BankrollDialog open onClose={() => setCreating(false)} />}
    </div>
  );
}
