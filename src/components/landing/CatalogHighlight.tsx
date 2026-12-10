import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { ProductCard } from "@/components/catalog/ProductCard";
import { listPublishedProducts } from "@/lib/catalog";

/** Destaque de Livros & Cursos na landing: os 3 primeiros da ordem definida no /admin. */
export async function CatalogHighlight() {
  const products = await listPublishedProducts(undefined, 3);

  return (
    <section id="conteudos" className="border-b border-zinc-800/80 bg-zinc-950 py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-emerald-400">
              <BookOpen className="h-3.5 w-3.5" />
              Livros &amp; Cursos
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-zinc-50 sm:text-4xl">
              Conhecimento que protege a banca.
            </h2>
            <p className="mt-3 text-zinc-400">
              E-books, cursos e materiais de gestão e leitura de mercado. Parte deles vem incluso no
              plano Pro.
            </p>
          </div>
          <Link
            href="/conteudos"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900/80 px-4 py-2.5 text-sm font-semibold text-zinc-100 hover:border-emerald-500/40"
          >
            Ver vitrine completa
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {products.length > 0 ? (
          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <div className="mt-10 rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 px-6 py-12 text-center text-sm text-zinc-400">
            Os primeiros livros e cursos estão sendo preparados.{" "}
            <Link href="/conteudos" className="font-semibold text-emerald-400 hover:text-emerald-300">
              Acompanhe a vitrine
            </Link>
            .
          </div>
        )}
      </div>
    </section>
  );
}
