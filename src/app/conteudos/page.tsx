import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Crown } from "lucide-react";
import { Navbar } from "@/components/landing/Navbar";
import { Footer } from "@/components/landing/Footer";
import { ProductCard } from "@/components/catalog/ProductCard";
import { listPublishedProducts } from "@/lib/catalog";
import {
  CATALOG_TYPES,
  CATALOG_TYPE_FILTERS,
  CATALOG_TYPE_SLUGS,
  type CatalogType,
} from "@/lib/catalog-labels";
import { getUserAccess } from "@/lib/billing/server";
import { getCurrentSession } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Livros & Cursos | Salva Aí Bet",
  description: "E-books, cursos e materiais para gestão de banca e apostas com disciplina.",
};

function typeFromSlug(value: string | string[] | undefined): CatalogType | undefined {
  if (typeof value !== "string") return undefined;
  return CATALOG_TYPES.find((t) => CATALOG_TYPE_SLUGS[t] === value);
}

/** Vitrine pública de Livros & Cursos (gerenciada na aba "Livros & Cursos" do /admin). */
export default async function ConteudosPage({ searchParams }: PageProps<"/conteudos">) {
  const params = await searchParams;
  const type = typeFromSlug(params.tipo);

  const [products, session] = await Promise.all([
    listPublishedProducts(type),
    getCurrentSession().catch(() => null),
  ]);
  const access = session ? await getUserAccess(session.user.id) : null;
  const hasPaidAccess = access?.hasPaidAccess ?? false;

  const filters: { label: string; href: string; active: boolean }[] = [
    { label: "Todos", href: "/conteudos", active: !type },
    ...CATALOG_TYPES.map((t) => ({
      label: CATALOG_TYPE_FILTERS[t],
      href: `/conteudos?tipo=${CATALOG_TYPE_SLUGS[t]}`,
      active: type === t,
    })),
  ];

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-50">
      <Navbar />
      <main className="flex-1">
        <section className="border-b border-zinc-800/80">
          <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-emerald-400">
              <BookOpen className="h-3.5 w-3.5" />
              Livros &amp; Cursos
            </p>
            <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl">
              Estude gestão de banca, leitura de mercado e disciplina com quem vive o jogo.
            </h1>
            <p className="mt-3 max-w-2xl text-zinc-400">
              E-books, cursos e materiais práticos. Os itens marcados como{" "}
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                <Crown className="h-3.5 w-3.5" /> Incluso no Pro
              </span>{" "}
              saem sem custo extra para assinantes.
            </p>

            <nav className="mt-8 flex flex-wrap gap-2" aria-label="Filtrar por tipo">
              {filters.map((f) => (
                <Link
                  key={f.href}
                  href={f.href}
                  className={cn(
                    "rounded-xl border px-4 py-2 text-sm font-medium transition-colors",
                    f.active
                      ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                      : "border-zinc-800 bg-zinc-900/60 text-zinc-300 hover:border-zinc-700 hover:text-zinc-50"
                  )}
                >
                  {f.label}
                </Link>
              ))}
            </nav>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          {products.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-16 text-center">
              <BookOpen className="mx-auto h-10 w-10 text-zinc-600" />
              <p className="mt-4 font-semibold text-zinc-200">Novos conteúdos chegando em breve.</p>
              <p className="mt-1 text-sm text-zinc-500">
                {type ? "Nada publicado nesta categoria ainda. " : ""}Enquanto isso, teste o painel grátis por 7 dias.
              </p>
              <Link
                href="/register"
                className="mt-6 inline-flex rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-emerald-400"
              >
                Testar 7 dias
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => (
                <ProductCard key={product.id} product={product} hasPaidAccess={hasPaidAccess} />
              ))}
            </div>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
}
