import { Prisma } from "@prisma/client";

/**
 * Registra uma falha sem os dados envolvidos: a mensagem de erro do Prisma
 * repete os argumentos da consulta (nomes, valores, ids, texto do chat), então
 * dela só ficam o tipo e o código. A pilha, sem a mensagem, mostra onde foi.
 */
export function logServerError(tag: string, error: unknown) {
  if (!(error instanceof Error)) {
    console.error(tag, "erro desconhecido");
    return;
  }
  const isPrisma = error.name.startsWith("Prisma");
  const code = error instanceof Prisma.PrismaClientKnownRequestError ? ` ${error.code}` : "";
  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => /^\s+at /.test(line))
    .slice(0, 6)
    .join("\n");
  console.error(`${tag} ${error.name}${code}${isPrisma ? "" : `: ${error.message}`}\n${frames}`);
}
