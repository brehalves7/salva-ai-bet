<!-- handoff: pendente -->
# Status — Salva Aí Bet  (atualizado em 14/12/2026 19:51)

## Objetivo atual
Nenhuma tarefa de código aberta. Raio-X (14/12, quatro rodadas) concluído: bilhetes acertados/perdidos/parciais com odds, taxa por jogo único, Times → jogadores → bilhetes e quem do histórico joga hoje. Tudo de 14/12 entrou na `master` no commit "feat(raio-x): bilhetes, jogo único, times e jogos de hoje", autorizado pelo Breno.

## O que já foi feito (com arquivos e commits)
- 14/12, Raio-X (4ª rodada): `multiples.ts`/`MultiplesFunnel.tsx` viraram `tickets.ts`/`TicketsFunnel.tsx` (agora com simples). Novos: `src/lib/analytics/teams.ts` (apelidos NBA e clubes, chave do jogo), `today.ts`, `roster-data.ts` (elenco em cache, só leitura), `TeamFunnel.tsx`, `TodayPanel.tsx`, `PickList.tsx`, `TicketBadge.tsx`. Em `xray.ts`: `uniquePicks`, `indexTeams`, `groupByTeam`; `hits`/`misses` são por jogo único e `ticketHits`/`ticketMisses` por bilhete.
- 14/12, Raio-X (3ª rodada): fallback para múltipla sem pernas discriminadas (`detailed` em `multiples.ts`, "Sem placar" e aviso em `MultiplesFunnel.tsx`, filtro em `XRayView.tsx`). Bilhete sem nenhuma perna só aparece quando o único filtro ativo é o período e o resultado é "Todos". prisma generate, tsc, eslint e build ok; conferido na tela e isolamento refeito em banco isolado.
- 14/12, Raio-X (2ª rodada): `src/lib/analytics/multiples.ts`, `MultiplesFunnel.tsx`, cartões por mercado em `PlayerRanking.tsx`, mercado clicável em `PlayerAveragesPanel.tsx`, histórico recolhido em `SelectionHistoryTable.tsx`, leitura de "bolas de 3" em `xray.ts`. prisma generate, tsc, eslint e build ok; telas e isolamento testados em banco isolado.
- 14/12, Raio-X: estilo, médias e destaques em `xray.ts` (`playerStyle`, `playerAverages`, `highlightPlayers`), `PlayerAveragesPanel.tsx`, `PlayerRanking.tsx`; `src/lib/log.ts` nas rotas de aposta e no bot. Duas contas testadas em banco isolado: nenhuma vê a outra.
- 13/12, Raio-X: `src/lib/analytics/xray.ts` (leitura de mercado/linha, busca `15`/`15+ pontos`/`10-20`, agregação e ordenação), `LineComparison.tsx`, `PlayerRanking.tsx`, `GroupStats.tsx` e filtros novos em `XRayFilterBar.tsx`/`XRayView.tsx`. Testado no navegador com banco isolado.
- a53d0fa: Avulso por porcentagem. fd70e05: leitura de print com Gemini como padrão. 8ef52ea: aposta por imagem e funil Free.
- 40cfd78 (master, já no GitHub): os itens abaixo. Gemini validado com a chave real: formato novo da chave aceito no header `x-goog-api-key`, `gemini-3.5-flash-lite` leu bilhetes sintéticos de futebol e NBA pela rota (1,6 a 3,7 s) e recusou imagem que não é bilhete.
- `src/lib/bet-image.ts`: tempo dividido entre provedores (55 s no total) e falha/JSON inválido/erro 400 que não é da imagem passa para o outro provedor.
- Troca automática testada com Claude simulado (não há `ANTHROPIC_API_KEY`); sem provedor, o modal abre o formulário manual.
- Avulso: cartão de saldo fecha com os aportes (`avulsoInPlay` em `src/lib/avulso.ts`), "Fora dos aportes" igual em todas as telas, bot `saldo` com "livre", cabeçalho e lista de bilhetes sem quebra até 1280px (`DashboardOverview.tsx`, `NewBetDialog.tsx`, `AvulsoPanel.tsx`, `src/lib/n8n/commands.ts`).

## Em andamento / pendente (próximos passos em ordem)
1. Testar com um print real de casa de aposta quando o Breno mandar um.

## Decisões e preferências do usuário que valem daqui pra frente
- Responder em pt-BR, direto. Sem mudar o schema Prisma nem rodar `db push` (há um db push destrutivo pendente que NÃO deve ser rodado).
- No máximo 5 linhas novas no `docs/PROGRESS.md` por entrega; não reescrever docs longos. Manter DEMO, cache, gating FREE/PAID/D+1, Avulso e Banca Definida.
- Breno é sensível a custo: priorizar planos gratuitos. Nunca imprimir o valor das chaves.
- Validar com prisma generate, tsc, eslint e build; commit e push na master.

## Como rodar / testar
- `npm run dev`; painel em /dashboard. O `.env` aponta para o Supabase real.
- Teste isolado: PGlite via `@electric-sql/pglite-socket` com o SQL de `prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script`, e `npx next start -p 3100` com `DATABASE_URL`/`DIRECT_URL`/`BETTER_AUTH_URL` sobrescritas. Não derrubar o `npm run dev` do Breno na porta 3000.
- Nesta máquina o build leva ~13 min e o eslint ~5 min.

## Avisos (bugs conhecidos, coisas a não fazer)
- Raio-X: se o usuário escolhe a categoria Jogadores e não escreve o mercado, o texto salvo é "Jogadores 14.5 - Nome" e a aposta cai em "Jogador (outros)", não em Pontos/Rebotes. Melhoria possível: seletor de estatística no `NewBetDialog`.
- Teste local: encerrar o `next start` pelo PID; parar só o shell deixa o node antigo preso na porta 3100.
- Raio-X: jogo único = confronto + dia de registro do bilhete (a data da partida não é gravada). Apostar na véspera e no dia do mesmo jogo conta como dois.
- Raio-X: jogador que só aparece em um confronto fica "time a confirmar" nos dois times até haver outro adversário ou elenco no cache do Radar.
- Conferir tela com o app minimizado: o navegador embutido não processa a página; usar Chrome headless.
- Raio-X: estilo e médias vêm só das apostas do usuário, não das estatísticas reais do jogador. A média ignora jogador e nome buscados, mas respeita período, odd, categoria, mercado e linha. `SMALL_SAMPLE` = 5 seleções liquidadas.
- Raio-X: linha inteira sem direção ("Pontos", 15) é lida como 15+; a taxa ignora VOID, pendente e cashout; R$ soma o bilhete inteiro (uma vez por grupo), então múltiplas aparecem em mais de um jogador. Nomes diferentes do mesmo jogador ("Vini Jr" e "Vinícius Júnior") não são unidos.
- % do saldo = stake ÷ saldo na hora (gravado); % do dia = stake ÷ (saldo de ontem + aportes do dia). Sem base aparece "—".
- Saque/retirada não existe no Avulso: o saldo que sobra passa para o dia seguinte.
- Apostas anteriores ao Avulso, ou feitas na Banca Definida, ficam como "Fora dos aportes": contam no ROI, não no saldo.
- `AGENTS.md` aparece modificado pelo `next dev`; deixar fora dos commits.
- `npm install` é muito lento nesta máquina (~17 min); evitar dependências novas.
