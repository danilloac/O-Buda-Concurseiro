# Central de Fontes: artefatos de entrega (seção 8 e matriz da seção 9)

Redesign de 30/12/2026, PRs #192 a #196 e a prévia do candidato. Tudo com dados sintéticos; o backup real do Danillo nunca entrou no repositório.
Convenção da matriz: **atendido** (teste ou medição citados), **parcial** (parte coberta, lacuna dita), **não atendido** (sem evidência produzida nesta entrega).

## 1. Mapa de rotas, telas e fluxos
Rota única `/fontes` (preservada). Abas por `?aba=`; o botão voltar do navegador funciona entre elas.

| `?aba=` | Tela | Fluxo principal |
|---|---|---|
| (vazio) | Visão geral (`VisaoGeralFontes`) | alvo, U1/U2/U3, "o que fazer agora" levam às outras abas |
| `planejar` | Planejar minhas fontes | prompt para IA externa, colar JSON `buda-plano-fontes-v1`, prévia, guardar roteiro |
| `tarefas` | Tarefas de coleta | roteiro guardado vira lista de trabalho com andamento e atalhos |
| `coletar` | Importar | importação única (colar tudo), depois "Importações avançadas" (fluxos antigos) |
| `biblioteca` | Biblioteca | inventário único (provas, árvores por ano, lotes) com busca e filtros |
| `qualidade` | Qualidade | pendências de ligação, oito eixos com ação, próximo pedido, validação |
| `previsao` | Previsão e ativação | fonte da incidência, alvo, questões por matéria, U2/U3, modelos A/B/C, prévia do candidato |

## 2. Inventário antes/depois
| Funcionalidade original | Onde está agora | Regra preservada |
|---|---|---|
| Fonte efetiva da incidência (provas/árvores/comparar) | Previsão | `incidencia.ts` intocado |
| Fonte das questões por matéria (provas/árvores/automático/comparar) | Previsão | motor DPQ intocado; decisão separada da anterior |
| Alvo | Planejar e Previsão | mesma estrutura; agora mostra a origem de cada campo |
| Planejar coleta (prompt, JSON v1, lista) | Planejar e Tarefas | validação e limites (60 provas, 80 filtros) intocados |
| Séries, anos, ativar/desativar/excluir | Biblioteca | funções de `serie.ts` |
| Árvore avulsa, lote pareado, vários anos | Importar, "Importações avançadas" | `registrarLote`/`registrarVariosAnos` |
| Importação nova de uma colagem só | Importar (`importacaoUnica.ts`) | reutiliza `registrarLote`; simula antes, salva por ano |
| Pendências de ligação ao edital | Qualidade | `pendencias.ts` |
| Eixos de qualidade e próximo pedido | Qualidade | `suficiencia.ts` (limiares intocados; só rótulos) |
| Universos U2/U3, modelos, backtest, ligar/desligar/desfazer | Previsão | `universos.ts`, `backtestUniversos.ts` intocados |

Nenhuma fórmula nem limiar de cálculo estatístico foi alterado (confirmado pelos hashes do backup real, 596bf8e × bbc0517, com os universos desligados). Correção deste texto (auditoria F18): o diff do redesign TOCA arquivos de `src/dominio/` fora de `fontes/`: `planejarFontes.ts`, `iaExterna.ts`, `filaDeDados.ts`, `qualidadeDados.ts`, `saude.ts`, `planos.ts`, `central.ts`, `tipos.ts` (planejamento, leitura da resposta da IA, textos e filas; nenhum deles é fórmula de incidência/DPQ/nota). A correção pós-auditoria também toca `src/dados/migracao.ts` (saneamento de referências e descarte de fotos vencidas) e `serie.ts`/`importacaoUnica.ts` (duplicidade e separação das árvores, que mudam QUAIS fontes entram, não como se calcula).

## 3. Contratos de dados e adaptadores
Módulos novos, todos puros (sem React) em `src/dominio/fontes/`:
- `visaoGeral.ts`: `EstadoApp` → painel (situação por universo, ações).
- `tarefas.ts`: `fontes.coleta` + inventário → tarefas (derivado, sem campo novo).
- `qualidadeAcoes.ts`: eixo de qualidade → por que importa, universo servido, ação.
- `biblioteca.ts`: `EstadoFontes` → inventário filtrável.
- `importacaoUnica.ts`: texto colado → anos reconhecidos → simulação → aplicação com recibo.
- `candidato.ts`: estado + configuração candidata → impacto da ativação.
**Persistência:** nenhum campo novo e nenhuma migração. Tarefas usam `fontes.coleta.etapas`; filtros e buscas ficam em `sessionStorage` (`useLembrado`), fora do backup. Dados legados e backups carregam como antes (teste P34/P35 em `pareadas.test.ts`). JSON `buda-plano-fontes-v1` inalterado; entrada colada é tratada como dado e nunca executada (HTML vira texto, ver `planejarFontes.test.ts`).

