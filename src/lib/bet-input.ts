import { z } from "zod";
import { BetValidationError } from "@/lib/bets";

/**
 * Validação Zod do corpo das rotas de bilhete (POST/PATCH /api/bets, settle,
 * selections). Cobre tipos, tamanhos e formato; as regras de negócio (odd >= 1,
 * stake > 0, seleções) seguem em src/lib/bets.ts.
 */

/** Número ou texto numérico curto ("1.85"). A conversão fica nas rotas. */
const numberish = z.union([z.number(), z.string().trim().max(30)]);

const receiptUrl = z
  .string()
  .trim()
  .max(500, "receiptUrl pode ter até 500 caracteres.")
  .refine((v) => v === "" || /^https?:\/\//i.test(v), {
    message: "receiptUrl deve começar com http:// ou https://.",
  });

export const betBodySchema = z.object({
  stake: numberish.optional(),
  totalOdd: numberish.nullish(),
  bankrollId: z.string().trim().max(64).nullish(),
  bookmaker: z.string().trim().max(60, "Casa de aposta pode ter até 60 caracteres.").nullish(),
  receiptUrl: receiptUrl.nullish(),
  isBetBuilder: z.boolean().optional(),
  /** Bilhete revisado a partir de um print (grava mediaType IMAGE). */
  fromImage: z.boolean().optional(),
  selections: z.array(z.unknown()).max(30, "Máximo de 30 seleções por bilhete.").optional(),
});

export const settleBodySchema = z.object({
  selections: z
    .array(z.object({ id: z.string().max(64), status: z.string().max(20) }))
    .max(30)
    .optional(),
  status: z.string().max(20).optional(),
  cashoutReturn: numberish.nullish(),
});

export const selectionStatusBodySchema = z.object({ status: z.string().max(20) });

/** Lê o JSON e valida; erro vira BetValidationError (400) com mensagem amigável. */
export async function parseJsonBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  const raw = await req.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new BetValidationError("Body JSON inválido.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join(".");
    throw new BetValidationError(`${path ? `${path}: ` : ""}${issue?.message ?? "Dados inválidos."}`);
  }
  return parsed.data;
}
