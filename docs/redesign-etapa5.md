# Redesign UX/UI, etapa 5 e relatório final das cinco etapas

Origem: `prompt-redesign-ux-ui-buda-concurseiro.md`, seções 9 e 10, e o kit de mockups. Etapas 1 a 4 nos PRs #130 a #133 (documentos `redesign-etapa1.md` a `redesign-etapa4.md`, inventário em `redesign-inventario.md`). Nenhuma fórmula, dado ou importação mudou: `src/dominio/linhaDeBase.test.ts` e seu snapshot passam sem alteração (nenhum arquivo de `src/dominio/` foi tocado nesta etapa).

## O que mudou na etapa 5

### Pendências das etapas anteriores
| Pendência | Feito |
| --- | --- |
| Estado do assunto em Concursos e Nota simulada | Os dois passam a usar `EstadoDominio` (rótulo e símbolo, nunca só cor). O componente aceita agora dados sem `confianca`/`observado` (Concursos não os tem) e omite o que não existe, sem inventar. |
| Cabeçalho fixo nas tabelas longas | Classe `tabela-rolagem longa` (altura máxima de 70% da tela, rolagem no próprio quadro, cabeçalho preso ao topo): Erros, Raio-X, Histórico, Incidência, Provas, Simulados, planilha do Tec e prévia de provas. Tabelas curtas ficaram como estavam. |
| Seletor de plano entre 900 e 1099 px (e lateral recolhida) | Vira uma sigla (duas letras do nome) com o `select` invisível por cima: o mesmo seletor, a um toque, com nome acessível "Plano de estudo (atual: …)". Por extenso na lateral aberta e no menu `⋯`. |

### Seção 9 (UX transversal)
- **Rolagem e filtros ao voltar.** A rolagem de cada entrada do histórico é guardada (sessionStorage) e o botão Voltar do navegador reabre a tela onde estava; navegar para frente continua abrindo no topo. Busca e filtro de Matérias, busca e "mostrar" do Edital, filtro do Log e mínimo do Raio-X voltam como estavam na mesma sessão do navegador (`lembrarDaTela.ts`; não entram no backup nem na nuvem). Abas com `?aba=` já voltavam pela URL.
- **Passeio de primeiro uso dispensável.** Já tinha "Pular"; agora também **não aparece para quem já registrou alguma sessão**, mesmo em navegador ou aparelho novo. As introduções por tela (`IntroTela`) já começavam fechadas.
- **Teclado e leitor de tela.** Atalho "Pular para o conteúdo" (primeiro item ao teclado, só aparece com foco); o conteúdo principal recebe o foco. Gráficos: o `svg` passou a `role="group"` e cada ponto focável a `role="img"` com rótulo (antes, `role="img"` no `svg` escondia os pontos do leitor de tela). Resumo do edital com `role="img"`. Tabelas rolantes sem itens focáveis (Nota simulada) ganharam `tabindex` e nome de região. Ordem de títulos corrigida em Pontos da prova e Revisão.
- **Alvos de toque ≥ 44 × 44 px** em celular e tablet (`@media (pointer: coarse)`): botões, campos, seletores, abas, chips, ícones de apagar/mover/fechar. No computador nada muda.
- **Sem gradientes** (arquivo, seção 4): cartões de prova, barra de progresso e as pausas do calendário (listrado) agora usam cor chapada.
- Cor fixa sobrando: navy do marco no cartão Próximo estudo virou derivada de `--marca-escura`.

### Contraste (medido em cada paleta e modo)
O teste `contrasteTemas.test.ts` ganhou pares (texto 3 sobre superfícies 2 e primária suave; texto 2 sobre superfície 3 e sobre o item escolhido; primária sobre o item escolhido). O que o teste e a varredura apontaram e foi ajustado:
- Azul e Terracota claro: `--texto-3` `#5f6b7a` → `#5d6978` (4,47 sobre o azul suave).
- Grafite e Âmbar escuro: `--texto-3` `#9a9b9f` → `#9e9fa3`.
- Azul e Terracota escuro: item escolhido do seletor (`--seg-ativo`) `#2f4560` → `#2b405a` (primária sobre ele 4,24 → acima de 4,5).
- Texto "discreto" dentro de item escolhido sobe para `--texto-2`.
- Faixas mínimo/ideal/máximo: removida a opacidade 0,85 do texto pequeno (dava 3,8 a 4,3).
- Exemplo apagado das telas vazias: o rótulo "Exemplo" e os nomes deixaram de ficar sob opacidade (2,5 a 3,5).

### Restos das versões antigas
- "Acompanhar › Pontos da prova" → "Estratégia › Pontos da prova".
- "na aba Matérias" → "na tela Matérias" (Planos e Equivalências); "a Matriz de assuntos" → "as Prioridades da Central" (Provas da previsão).
- "Folgas da semana" → "Pausas da semana" (nome aprovado).
- Link interno `/hoje` (só funcionava pelo redirecionamento) → `/`.
- Emoji tirado do título do cartão "Meta do dia batida". Emoji por matéria (decisão de 23/12) fica.
- Conferidos sem pendência: todos os destinos de `Link`, `navigate` e `href` do código existem entre as 26 rotas (`/matriz-assuntos` redireciona); `?aba=` antigos e novos da Central respondem.

