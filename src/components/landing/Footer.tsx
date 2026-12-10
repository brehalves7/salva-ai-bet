import Link from "next/link";
import { TrendingUp, AlertTriangle } from "lucide-react";

export function Footer() {
  return (
    <footer className="bg-zinc-950 py-12">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
              <TrendingUp className="h-4 w-4" />
            </div>
            <div>
              <span className="text-sm font-bold text-zinc-100">
                Salva Aí <span className="text-emerald-400">Bet</span>
              </span>
              <p className="text-xs text-zinc-500">
                Gestão de Banca &amp; Raio-X Estatístico
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-zinc-400">
            <Link href="/dashboard" className="hover:text-zinc-100">
              Painel
            </Link>
            <Link href="/dashboard/analytics" className="hover:text-zinc-100">
              Raio-X &amp; Probabilidades
            </Link>
            <Link href="/conteudos" className="hover:text-zinc-100">
              Livros &amp; Cursos
            </Link>
            <Link href="/privacidade" className="hover:text-zinc-100">
              Privacidade
            </Link>
            <Link href="/termos" className="hover:text-zinc-100">
              Termos de Uso
            </Link>
            <Link href="/login" className="hover:text-zinc-100">
              Entrar
            </Link>
            <Link href="/register" className="hover:text-zinc-100">
              Criar Conta
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 flex items-start gap-3">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs leading-relaxed text-zinc-400">
            <strong className="text-amber-300">+18 | Jogo Responsável:</strong>{" "}
            O Salva Aí Bet é uma plataforma exclusiva de gestão financeira e
            análise estatística pessoal. Não somos casa de apostas, não
            intermediamos depósitos ou saques e não garantimos retornos
            financeiros. Apostas esportivas envolvem risco de perda e são
            destinadas apenas a maiores de 18 anos. Jogue com responsabilidade.
          </p>
        </div>

        <div className="border-t border-zinc-900 pt-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-zinc-500">
          <p>
            © {new Date().getFullYear()} Salva Aí Bet. Todos os direitos
            reservados.
          </p>
          <p className="font-mono text-[11px]">
            Dark Fintech Edition • BRL &amp; Unidades
          </p>
        </div>
      </div>
    </footer>
  );
}
