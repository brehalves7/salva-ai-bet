import { z } from "zod";
import prisma from "@/lib/prisma";
import type { AccessState } from "@/lib/billing/access";

/**
 * Funil inicial do Free: estilo de jogo (Avulso x Banca Definida).
 *
 * Sem coluna nova no schema: cada escolha vira um `CrmLog` `ONBOARDING_STYLE`
 * (a mais recente vale) e a configuração prática vai para a banca padrão
 * (`initialBalance` e `unitValue`). Pular também grava, para não perguntar de novo.
 */

export const ONBOARDING_EVENT = "ONBOARDING_STYLE";

export type PlayStyle = "AVULSO" | "BANCA";

export interface PlayStyleView {
  style: PlayStyle | null;
  skipped: boolean;
  at: string;
}

export const playStyleSchema = z.discriminatedUnion("style", [
  z.object({
    style: z.literal("AVULSO"),
    /** Quanto costuma entrar por dia/ocasião (vira 1u). */
    typicalStake: z
      .number({ error: "Informe quanto costuma apostar por dia." })
      .gt(0, "O valor por dia deve ser maior que zero.")
      .max(1_000_000, "Valor acima do limite."),
  }),
  z.object({
    style: z.literal("BANCA"),
    bankrollAmount: z
      .number({ error: "Informe o valor da banca." })
      .gt(0, "A banca deve ser maior que zero.")
      .max(9_999_999_999, "Valor acima do limite."),
    unitValue: z
      .number({ error: "Informe o valor da unidade (stake)." })
      .gt(0, "A unidade deve ser maior que zero.")
      .max(99_999_999, "Valor acima do limite."),
  }),
  z.object({ style: z.literal("SKIP") }),
]);

export type PlayStyleInput = z.infer<typeof playStyleSchema>;

export async function getPlayStyle(userId: string): Promise<PlayStyleView | null> {
  const log = await prisma.crmLog.findFirst({
    where: { userId, event: ONBOARDING_EVENT },
    orderBy: { createdAt: "desc" },
    select: { metadata: true, createdAt: true },
  });
  if (!log) return null;
  const meta = (log.metadata ?? {}) as { style?: string };
  const style = meta.style === "AVULSO" || meta.style === "BANCA" ? meta.style : null;
  return { style, skipped: style === null, at: log.createdAt.toISOString() };
}

/** Pergunta só para quem está no Free (inclui teste) e ainda não respondeu nem pulou. */
export function shouldAskPlayStyle(state: AccessState | null | undefined, current: PlayStyleView | null) {
  return current === null && (state === "FREE" || state === "TRIAL");
}

export const PLAY_STYLE_LABELS: Record<PlayStyle, string> = {
  AVULSO: "Avulso",
  BANCA: "Banca Definida",
};