## 4. Componentes, tokens e padrão de estados
Componentes: `VisaoGeralFontes`, `TarefasDeColeta`, `BibliotecaDeFontes`, `ImportarFonteUnica`, `PreviaDoCandidato`. Estilos usam as variáveis de tema existentes; grades usam `minmax(min(Xrem,100%),1fr)` para não gerar rolagem horizontal. Estados sempre em texto (nunca só cor): sem dados, em coleta, com pendência, elegível, em uso. Desconhecido aparece como desconhecido. Botão desabilitado sempre vem com a explicação logo abaixo.

## 5. Fixtures sintéticas e verificação
Testes novos: `visaoGeral`, `tarefas`, `qualidadeAcoes`, `biblioteca`, `importacaoUnica`, `candidato` (todos com dados fictícios). Medição de layout pelo DOM (`npm run verificar:layout`, estados `padrao`, `vazio`, `fontes-importadas`, `roteiro-coleta`, `colagem-anos`), 320, 412 e 1280 px, fonte 100% e 200%: 0 problemas ao fim de cada etapa. Sem capturas de tela.

## 6. Portabilidade para o Buda 2.0
**Compartilhável sem mudança:** todos os módulos de `src/dominio/fontes/` (funções puras sobre `EstadoApp`/`EstadoFontes`) e seus testes. **Depende do original:** `useEstado()`/`atualizar` (storage e sincronia), `react-router` (`?aba=`), `useLembrado` (sessionStorage) e as classes CSS do app. Para portar: implementar um adaptador que entregue `EstadoApp` e receba o próximo `EstadoFontes`, reaproveitar os módulos de domínio e reescrever só os cinco componentes.

## 7. Decisões, limitações e defeitos preexistentes
- Tarefas e visão geral são derivadas, não gravadas: evita estado duplicado.
- A prévia do candidato roda `assuntosDoPlano` duas vezes (hoje e com o estado que `gravarUniversos` produziria) e compara os 10 primeiros assuntos por pontos por hora e o tempo por matéria. É sob demanda (botão), não grava nada. Não há prévia separada do "ciclo" além do tempo sugerido por matéria.
- Órgão e cargo "desconhecidos" do alvo se preenchem na própria Central (Visão geral ou quadro de contexto), com sugestões do cadastro (nome "TRT 8" sugere o órgão; cargos das provas já importadas do mesmo órgão) e sempre com clique de confirmação. Ficam gravados num lugar só: `criterioProvas.alvo` do plano quando há critério gravado (com "Dar mais peso às provas parecidas" desligado não entra em conta alguma, verificado com o backup real nos três planos); sem critério gravado vai para `fontes.alvoManual` (campo novo e opcional, só de apresentação), porque criar um critério mudaria contas em alguns planos. Ligada a semelhança, a tela avisa e pede confirmação. Planejar coleta reaproveita o valor. Limite: as séries ainda não preenchem filtros de órgão e cargo sozinhas; vale por plano.
- Planejar coleta virou assistente em 4 passos (mesmos campos e validação; só a apresentação mudou).
- Limitação: multi-concurso só gera aviso por heurística ("A e B" no nome); não separa contextos.
- Pesos e limites do modelo (alfa, credibilidade, semelhança) não foram validados com dados reais; o modelo C segue experimental.
- Correção de medição: o analisador de argumentos de `verificar-layout.mjs` cortava `--rotas` no segundo `=`, então `/fontes?aba=x` media a Visão geral. Corrigido; as sete abas foram medidas de novo (320 e 1280 px, fonte 200%) e a varredura achou e corrigiu a receita do filtro estourando a largura na aba Tarefas.
- `prettier --check` já falhava em arquivos do repositório antes do redesign (não usado como critério).
- Comandos de layout acima de ~2 min são interrompidos no ambiente; a varredura roda em lotes.

