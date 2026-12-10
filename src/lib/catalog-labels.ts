/** Tipos e rótulos da vitrine (sem Prisma em runtime: usado também em componentes cliente). */
export const CATALOG_TYPES = ["EBOOK", "COURSE", "MATERIAL"] as const;
export type CatalogType = (typeof CATALOG_TYPES)[number];

export const CATALOG_TYPE_LABELS: Record<CatalogType, string> = {
  EBOOK: "Livro / E-book",
  COURSE: "Curso",
  MATERIAL: "Material",
};

/** Rótulo no plural, usado nos filtros da vitrine. */
export const CATALOG_TYPE_FILTERS: Record<CatalogType, string> = {
  EBOOK: "Livros & E-books",
  COURSE: "Cursos",
  MATERIAL: "Materiais",
};

/** Slug do filtro na URL (/conteudos?tipo=livros). */
export const CATALOG_TYPE_SLUGS: Record<CatalogType, string> = {
  EBOOK: "livros",
  COURSE: "cursos",
  MATERIAL: "materiais",
};
