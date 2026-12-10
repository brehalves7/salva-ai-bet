import { ArrowUpRight, BookOpen, Check, Crown, GraduationCap, FileText } from "lucide-react";
import { CATALOG_TYPE_LABELS } from "@/lib/catalog-labels";
import { cn, formatBRL } from "@/lib/utils";
import type { CatalogProductView } from "@/lib/view-types";

const TYPE_ICONS = { EBOOK: BookOpen, COURSE: GraduationCap, MATERIAL: FileText } as const;

/** Benefícios: cada linha da descrição vira um item (até 4); sem quebras, usa o texto corrido. */
function benefits(description: string): { lead: string | null; items: string[] } {
  const lines = description
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*✓✔]\s*/, "").trim())
    .filter(Boolean);
  if (lines.length <= 1) return { lead: lines[0] ?? null, items: [] };
  return { lead: null, items: lines.slice(0, 4) };
}

/** Card da vitrine (Server Component), usado em /conteudos e na home. */
export function ProductCard({
  product,
  hasPaidAccess = false,
}: {
  product: CatalogProductView;
  hasPaidAccess?: boolean;
}) {
  const Icon = TYPE_ICONS[product.type];
  const unlocked = product.includedInPaidPlan && hasPaidAccess;
  const { lead, items } = benefits(product.description);
  const cta = unlocked ? "Acessar material" : product.price > 0 ? "Comprar agora" : "Acessar grátis";

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/80 transition-colors hover:border-emerald-500/40">
      <div className="relative aspect-[4/3] overflow-hidden border-b border-zinc-800 bg-gradient-to-br from-zinc-900 to-zinc-950">
        {product.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- capa por URL externa (CSP img-src https:)
          <img
            src={product.coverUrl}
            alt={`Capa de ${product.title}`}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Icon className="h-12 w-12 text-emerald-500/40" />
          </div>
        )}
        <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-950/85 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 backdrop-blur">
          <Icon className="h-3 w-3 text-emerald-400" />
          {CATALOG_TYPE_LABELS[product.type]}
        </span>
        {product.includedInPaidPlan && (
          <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-zinc-950">
            <Crown className="h-3 w-3" />
            Incluso no Pro
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-lg font-semibold leading-snug text-zinc-50">{product.title}</h3>
        {product.subtitle && <p className="mt-1 text-sm text-zinc-400">{product.subtitle}</p>}
        {lead && <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-zinc-400">{lead}</p>}
        {items.length > 0 && (
          <ul className="mt-4 space-y-2">
            {items.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm text-zinc-300">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-auto flex items-end justify-between gap-3 pt-6">
          <div>
            {unlocked ? (
              <p className="text-sm font-semibold text-emerald-400">Liberado no seu plano</p>
            ) : (
              <>
                <p className="text-2xl font-bold text-zinc-50 tabular-nums">
                  {product.price > 0 ? formatBRL(product.price) : "Grátis"}
                </p>
                {product.includedInPaidPlan && (
                  <p className="text-[11px] text-zinc-500">ou grátis para assinantes Pro</p>
                )}
              </>
            )}
          </div>
          {product.checkoutUrl ? (
            <a
              href={product.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors",
                "bg-emerald-500 text-zinc-950 hover:bg-emerald-400"
              )}
            >
              {cta}
              <ArrowUpRight className="h-4 w-4" />
            </a>
          ) : (
            <span className="shrink-0 rounded-xl border border-zinc-700 px-4 py-2.5 text-sm font-medium text-zinc-400">
              Em breve
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
