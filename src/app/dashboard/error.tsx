"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

/** Erro inesperado ao carregar o painel (ex.: banco fora do ar). */
export default function DashboardError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4 rounded-2xl border border-red-500/30 bg-zinc-900/80 px-6 py-12 text-center">
      <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-red-400">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-zinc-50">Não foi possível carregar seus dados</h2>
        <p className="text-sm text-zinc-400">
          Pode ser uma instabilidade na conexão com o banco. Suas apostas estão salvas; tente de novo em alguns
          segundos.
        </p>
        {error.digest && <p className="font-mono text-[11px] text-zinc-600">Código: {error.digest}</p>}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => unstable_retry()}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" />
          Tentar de novo
        </button>
        <Link
          href="/dashboard"
          className="rounded-xl border border-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
        >
          Voltar ao painel
        </Link>
      </div>
    </div>
  );
}
