import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireApiAdmin } from "@/lib/api-session";
import { firstZodMessage } from "@/lib/bankrolls";
import { createProduct, createProductSchema, listAllProducts } from "@/lib/catalog";

/** GET /api/admin/catalog — todos os produtos (publicados e ocultos), na ordem da vitrine. */
export async function GET(req: NextRequest) {
  const session = await requireApiAdmin(req.headers);
  if (!session.ok) return session.response;
  try {
    return NextResponse.json({ products: await listAllProducts() });
  } catch (error) {
    console.error("[api/admin/catalog GET] Error:", error);
    return jsonError("Erro interno ao listar o catálogo.", 500);
  }
}

/**
 * POST /api/admin/catalog — cria produto.
 * Body: { title, type, description, price, slug?, subtitle?, coverUrl? (https), checkoutUrl? (https),
 * includedInPaidPlan?, isPublished?, sortOrder? }. Sem slug, gera a partir do título.
 */
export async function POST(req: NextRequest) {
  const session = await requireApiAdmin(req.headers);
  if (!session.ok) return session.response;

  const parsed = createProductSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError(firstZodMessage(parsed.error), 400);

  try {
    const product = await createProduct(parsed.data);
    return NextResponse.json({ ok: true, product }, { status: 201 });
  } catch (error) {
    console.error("[api/admin/catalog POST] Error:", error);
    return jsonError("Erro interno ao criar o produto.", 500);
  }
}
