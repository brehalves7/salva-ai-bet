import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// O Prisma 7 não carrega o .env sozinho: lê aqui para o CLI (db push, migrate).
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  datasource: {
    // Supabase: o CLI usa a conexão direta/sessão (DIRECT_URL, porta 5432);
    // o app em runtime usa DATABASE_URL (pooler, porta 6543) via src/lib/prisma.ts.
    url:
      process.env.DIRECT_URL ??
      process.env.DATABASE_URL ??
      "postgresql://postgres:postgres@localhost:5432/salvaaibet?schema=public",
  },
});
