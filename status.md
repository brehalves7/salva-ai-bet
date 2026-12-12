<!-- handoff: pendente -->
# Status — Salva Aí Bet  (atualizado em 12/12/2026 17:05 BRT)

## Objetivo atual
Nenhuma tarefa de código aberta. A refatoração do modo Avulso (vários aportes no dia, peso em %, gravação no banco) foi entregue; falta só o retorno do Breno.

## O que já foi feito (com arquivos e commits)
- a53d0fa (master): Avulso por porcentagem. Cálculo em `src/lib/avulso.ts`, gravação em `src/lib/avulso-server.ts` (`CrmLog` `AVULSO_DEPOSIT` e `AVULSO_BET`), rotas `src/app/api/avulso/deposits`, painel em `src/components/dashboard/AvulsoPanel.tsx`.
- fd70e05: leitura de print com Gemini como provedor padrão (`src/lib/bet-image.ts`).
- 8ef52ea: aposta por imagem e funil Free Avulso x Banca Definida.

## Em andamento / pendente (próximos passos em ordem)
1. Esperar o retorno do Breno sobre o Avulso; não iniciar nada sem pedido dele.
2. Leitura de print nunca foi testada com chave real. `GEMINI_API_KEY` agora está preenchida no `.env`: testar com um print real quando ele pedir ou mandar um.

## Decisões e preferências do usuário que valem daqui pra frente
- Responder em pt-BR, direto. Sem mudar o schema Prisma nem rodar `db push` (há um db push destrutivo pendente de outra entrega que NÃO deve ser rodado).
- No máximo 5 linhas novas no `docs/PROGRESS.md` por entrega; não reescrever docs longos.
- Breno é sensível a custo: priorizar planos gratuitos.
- Validar com prisma generate, tsc, eslint e build; commit e push na master.

## Como rodar / testar
- `npm run dev`; painel em /dashboard.
- O `.env` aponta para o Supabase real. O teste do Avulso rodou num banco local descartável (PGlite via `@electric-sql/pglite-socket`, já em node_modules), com `DATABASE_URL`/`DIRECT_URL` sobrescritas: 21 checagens passaram pela API e pelo HTML do painel. A interface não foi vista num navegador, e o bot do n8n não foi exercitado.

## Avisos (bugs conhecidos, coisas a não fazer)
- % do saldo = stake ÷ saldo na hora (gravado); % do dia = stake ÷ (saldo de ontem + aportes do dia). Sem base aparece "—".
- Saque/retirada não existe no Avulso: o saldo que sobra passa para o dia seguinte.
- Apostas anteriores ao Avulso, ou feitas na Banca Definida, ficam como "Fora dos aportes".
- `AGENTS.md` aparece modificado pelo `next dev`; deixar fora dos commits.
- `npm install` é muito lento nesta máquina (~17 min); evitar dependências novas.
