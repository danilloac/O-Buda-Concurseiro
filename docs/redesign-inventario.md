# Redesign UX/UI, etapa 1: inventário

Origem: `prompt-redesign-ux-ui-buda-concurseiro.md`, seção 10, etapa 1. Este arquivo existe para que **nada some** quando a etapa 2 reagrupar o menu em cinco áreas. Antes de remover ou mover qualquer item, confira aqui.

Regras que valem em todas as etapas: rotas e links profundos atuais continuam funcionando; fórmulas, dados e importações não mudam por estética; o app nunca chama IA (gera prompt, a resposta é colada); nomes aprovados (Raiz, Ramos, Pausa, Ciclo, O que pede atenção) ficam.

Baseline do motor: `src/dominio/linhaDeBase.test.ts` (snapshot em `src/dominio/__snapshots__/linhaDeBase.test.ts.snap`).

## 1. Rotas (`src/App.tsx`)

| Rota | Tela | Parâmetros e âncoras que existem hoje | Menu atual | Área nova (etapa 2) |
| --- | --- | --- | --- | --- |
| `/` | Hoje (`telas/Hoje.tsx`) | — | Estudar (barra do celular) | **Hoje** |
| `/atencao` | Matérias pedindo atenção | — (sem item de menu; aberta por link do Hoje) | fora do menu | **Hoje** (pendências) |
| `/giro` | Ciclo | — | Estudar (barra) | **Estudar** |
| `/materias` | Matérias | — | Estudar | **Estudar** |
| `/registrar` | Questões (Log) | — | Estudar | **Estudar** |
| `/revisao` | Revisão | `?aba=agendadas` (padrão: fila) | Estudar | **Estudar** |
| `/erros` | Caderno de erros | — | Estudar | **Estudar** |
| `/recuperacao` | Planos de recuperação | — | Estudar | **Estudar** |
| `/painel` | Painel | — | Acompanhar (barra) | **Desempenho** |
| `/saude` | Saúde da preparação | — | Acompanhar | **Desempenho** |
| `/evolucao` | Evolução | — | Acompanhar | **Desempenho** |
| `/raio-x` | Raio-X | — | Acompanhar | **Desempenho** |
| `/simulados` | Simulados | — | Acompanhar | **Desempenho** |
| `/nota-simulada` | Nota simulada | — | Acompanhar | **Desempenho** |
| `/historico` | Histórico | `?aba=giros` (padrão: dias) | Acompanhar | **Desempenho** |
| `/central` | Central de Inteligência | `?aba=resumo\|provas\|editais\|incidencia\|historico` | Acompanhar | **Estratégia** |
| `/edital` | Edital verticalizado | — | Acompanhar | **Estratégia** |
| `/pontos-da-prova` | Pontos da prova | — | Acompanhar | **Estratégia** |
| `/matriz-assuntos` | Matriz de assuntos | — | Acompanhar | **Estratégia** |
| `/importar` | Assistente de importar edital/provas | `?ia=1`, `?retificacao=…` | fora do menu (links da Central, Configuração, Edital) | **Estratégia** |
| `/concursos` | Concursos (vários em foco) | — | Ajustes | **Configurações** |
| `/planos` | Planos de estudo | — | Ajustes | **Configurações** |
| `/equivalencias` | Tec × edital | `?materia=<id>` | Ajustes | **Configurações** |
| `/tec-planilha` | Importar planilha do Tec | — | fora do menu (link do Erros/Conta) | **Configurações** |
| `/configuracao` | Configuração (horas, metas, provas, lembretes) | — | Ajustes | **Configurações** |
| `/conta` | Conta (login, aparência, dados, zerar) | `#zerar-questoes` e demais âncoras | Ajustes | **Configurações** |
| `*` | redireciona para `/` | — | — | — |

Regra para a etapa 2: toda rota acima continua respondendo; menu novo só reagrupa. Links internos que usam estas rotas e parâmetros (ex.: `/central?aba=…`, `/historico?aba=giros`, `/conta#zerar-questoes`, `/importar?retificacao=…`) precisam seguir valendo.

