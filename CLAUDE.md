# CLAUDE.md — Guia de Continuidade do Projeto Salva Aí Bet

> **LEITURA OBRIGATÓRIA ANTES DE QUALQUER ALTERAÇÃO DE CÓDIGO:**
> 1. Leia [`docs/PRD.md`](docs/PRD.md) na íntegra para entender regras de negócio, arquitetura, fluxos de ingestão e UX.
> 2. Leia [`docs/PROGRESS.md`](docs/PROGRESS.md) para saber o que já foi entregue e qual é o próximo PR exato em andamento.
> 3. Leia [`AGENTS.md`](AGENTS.md) e consulte `node_modules/next/dist/docs/` antes de escrever código Next.js (este projeto usa **Next.js 16**, que usa `src/proxy.ts` no lugar de `middleware.ts` e tem APIs atualizadas).

---

## Regras Invioláveis de Arquitetura e Código

1. **Schema Prisma Granular (`prisma/schema.prisma`):**
   - Respeite rigorosamente os enums (`Role`, `PlanStatus`, `BetType`, `BetStatus`, `BetSource`, `MediaType`, `MarketCategory`) e os models (`User`, `Session`, `Account`, `Verification`, `Subscription`, `Bankroll`, `Bet`, `BetSelection`, `CrmLog`).
   - **Nunca** colapse seleções múltiplas em uma string única: toda aposta tem 1 `Bet` pai e `1..N` registros filhos em `BetSelection`, cada qual com seu próprio `status`, `marketCategory`, `normalizedTeamName` e `normalizedPlayerName`. É isso que viabiliza o **Raio-X & Probabilidades**.
   - **Prisma 7:** O projeto usa Prisma 7 com `prisma.config.ts` e driver adapter `@prisma/adapter-pg` em `src/lib/prisma.ts`.

2. **Normalização de Entidades (`src/lib/normalize.ts`):**
   - Toda gravação ou filtro de times/jogadores deve passar por `normalizeEntityName()` (minúsculas, sem acentos, sem espaços duplicados e sem sufixos como `FC`, `CF`, `EC`, `SC`, `AC`).

3. **Autenticação & Provisionamento (`src/lib/auth.ts`):**
   - Gerenciada por **Better Auth** com `prismaAdapter` + `emailAndPassword` + `databaseHooks.user.create.after`, que gera automaticamente `linkCode` único (`SAB-XXXX`), define `trialEndsAt` (+7 dias) e cria a `"Banca Principal"` padrão.

4. **Direção Visual (Dark Fintech Esportiva):**
   - Fundo base `bg-zinc-950`, superfícies `bg-zinc-900/80`, bordas `border-zinc-800`.
   - Acentos: Esmeralda `#10B981` (primário/green), Vermelho `#EF4444` (red/perda), Âmbar `#F59E0B` (pendente/alerta).
   - Valores monetários, odds, porcentagens e unidades **sempre** com `tabular-nums`.

5. **Estrutura de Diretórios (`src/`):**
   - Todo o código da aplicação reside em `src/` (`src/app/`, `src/components/`, `src/lib/`, `src/proxy.ts`), mapeado pelo alias `@/*` -> `./src/*`.

6. **Checklist Obrigatório ao Final de Cada Entrega:**
   - Atualize `docs/PROGRESS.md` marcando os itens concluídos e detalhando o próximo passo.
   - Valide com `npx prisma generate` e `npm run build` sem nenhum erro ou falha de TypeScript.