## Como foi verificado
Nada foi capturado em imagem (instrução do projeto: sem prints, a menos que o Danillo peça). O arquivo pede capturas desktop/mobile claro/escuro: **não foram entregues por isso**; as conferências abaixo são medidas no navegador (Chromium) com script.

| Conferência | Escopo | Resultado |
| --- | --- | --- |
| Varredura automática | 25 rotas × 4 paletas × claro e escuro × 360, 390, 768, 1000, 1280 e 1440 px, com os dados reais iniciais e com uma cópia de teste (nomes de concurso, matérias e itens do edital muito longos, dois planos) | Sem erro de console nem de página; sem rolagem horizontal da página. Um único retângulo de dica de gráfico passa 5 px do quadro a 768 px na Nota simulada, dentro de contêiner recortado. |
| axe-core (WCAG 2 A e AA e boas práticas) | 390 e 1280 px, mesmas combinações | Antes: contraste (textos acima), `aria-label` em elementos sem papel, ordem de títulos, região rolável sem foco. Depois das correções (1.200 páginas medidas): 6 avisos de contraste, todos de textos lidos durante a animação de entrada da tela (o fundo medido é uma cor intermediária que não existe em nenhuma paleta); nenhum outro tipo de aviso. |
| Teclado | Tab em 24 rotas | Todo item focável mostra anel de foco; sem armadilha de foco. |
| Alvos de toque | 360, 390 e 768 px, com toque emulado | Nenhum botão, campo ou seletor abaixo de 44 px; sobram só links dentro de frase. |
| Testes | `npx vitest run`, `tsc -b`, `npm run build` | Ver o PR. |

## Resumo das cinco etapas
| Etapa | PR | Feito |
| --- | --- | --- |
| 1 | #130 | Quatro paletas claras e escuras, Aparência, inventário, linha de base do motor, contraste medido. |
| 2 | #131 | Menu em cinco áreas, busca global, tela Hoje enxuta, Pendências. |
| 3 | #132 | Modo foco com estudo e pausa separados, conclusão em dois toques, sem duplicar. |
| 4 | #133 | Desempenho (Como estou indo), Estratégia (Prioridades com mapa, Tendências, Provas e editais), estado de domínio único. |
| 5 | este | Pendências, transversal, acessibilidade, restos antigos, relatório. |

### Feito
Seções 3 a 8 e 9 do arquivo, exceto o que está em "em parte" e "não feito" abaixo; critérios de aceite 1 a 5 da seção 10; rotas e links profundos preservados (`navegacao.test.ts`); motor intacto (linha de base).

### Em parte
- **Preservar filtros ao voltar:** rolagem e os filtros de cinco telas; os demais filtros (Central, Edital por prioridade, Histórico) voltam ao padrão. Não é sincronizado entre aparelhos.
- **Gamificação opcional:** já existe (constância, conquistas, desafio do ciclo, recompensa); nada novo nesta etapa.
- **Safe area e paisagem:** safe area já estava na barra, no botão flutuante e na faixa de cima; o modo paisagem do tablet foi medido a 1000 e 1280 px, não em aparelho girado.

### Não feito (e por quê)
- **Capturas de tela** (item 6 da seção 10): proibidas pela instrução do projeto.
- **Biblioteca de ícones Lucide:** o arquivo aceita "Lucide ou biblioteca consistente"; os ícones próprios são consistentes (traço fino) e trocar não muda uso.
- **Fonte Inter:** continua com a pilha do sistema (`Inter, system-ui…`), sem baixar fonte (sem serviço externo).
- **Sincronizar a paleta e o modo entre aparelhos:** continua só no aparelho (ver etapa 1).
- **Relógio do foco entre aparelhos** (etapa 3).

### Só dá para testar em aparelho real ou na conta do Danillo
- Notificação de fim do foco com a tela apagada; Wake Lock; relógio depois de horas com o celular bloqueado.
- Modo automático de claro/escuro seguindo o sistema do celular; barra do navegador (`theme-color`).
- Safe area em iPhone com recorte, teclado virtual sobre os campos, paisagem em tablet.
- Leitor de tela (VoiceOver e TalkBack): a estrutura foi conferida por regras automáticas, não por escuta.
- Login e sincronização com a nuvem (conta Google) e os dados reais: a varredura usou os dados iniciais do app e uma cópia de teste, sem tocar na conta.
- Zoom do sistema a 200% e fontes grandes do sistema.

### Defeito de regra encontrado
Nenhum nesta etapa. (Nenhuma regra foi alterada por estética.)

## Como reverter
- Reverter o PR desta etapa devolve as tabelas sem cabeçalho fixo, o seletor de plano escondido na lateral compacta, o passeio para todos e os textos antigos. Nada salvo muda: `buda:tela:*` e `buda:rolagem` são só de `sessionStorage`.
- Cada etapa anterior se reverte pelo seu PR (#130 a #133), na ordem inversa; o formato salvo só ganhou campos opcionais, lidos e ignorados pela versão anterior.
- Os tokens novos de cor (ajuste de `--texto-3` e `--seg-ativo`) estão em `src/estilo.css`, seção das paletas.

## Teste novo
`src/componentes/etapa5.test.ts`: sigla do plano, filtros lembrados (valor inválido barrado), rolagem por entrada (limite de 40), descrição do estado sem confiança.