## 8. Matriz de critérios de aceitação
| ID | Situação | Evidência ou lacuna |
|---|---|---|
| UX-01 | atendido | `visaoGeral.test.ts`; layout estado `vazio` |
| UX-02 | parcial | origem dos campos do alvo mostrada (#193); sugestão de campos ambíguos é a já existente; sem teste de ponta a ponta |
| UX-03 | atendido | `contexto.test.ts` e `ContextoDaColeta`: com vários planos a Central diz de qual concurso são as fontes, mostra banca, órgão e cargo de cada plano e que nada é misturado; cada plano tem as suas fontes e os seus rascunhos (chave por plano). Estudar vários concursos juntos só afeta o ciclo |
| UX-04 | atendido | importação única não exige plano (`importacaoUnica.test.ts`) |
| UX-05 | parcial | `rascunhoPersistente.test.ts`: alvo, opções, passo, resposta da IA e texto colado sobrevivem a recarregar e fechar (localStorage, por plano, fora do backup). Não persistem de propósito as confirmações marcadas. Os textareas dos fluxos antigos em "Importações avançadas" continuam sem rascunho |
| UX-06 | atendido | `qualidadeAcoes.test.ts` distingue sem lote, esforço Básico, sem complemento |
| UX-07 | atendido | `verificar:layout --a11y` (claro e escuro, 412 e 1280 px, abas da Central): contraste mínimo 4,5:1, nome acessível, Tab por todos os controles com foco visível e sem prender o foco: 0 problemas depois das correções (campo de data sem foco visível e abas sem semântica certa). A varredura foi provada com um defeito injetado. Não substitui teste com leitor de tela |
| UX-08 | atendido | `candidato.test.ts`: ativar altera só `fontes`; Log, sessões, edital e provas ficam idênticos |
| PLN-01 | atendido | `planejarFontes.test.ts` ("só metadados públicos") |
| PLN-02 | atendido | `planejarFontes.test.ts` (guardar coleta não altera incidência) |
| PLN-03 | atendido | `planejarFontes.test.ts` (JSON inválido, URL, verificada sem URL) |
| PLN-04 | atendido | `planejarFontes.test.ts` (importada, possível duplicidade) |
| PLN-05 | atendido | `evidenciaMatriz.test.ts`: null segue null, só o ano não ganha dia, data impossível não passa como completa |
| IMP-01 | atendido | `pareadas.test.ts` P03; `importacaoUnica.test.ts` |
| IMP-02 | atendido | `pareadas.test.ts` P05; `importacaoUnica.test.ts` |
| IMP-03 | atendido | `pareadas.test.ts` (rascunho concluído depois), `importacaoUnica.test.ts` |
| IMP-04 | parcial | vários anos por colagem coberto; formato legado só pelo leitor existente |
| IMP-05 | atendido | `importacaoUnica.test.ts` (ano inválido não salva, parcial só escolhido) |
| IMP-06 | atendido | `pareadas.test.ts` P07; `importacaoUnica.test.ts` |
| IMP-07 | atendido | `pareadas.test.ts` P18/P21 |
| IMP-08 | atendido | `importacaoUnica.test.ts` (confirmações nascem desmarcadas) |
| MAP-01 | atendido | `fontes.test.ts` T14 (sem equivalência fica pendente, não vira fora nem é inferida), T54 (equivalência confirmada) |
| MAP-02 | atendido | `fontes.test.ts` T15/T54: item agrupado conserva o total (bruto = soma), sem repartir nem duplicar |
| U1-01 | parcial | P19/P20 preservam total oficial; sem teste novo |
| U1-02 | atendido | `pareadas.test.ts` (comparar sem somar) |
| U1-03 | atendido | `pareadas.test.ts` (automático) |
| U2-01 | atendido | `planejarFontes.test.ts` (uma prova, dois selos) |
| U3-01 | atendido | `universos.test.ts` (só a banca do concurso) |
| U3-02 | atendido | `universos.test.ts` (null não vira zero) |
| U3-03 | atendido | `universosIntegracao.test.ts` MU03/MU04 |
| U3-04 | parcial | sobreposição no plano (`planejarFontes.test.ts`); no motor, só a regra de períodos disjuntos |
| VAL-01 | atendido | `universos.test.ts` (poucos casos = inconclusivo) |
| VAL-02 | atendido | `universos.test.ts`, `pareadas.test.ts` (só dados anteriores) |
| ACT-01 | atendido | `candidato.test.ts` (nada é gravado), `planejarFontes.test.ts` |
| ACT-02 | atendido | `candidato.test.ts`: ativar altera só `fontes`; o anterior fica guardado para desfazer |
| ACT-03 | atendido | `candidato.test.ts`: `aplicarAtivacao` devolve o motivo e nada para gravar quando não há evidência ou a conta quebra; a tela só grava se o resultado for ok |
| ACT-04 | atendido | `candidato.test.ts`: `mapaDoEstado` (base de Pontos da Prova e da Central) muda o esperado por tópico com o modelo e não muda questões nem pontos por matéria. A tela em si não foi aberta no navegador |
| REG-01 | atendido | backup real (29/12, três planos: 239, 323 e 277 assuntos), cópia local fora do repositório: antes (commit anterior ao #192) e depois geram JSON byte a byte idêntico (SHA-256 igual) para `assuntosDoPlano`, `mapaDoEstado`, `estruturaDaProva` e `comIncidenciaVigente`. Não reproduzível no repositório por não haver dados reais nele |
| REG-02 | atendido | nenhum campo novo; `pareadas.test.ts` P34/P35 |
| REG-03 | atendido | `candidato.test.ts`: força máxima, amostra mínima, similaridade e modelo escolhidos chegam intactos à configuração gravada; a tela nasce do valor salvo e só grava após confirmar. Modos de fonte e esforço não foram tocados |
| REG-04 | parcial | rota `/fontes` e importadores antigos mantidos em "Importações avançadas"; sem teste de links |
| REG-05 | parcial | importador de provas não foi tocado; sem caso novo |
| REG-06 | parcial | duas decisões em controles separados; sem teste de que uma não mexe na outra além de P25 |
| REG-07 | atendido | `candidato.test.ts`: excluir fonte, reimportar com conteúdo diferente (substitui sem duplicar, anterior rastreável) e editar vínculo de nó (reversível) recalculam a incidência sem mexer nas outras fontes. A confirmação de excluir já existe na interface |

Metas de UX: pendência com botão (qualidade, tarefas): atendido; importar da visão geral ou da biblioteca sem passar pelo planejamento: atendido; vários anos por confirmação de lote: atendido; caminho principal sem opções avançadas: atendido; botão desabilitado sem explicação: atendido nas telas novas, não auditado nas antigas.
Tela 2 (planejar em 4 passos): atendido: alvo, estratégia (com os anos das janelas calculados), pedido (com "Já tenho a resposta") e conferir/criar plano; rascunho (alvo, opções, passo, resposta) lembrado na sessão; layout medido nos 4 passos. Limites: multi-concurso é só aviso por heurística e não há teste de interface automatizado dos passos.

## Planejar coleta com ajuda (passos 1 a 4)

- Passo 1: campos no estilo do app, preenchidos com o cadastro; vazio mostra ajuda (o que é, exemplo, onde achar no edital) e sugestões de órgão/cargo (sigla de tribunal como TJPB, TRF 4, TRE-PB, só sugestão). Órgão, cargo e área gravam no plano ao sair do campo (mesmo valor do quadro "Para qual concurso você está coletando"); com "Dar mais peso às provas parecidas" ligado não grava aqui, para não mudar a previsão.
- Edital por IA: o pedido passa a pedir `orgao` e `area` (opcionais); ao salvar o edital, só o que estava vazio é preenchido (`preencherAlvoSeVazio`).
- Passo 2: cada opção explica o que faz de verdade (só entram no pedido à IA e na janela de anos); vazio em "Limite de provas" = sem limite no pedido.
- Passos 3 e 4: ajuda curta, campos `.campo` e espaço entre botões. Nenhuma conta nem validação mudou.

## Concluir a tarefa de coleta onde ela está

- A mesma peça (`CartaoDeTarefa`) aparece na Lista de coleta do Planejar e na aba Tarefas de coleta. Em “Preencher aqui”: filtro = colar as duas árvores do ano (reaproveita `ImportarFonteUnica`, com prévia, confirmação e recibo; série, ano, banca, órgão e cargo vêm da tarefa); prova = `AdicionarProva` com os dados da tarefa.
- O rascunho colado é guardado por plano e por tarefa (`fontes.coleta.rascunho.<tarefa>`), o mesmo nas duas telas. O plano de coleta é guardado sozinho quando a pessoa começa a colar.
- O andamento muda sozinho quando a fonte entra; o seletor manual fica em “Ajustar o andamento à mão”. Só uma árvore: entra incompleta e a tarefa continua em aberto, dizendo o que falta. A confirmação de mesmo filtro continua sendo da pessoa (nunca marcada sozinha).
- Verificação: backup real (3 planos) idêntico antes e depois de preencher alvo/área e de registrar série e lote sem ativar nada.

## Refazer as fontes

- Visão geral > "Refazer as fontes": recomeça a coleta do plano ativo. Mostra antes o que sai (séries, árvores, pares, recortes, decisões, roteiro e rascunhos) e o que fica (provas, registros de estudo, outros planos, alvo informado, ajustes de esforço). As provas ficam por padrão; uma caixa, desmarcada, tira também as provas. Se o cálculo usa hoje as árvores, avisa que a previsão pode mudar e mostra a diferença depois. Foto para desfazer por 7 dias (`ultimaRefacaoDeFontes`). Verificado no backup real (3 planos): sem tirar provas, resultado idêntico; desfazer volta idêntico.
