<!-- handoff: pendente -->
# Status — Salva Aí Bet  (atualizado em 12/12/2026 ~04:30 BRT)

## Objetivo atual
Leitura de aposta por imagem/print com Gemini (Google AI Studio, `GEMINI_API_KEY`) como provedor inicial gratuito, mantendo Claude (`ANTHROPIC_API_KEY`) como opção, fallback manual, DEMO, cache e regras de plano.

## O que já foi feito (com arquivos e commits)
- Commit 8ef52ea (master, já no GitHub): leitura por imagem com Claude (`src/lib/bet-image.ts`, `src/lib/bet-image-types.ts`, `src/app/api/bets/extract-image/route.ts`, `src/components/bets/ImageBetImport.tsx`, revisão no `NewBetDialog`), botão "Salvar por print" no painel, `fromImage` → `mediaType IMAGE` no POST /api/bets; funil Free Avulso x Banca Definida (`src/lib/onboarding.ts`, `src/app/api/onboarding/style/route.ts`, `src/components/dashboard/PlayStyleDialog.tsx`, escolha em `CrmLog ONBOARDING_STYLE`).
- Em andamento (ainda NÃO commitado): provedor Gemini via REST `generateContent` em `src/lib/bet-image.ts` (padrão `gemini-3.5-flash-lite`, JSON mode + `responseSchema` + validação Zod); ordem Gemini → Claude (`BET_IMAGE_PROVIDER=anthropic` inverte); falha na leitura abre o formulário manual com aviso (`onFailed` em ImageBetImport/NewBetDialog); `.env.example` e 5 linhas no `docs/PROGRESS.md` atualizados.

## Em andamento / pendente (próximos passos em ordem)
1. (feito) generate, tsc, eslint e build sem erros.
2. Commit na master (sem `AGENTS.md`, que é alteração do `next dev`, e sem este `status.md`) e push; informar o hash ao Breno.
3. Quando o Breno puser `GEMINI_API_KEY` no `.env`, testar a leitura com um print real (nunca testada com chave real).

## Decisões e preferências do usuário que valem daqui pra frente
- Responder em pt-BR, direto. Sem mudar schema Prisma nem rodar `db push` (há um db push destrutivo pendente de outra entrega que NÃO deve ser rodado).
- Só 5 linhas novas no `docs/PROGRESS.md` por entrega; não reescrever docs longos.
- Breno é sensível a custo: priorizar planos gratuitos (APIs esportivas e agora Gemini).
- Validar sempre com prisma generate, tsc, eslint e build; commit e push na master (não há main).

## Como rodar / testar
- `npm run dev`; painel em /dashboard → "Salvar por print". Sem chave de IA o modal avisa e abre o manual.
- Variáveis: `GEMINI_API_KEY`, `GEMINI_MODEL` (opcional), `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `BET_IMAGE_PROVIDER`, `BET_IMAGE_DAILY_LIMIT`.

## Avisos (bugs conhecidos, coisas a não fazer)
- `npm install` nesta máquina é muito lento (~17 min); evitar dependências novas (Gemini foi feito via fetch REST por isso).
- O `.env` não tem nenhuma chave de IA hoje.