## 2. Recursos fora das rotas (casca do app)

| Recurso | Onde está | Observação para a etapa 2 |
| --- | --- | --- |
| Registrar estudo (popup de sessão: questões, tempo, relógio) | `componentes/RegistrarSessao.tsx`, botão da lateral e botão central do celular | acessível de qualquer tela (pedido do arquivo) |
| Anotações (painel) | `componentes/Notas.tsx`, lateral e menu Mais | manter acessível |
| Seletor de plano | `componentes/SeletorPlano.tsx` | lateral e menu Mais |
| Modo foco e pílula do relógio | `componentes/Foco.tsx`, `dominio/foco.ts`, `componentes/avisoFoco.ts` | etapa 3 |
| Tema (Automático, Claro, Escuro) | `componentes/Tema.tsx`: `BotaoTema` na lateral e no menu Mais | etapa 1 troca as paletas; o botão continua |
| Como usar o app (tour) e ajuda contextual | `BoasVindas.tsx`, `Ajuda.tsx` | manter |
| Aviso de cópia local, aviso de marco, aviso do giro fechado | `AvisoCopia.tsx`, `EtapasCadernos.tsx` (`AvisoMarco`), `GiroFechadoAviso.tsx` | manter |
| Organizar tela (arrastar blocos em Hoje, Painel, Ciclo) | `BlocosOrganizaveis.tsx`, `catalogo.tsx`, `BlocosDasTelas.tsx`; ordem em `estado.layouts` | manter e preservar a ordem salva |
| Backup JSON, zerar registros | `Backup.tsx`, `ZerarQuestoes.tsx`, `dominio/backup.ts`, `dominio/zerar.ts` | Configurações → Conta |

## 3. Telas e o que cada uma faz (resumo por seção)

**Hoje**: Próximo estudo (`ProximoEstudo.tsx`, fila `useFilaDoDia`: Iniciar, Pular, Outra opção, Adiar, "Por que esta?", Tenho X min), trilha de hoje, números do dia, provas e contagem (mensagens de pré-edital, véspera, dia e descanso), reta final, sequência/constância, lembretes, aviso do edital, Sua semana, matérias pedindo atenção, recompensa da meta do dia, tipos de dia (`TiposDeDia.tsx`), Parei em (`ParouEm.tsx`).
**Ciclo (`/giro`)**: progresso da semana, roscas, metas mín/ideal/máx (`TresTempos.tsx`), Maiores pendências / O que pede atenção, ordem arrastável das matérias, fechar ciclo, desafio do ciclo, etapas e marcos dos cadernos, horas totais do ciclo.
**Matérias**: edital por matéria, Raiz/Ramos, caderno único, sessões, Log, tópicos do Tec fora do edital, anotações, links dos cadernos, remover matéria.
**Questões (`/registrar`)**: registrar e listar o Log (resolvidas, acertos, tópico, causa do erro opcional, inéditas/refeitas), zerar só questões.
**Revisão**: fila (sai aos 70%), agendadas (revisões adaptativas), sugestões do Log, adicionar tópico.
**Erros**: caderno de erros do Tec, erra × peso, cadernos por tag, causas.
**Recuperação**: planos de recuperação, descobrir o nível (diagnóstico), resultados, causa em lote.
**Painel**: resumo, gráficos de questões e acerto por semana, acerto por matéria, tabelas, tempo de estudo por período, conquistas.
**Saúde da preparação**: tempo até as provas, qualidade dos dados, o que mais limita as recomendações.
**Evolução**: acerto, retenção, tempo por questão, inéditas × refeitas (opcional), por assunto.
**Raio-X**: acerto por tópico, do pior ao melhor.
**Simulados**: lançar simulados, evolução, por matéria.
**Nota simulada**: nota por regras do edital (por concurso), três cenários e teto, onde ganho mais pontos, histórico por ciclo.
**Histórico**: sessões dia a dia e ciclos fechados (`HistoricoDias.tsx`).
**Central de Inteligência**: resumo e cálculo em vigor, provas anteriores (ficha, filtros, anuladas, importação em lote), editais e retificações, incidência com rastro, histórico de auditoria, tendências.
**Edital**: edital verticalizado inteligente (chips, "Ver números", filtro por prioridade e pontos).
**Pontos da prova / Matriz de assuntos**: previsão de questões por tópico; matriz domínio × incidência com ação por assunto.
**Importar (assistente)**: edital em PDF, quadro de questões, regras da nota, provas anteriores, tudo por prompt para IA externa e JSON colado de volta, com prévia.
**Concursos / Planos / Equivalências / Tec planilha / Configuração / Conta**: administração (vários concursos e assuntos comuns, um plano por edital, Tec × edital com confirmação em lote, importar planilha do Tec, horas e metas e provas e lembretes, login e sincronização e aparência e backup e zerar).

