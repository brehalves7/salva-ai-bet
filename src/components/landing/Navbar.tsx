import Link from "next/link";
import { TrendingUp, ArrowRight, Activity } from "lucide-react";

export function Navbar() {
  return (
    <header className="sticky top-0 z-50 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 transition-colors group-hover:bg-emerald-500 group-hover:text-zinc-950">
            <TrendingUp className="h-5 w-5" />
          </div>
          <div className="flex flex-col">
            <span className="text-base font-bold tracking-tight text-zinc-50 leading-none">
              Salva Aí <span className="text-emerald-400">Bet</span>
            </span>
            <span className="text-[10px] font-medium uppercase tracking-widest text-zinc-500 mt-0.5">
              Gestão & Raio-X IA
            </span>
          </div>
        </Link>

        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-zinc-400">
          <Link href="/#como-funciona" className="hover:text-zinc-50 transition-colors">
            Como funciona
          </Link>
          <Link href="/#recursos" className="hover:text-zinc-50 transition-colors">
            Raio-X & Recursos
          </Link>
          <Link href="/#planos" className="hover:text-zinc-50 transition-colors">
            Planos
          </Link>
          <Link href="/conteudos" className="hover:text-zinc-50 transition-colors">
            Livros &amp; Cursos
          </Link>
          <Link
            href="/dashboard/analytics"
            className="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 transition-colors"
          >
            <Activity className="h-4 w-4" />
            Ver Demo Raio-X
          </Link>
        </nav>

        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="rounded-lg px-3.5 py-2 text-sm font-medium text-zinc-300 hover:text-white hover:bg-zinc-900 transition-colors"
          >
            Entrar
          </Link>
          <Link
            href="/register"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-zinc-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 transition-all"
          >
            <span>Testar 7 Dias</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </header>
  );
}
