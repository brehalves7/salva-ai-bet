import Link from "next/link";
import { TrendingUp } from "lucide-react";
import { LEGAL } from "@/lib/legal";

/** Moldura das páginas públicas /privacidade e /termos. */
export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-12">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="mb-8 inline-flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
            <TrendingUp className="h-4 w-4" />
          </div>
          <span className="text-lg font-bold tracking-tight text-zinc-50">
            Salva Aí <span className="text-emerald-400">Bet</span>
          </span>
        </Link>
        <article className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6 sm:p-8 text-sm leading-relaxed text-zinc-300 [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-zinc-50 [&_li]:ml-5 [&_li]:list-disc [&_li]:mt-1 [&_p]:mt-2 [&_strong]:text-zinc-100">
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">{title}</h1>
          <p className="text-xs text-zinc-500">Última atualização: {LEGAL.lastUpdated}</p>
          {children}
        </article>
        <p className="mt-6 text-center text-xs text-zinc-500">
          <Link href="/privacidade" className="hover:text-zinc-300">
            Privacidade
          </Link>
          {" · "}
          <Link href="/termos" className="hover:text-zinc-300">
            Termos de Uso
          </Link>
          {" · "}
          <Link href="/dashboard/conta" className="hover:text-zinc-300">
            Minha conta
          </Link>
        </p>
      </div>
    </div>
  );
}