## 4. Funções do motor que o visual não pode alterar (`src/dominio/`)

| Tema | Módulos principais |
| --- | --- |
| Ordem do dia, Ciclo e metas | `giro.ts` (`planoDoDia`, `linhasDoGiro`, `oQueFazerAgora`, `metasDoGiro`), `sessoes.ts` (`filaDoDia`), `blocosDoDia.ts`, `tenhoMinutos.ts`, `tiposDeDia.ts`, `balanceamento` (regras em `giro.ts`) |
| Domínio e ganho de pontos por hora | `dominioMateria.ts`, `dominioAssunto.ts`, `ganhoProvavel.ts`, `custoIntervencao.ts`, `retornoReal.ts`, `prioridade.ts`, `matrizAcao.ts` |
| Incidência, provas e tendência | `incidencia.ts`, `provasAnteriores.ts`, `provaDetalhada.ts`, `validacaoProva.ts`, `centralProvas.ts`, `tendencia.ts`, `tendenciaPlano.ts`, `tendenciaImpacto.ts` |
| Nota simulada e projeções | `notaSimulada.ts`, `projecaoNota.ts`, `quadroConcurso.ts`, `pesoConcurso.ts`, `multiConcurso.ts` |
| Revisões e recuperação | `revisao.ts`, `agendadas.ts`, `revisaoAdaptativa.ts`, `recuperacao.ts`, `causasErros.ts` |
| Edital, equivalências e importação | `edital.ts`, `editalInteligente.ts`, `centralEdital.ts`, `equivalencia.ts`, `importacao.ts`, `iaExterna.ts`, `promptIA.ts`, `regrasPorPrompt.ts`, `mapaPlanilha.ts`, `tec.ts`, `tecPlanilha.ts` |
| Indicadores | `painel.ts`, `saude.ts`, `qualidadeDados.ts`, `evolucao.ts`, `indicadores.ts`, `retaFinal.ts`, `tempoAteProva.ts` |
| Dados | `dados/Estado.tsx` (estado e sincronia), `dados/migracao.ts` (migração do estado salvo), `dados/sincronia.ts`, `dados/supabase.ts`, `dominio/backup.ts` |

Testes do motor: 600+ em `src/dominio/*.test.ts`. A linha de base desta etapa os complementa com um instantâneo único de ordem do Hoje, ganho por hora, incidência, nota e revisões.

## 5. Visual atual antes desta etapa

Tokens e quatro temas em `src/estilo.css` (seção 1): Azul marinho, Grafite e âmbar (sempre escuro), Verde floresta, Terracota; escolha salva em `localStorage` (`buda:paleta`, `buda:tema`); `index.html` aplica antes da primeira renderização. A etapa 1 substitui por Azul e Terracota, Floresta e Dourado, Ametista e Jade, Grafite e Âmbar, cada uma clara e escura (ver `docs/redesign-etapa1.md`).
