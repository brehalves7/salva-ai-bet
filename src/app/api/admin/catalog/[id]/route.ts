import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiAdmin } from "@/lib/api-session";
import { firstZodMessage } from "@/lib/bankrolls";
import { CatalogError, deleteProduct, updateProduct, updateProductSchema } from "@/lib/catalog";

const ID_RE = /^[a-z0-9]{10,40}$/i;

/**
 * PATCH /api/admin/catalog/[id] — edita campos do produto, publica/oculta (`isPublished`)
 * e reordena (`move: "up" | "down"`).
 */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/admin/catalog/[id]">) {
  const session = await requireApiAdmin(req.headers);
  if (!session.ok) return session.response;
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return jsonError("Id inválido.", 400);

  const parsed = updateProductSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(firstZodMessage(parsed.error), 400);

  try {
    return NextResponse.json({ ok: true, product: await updateProduct(id, parsed.data) });
  } catch (error) {
    if (error instanceof CatalogError) return jsonError(error.message, error.status);
    console.error("[api/admin/catalog/[id] PATCH] Error:", error);
    return jsonError("Erro interno ao atualizar o produto.", 500);
  }
}

/** DELETE /api/admin/catalog/[id] — remove o produto da vitrine (definitivo). */
export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/admin/catalog/[id]">) {
  const session = await requireApiAdmin(req.headers);
  if (!session.ok) return session.response;
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return jsonError("Id inválido.", 400);

  try {
    await deleteProduct(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof CatalogError) return jsonError(error.message, error.status);
    console.error("[api/admin/catalog/[id] DELETE] Error:", error);
    return jsonError("Erro interno ao excluir o produto.", 500);
  }
}
