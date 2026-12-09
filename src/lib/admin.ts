import prisma from "@/lib/prisma";

/**
 * Promoção de admin via `.env` (Etapa 3C).
 * `ADMIN_EMAIL` aceita um ou mais e-mails separados por vírgula.
 * A conta é promovida no cadastro (hook do Better Auth) e, se já existia,
 * no primeiro acesso a uma área protegida (layouts e APIs admin).
 */
export function envAdminEmails(): Set<string> {
  return new Set(
    (process.env.ADMIN_EMAIL ?? "")
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  );
}

export function isEnvAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return envAdminEmails().has(email.trim().toLowerCase());
}

/**
 * Devolve o papel efetivo do usuário, gravando ADMIN no banco quando o
 * e-mail está em `ADMIN_EMAIL` e a conta ainda é USER.
 */
export async function resolveRole(user: {
  id: string;
  email: string;
  role?: string | null;
}): Promise<"USER" | "ADMIN"> {
  if (user.role === "ADMIN") return "ADMIN";
  if (!isEnvAdminEmail(user.email)) return "USER";

  await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
  await prisma.crmLog.create({
    data: { userId: user.id, event: "ADMIN_PROMOTED_ENV", metadata: { source: "ADMIN_EMAIL" } },
  });
  return "ADMIN";
}
