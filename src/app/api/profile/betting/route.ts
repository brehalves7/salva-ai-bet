import { NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { jsonError, requireApiUser } from "@/lib/api-session";
import { normalizeEntityName } from "@/lib/normalize";
import { PROFILE_MARKETS } from "@/lib/analytics/profile-matcher";
import { getBettingProfile, toProfileView } from "@/lib/analytics/profile-data";

/** Lista de nomes: tira espaços, vazios e repetidos (comparando pelo nome normalizado). */
const nameList = (max: number) =>
  z
    .array(z.string().trim().max(60, "Nome muito longo (máx. 60 caracteres)."))
    .max(max, `No máximo ${max} itens.`)
    .default([])
    .transform((list) => {
      const seen = new Set<string>();
      return list.filter((name) => {
        const key = normalizeEntityName(name);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    });

const oddField = z
  .number({ error: "Odd inválida." })
  .min(1, "A odd mínima é 1,00.")
  .max(1000, "Odd muito alta.")
  .nullable()
  .default(null);

const profileSchema = z
  .object({
    preferredSports: z
      .array(z.enum(["FOOTBALL", "NBA"], { error: "Esporte inválido." }))
      .max(2)
      .default([])
      .transform((l) => [...new Set(l)]),
    favoriteMarkets: z
      .array(z.enum(PROFILE_MARKETS, { error: "Mercado inválido." }))
      .max(PROFILE_MARKETS.length)
      .default([])
      .transform((l) => [...new Set(l)]),
    preferredDirection: z.enum(["OVER", "UNDER", "BOTH"], { error: "Direção inválida." }).default("BOTH"),
    minOdd: oddField,
    maxOdd: oddField,
    favoriteLeagues: nameList(15),
    favoriteTeams: nameList(30),
    minSampleSize: z
      .number({ error: "Amostra mínima inválida." })
      .int("Use um número inteiro.")
      .min(1, "A amostra mínima é 1.")
      .max(100, "A amostra mínima vai até 100.")
      .default(3),
  })
  .refine((p) => p.minOdd === null || p.maxOdd === null || p.minOdd <= p.maxOdd, {
    message: "A odd mínima não pode ser maior que a máxima.",
    path: ["maxOdd"],
  });

/** GET /api/profile/betting: perfil do apostador (padrão quando ainda não salvo). */
export async function GET(req: Request) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;
  try {
    return NextResponse.json({ profile: await getBettingProfile(session.user.id) });
  } catch (error) {
    console.error("[api/profile/betting GET] Error:", error);
    return jsonError("Erro interno ao carregar o perfil.", 500);
  }
}

/** PUT /api/profile/betting: cria ou atualiza o perfil (1:1 com o usuário). */
export async function PUT(req: Request) {
  const session = await requireApiUser(req.headers);
  if (!session.ok) return session.response;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return jsonError("Envie o perfil em JSON.", 400);

  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return jsonError(issue?.message ?? "Perfil inválido.", 400, {
      field: issue?.path.join(".") || null,
    });
  }

  const data = parsed.data;
  try {
    const row = await prisma.userBettingProfile.upsert({
      where: { userId: session.user.id },
      create: { userId: session.user.id, ...data },
      update: data,
    });
    return NextResponse.json({ profile: toProfileView(row) });
  } catch (error) {
    console.error("[api/profile/betting PUT] Error:", error);
    return jsonError("Erro interno ao salvar o perfil.", 500);
  }
}
