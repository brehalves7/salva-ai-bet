import Link from "next/link";
import { Check, Lock, Sparkles } from "lucide-react";
import {
  PAID_FEATURES,
  accessDeniedMessage,
  type Access,
  type PaidFeature,
} from "@/lib/billing/access";

/**
 * Tela exibida no lugar de um recurso pago quando o usuário é Free, teve o
 * teste encerrado, cancelou ou foi bloqueado (D+1). Server Component.
 */
export function PaidFeatureGate({ feature, access }: { feature: PaidFeature; access: Access | null }) {
  const blocked = access?.state === "BLOCKED";
  const message = access
    ? accessDeniedMessage(access, "web")
    : "Este recurso é do plano Pro.";

  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6 sm:p-8">
      <div
        className={
          blocked
            ? "inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1 text-xs font-semibold text-red-400"
            : "inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-400"
        }
      >
        <Lock className="h-3.5 w-3.5" />
        {blocked ? "Acesso bloqueado" : "Recurso do plano Pro"}
      </div>
      <h1 className="mt-4 text-2xl font-bold tracking-tight text-zinc-50">{PAID_FEATURES[feature]}</h1>
      <p className="mt-2 text-sm leading-relaxed text-zinc-400">{message}</p>

      <ul className="mt-6 space-y-2.5 border-t border-zinc-800 pt-5">
        {Object.entries(PAID_FEATURES).map(([key, label]) => (
          <li key={key} className="flex items-start gap-2 text-sm text-zinc-300">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            {label}
          </li>
        ))}
      </ul>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/#planos"
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
        >
          <Sparkles className="h-4 w-4" />
          {blocked ? "Renovar plano" : "Ver planos"}
        </Link>
        <Link
          href="/dashboard"
          className="rounded-xl border border-zinc-700 px-4 py-2.5 text-sm font-medium text-zinc-200 hover:bg-zinc-800"
        >
          Voltar ao painel
        </Link>
      </div>
    </div>
  );
}
