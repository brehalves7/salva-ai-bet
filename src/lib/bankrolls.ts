import { z } from "zod";

/** Limite de bancas por usuário (evita abuso; folga para vários tipsters em teste). */
export const MAX_BANKROLLS = 20;

const money = (label: string, max: number) =>
  z
    .number({ error: `${label}: informe um número.` })
    .max(max, `${label} acima do limite permitido.`);

const fields = {
  name: z
    .string({ error: "Dê um nome para a banca." })
    .trim()
    .min(1, "Dê um nome para a banca.")
    .max(60, "O nome da banca pode ter até 60 caracteres."),
  type: z.enum(["PERSONAL", "TIPSTER"], { error: "Tipo de banca inválido." }),
  tipsterName: z
    .string()
    .trim()
    .max(60, "O nome do tipster pode ter até 60 caracteres.")
    .nullable()
    .transform((v) => v || null),
  subscriptionCost: money("Custo mensal do VIP", 99_999).min(0, "O custo mensal não pode ser negativo."),
  initialBalance: money("Saldo inicial", 9_999_999_999).min(0, "O saldo inicial deve ser igual ou maior que zero."),
  unitValue: money("Valor da unidade", 99_999_999).gt(0, "O valor da unidade (1u) deve ser maior que zero."),
  isDefault: z.boolean(),
};

/** POST /api/bankrolls */
export const createBankrollSchema = z.object({
  name: fields.name,
  type: fields.type.default("PERSONAL"),
  tipsterName: fields.tipsterName.default(null),
  subscriptionCost: fields.subscriptionCost.default(0),
  initialBalance: fields.initialBalance,
  unitValue: fields.unitValue,
  isDefault: fields.isDefault.default(false),
});

/** PATCH /api/bankrolls/[id] — tudo opcional. */
export const updateBankrollSchema = z.object({
  name: fields.name.optional(),
  type: fields.type.optional(),
  tipsterName: fields.tipsterName.optional(),
  subscriptionCost: fields.subscriptionCost.optional(),
  initialBalance: fields.initialBalance.optional(),
  unitValue: fields.unitValue.optional(),
  isDefault: fields.isDefault.optional(),
  /** Recalcula `units` das apostas da banca pelo novo valor da unidade. */
  recalculateUnits: z.boolean().optional(),
});

export function firstZodMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Dados inválidos.";
}
