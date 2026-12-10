import { z } from "zod";
import { Prisma, type CatalogProduct } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { CatalogProductView } from "@/lib/view-types";
import { CATALOG_TYPES, type CatalogType } from "@/lib/catalog-labels";

/**
 * Vitrine de Livros & Cursos: leitura pública (/conteudos e home) e CRUD do Super Admin.
 * Capas e checkout sempre por URL https externa (o CSP libera `img-src https:`).
 */

export function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

const httpsUrl = (label: string) =>
  z
    .string()
    .trim()
    .max(500, { error: `${label} com no máximo 500 caracteres.` })
    .refine(
      (value) => {
        try {
          return new URL(value).protocol === "https:";
        } catch {
          return false;
        }
      },
      { error: `${label} precisa ser um link https válido.` }
    );

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, { error: `${label} com no máximo ${max} caracteres.` })
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

const productFields = {
  title: z
    .string({ error: "Informe o título." })
    .trim()
    .min(3, { error: "Título com ao menos 3 caracteres." })
    .max(120, { error: "Título com no máximo 120 caracteres." }),
  slug: z
    .string()
    .trim()
    .max(80, { error: "Slug com no máximo 80 caracteres." })
    .regex(/^[a-z0-9-]*$/, { error: "Slug só com letras minúsculas, números e hífen." })
    .optional(),
  type: z.enum(CATALOG_TYPES, { error: "Tipo inválido (EBOOK, COURSE ou MATERIAL)." }),
  subtitle: optionalText(160, "Subtítulo"),
  description: z
    .string({ error: "Informe a descrição." })
    .trim()
    .min(10, { error: "Descrição com ao menos 10 caracteres." })
    .max(4000, { error: "Descrição com no máximo 4000 caracteres." }),
  coverUrl: httpsUrl("Capa").nullable().optional().or(z.literal("").transform(() => null)),
  price: z
    .number({ error: "Preço inválido." })
    .min(0, { error: "Preço não pode ser negativo." })
    .max(100_000, { error: "Preço acima do limite." }),
  checkoutUrl: httpsUrl("Link de compra").nullable().optional().or(z.literal("").transform(() => null)),
  includedInPaidPlan: z.boolean().optional(),
  isPublished: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(100_000).optional(),
};

export const createProductSchema = z.object(productFields).strict();

export const updateProductSchema = z
  .object(productFields)
  .partial()
  /** Reordenação rápida: troca de posição com o vizinho. */
  .extend({ move: z.enum(["up", "down"]).optional() })
  .strict()
  .refine((v) => Object.values(v).some((value) => value !== undefined), {
    message: "Informe ao menos um campo para alterar.",
  });

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export class CatalogError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export function toCatalogView(product: CatalogProduct): CatalogProductView {
  return {
    id: product.id,
    title: product.title,
    slug: product.slug,
    type: product.type,
    subtitle: product.subtitle,
    description: product.description,
    coverUrl: product.coverUrl,
    price: product.price,
    checkoutUrl: product.checkoutUrl,
    includedInPaidPlan: product.includedInPaidPlan,
    isPublished: product.isPublished,
    sortOrder: product.sortOrder,
    createdAt: product.createdAt.toISOString(),
  };
}

const ORDER = [{ sortOrder: "asc" }, { createdAt: "asc" }] satisfies Prisma.CatalogProductOrderByWithRelationInput[];

/** Produtos publicados da vitrine (lista vazia se o banco falhar, para não derrubar a home). */
export async function listPublishedProducts(type?: CatalogType, take?: number): Promise<CatalogProductView[]> {
  try {
    const rows = await prisma.catalogProduct.findMany({
      where: { isPublished: true, ...(type ? { type } : {}) },
      orderBy: ORDER,
      take,
    });
    return rows.map(toCatalogView);
  } catch (error) {
    // A vitrine pública não derruba a home se o banco estiver fora.
    console.error("[catalog] listPublishedProducts:", error instanceof Error ? error.message : error);
    return [];
  }
}

export async function listAllProducts(): Promise<CatalogProductView[]> {
  const rows = await prisma.catalogProduct.findMany({ orderBy: ORDER });
  return rows.map(toCatalogView);
}

async function uniqueSlug(base: string, ignoreId?: string): Promise<string> {
  const root = base || "produto";
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? root : `${root.slice(0, 76)}-${i + 1}`;
    const taken = await prisma.catalogProduct.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!taken || taken.id === ignoreId) return candidate;
  }
  return `${root.slice(0, 70)}-${Date.now().toString(36)}`;
}

export async function createProduct(input: CreateProductInput): Promise<CatalogProductView> {
  const last = await prisma.catalogProduct.aggregate({ _max: { sortOrder: true } });
  const product = await prisma.catalogProduct.create({
    data: {
      title: input.title,
      slug: await uniqueSlug(slugify(input.slug || input.title)),
      type: input.type,
      subtitle: input.subtitle ?? null,
      description: input.description,
      coverUrl: input.coverUrl ?? null,
      price: input.price,
      checkoutUrl: input.checkoutUrl ?? null,
      includedInPaidPlan: input.includedInPaidPlan ?? false,
      isPublished: input.isPublished ?? false,
      sortOrder: input.sortOrder ?? (last._max.sortOrder ?? -1) + 1,
    },
  });
  return toCatalogView(product);
}

async function moveProduct(id: string, direction: "up" | "down") {
  const all = await prisma.catalogProduct.findMany({ orderBy: ORDER, select: { id: true } });
  const index = all.findIndex((p) => p.id === id);
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (index < 0 || swapWith < 0 || swapWith >= all.length) return;
  [all[index], all[swapWith]] = [all[swapWith], all[index]];
  // Renumera tudo em sequência: corrige empates de sortOrder de uma vez.
  await prisma.$transaction(
    all.map((p, position) =>
      prisma.catalogProduct.update({ where: { id: p.id }, data: { sortOrder: position } })
    )
  );
}

export async function updateProduct(id: string, input: UpdateProductInput): Promise<CatalogProductView> {
  const current = await prisma.catalogProduct.findUnique({ where: { id } });
  if (!current) throw new CatalogError("Produto não encontrado.", 404);

  const { move, slug, ...fields } = input;
  if (move) await moveProduct(id, move);

  const data: Prisma.CatalogProductUpdateInput = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) (data as Record<string, unknown>)[key] = value;
  }
  if (slug !== undefined) {
    data.slug = await uniqueSlug(slugify(slug || fields.title || current.title), id);
  }

  const product = Object.keys(data).length
    ? await prisma.catalogProduct.update({ where: { id }, data })
    : await prisma.catalogProduct.findUniqueOrThrow({ where: { id } });
  return toCatalogView(product);
}

export async function deleteProduct(id: string): Promise<void> {
  try {
    await prisma.catalogProduct.delete({ where: { id } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new CatalogError("Produto não encontrado.", 404);
    }
    throw error;
  }
}
