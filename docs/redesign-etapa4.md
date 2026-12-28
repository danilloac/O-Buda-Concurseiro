# Redesign UX/UI, etapa 4: Desempenho, Estratégia e Central de Inteligência

Origem: `prompt-redesign-ux-ui-buda-concurseiro.md`, seções 7 e 8, e o kit de mockups (telas 02, direita, e 05). Nenhuma fórmula, dado ou importação mudou: `src/dominio/linhaDeBase.test.ts` e seu snapshot passam sem alteração (nenhum arquivo de `__snapshots__` entrou no diff).

## O que mudou

### Desempenho (seção 7)
- **Como estou indo** (bloco novo, o primeiro do Painel; entra no Organizar tela como `visao`): período **7 dias, 30 dias ou Ciclo** (do início do ciclo até hoje), acerto com denominador ("60 questões · meta 80%"), comparação com o período anterior de mesmo tamanho quando existe e o aviso de amostra pequena do motor (`acertoPorPeriodo`). Sem questões no período aparece "sem dados", nunca 0%. No Ciclo não há comparação (não existe período anterior de mesmo tamanho) e isso vem escrito.
- **Matérias na meta** ("2 de 5": só entre as que já têm diagnóstico) e **Sem diagnóstico** (contagem).
- **Pontos de atenção**: matérias críticas ou fracas, da mais fraca, com o estado de domínio. Matéria sem diagnóstico não entra na lista nem ganha número: fica numa lista à parte, recolhida.
- Cálculo novo mínimo, em `src/dominio/visaoDesempenho.ts` (só soma e reaproveita `acertoPorPeriodo` e `dominioDaMateria`).
- Painel, Saúde da preparação, Evolução, Raio-X, Simulados, Nota simulada e Histórico continuam como estavam (nota por concurso, cenários e teto, tabelas e exportações intactos). A faixa de atalhos da área (etapa 2) segue levando a todos.

### Estado de domínio: um só componente
`src/componentes/EstadoDominio.tsx` desenha o estado em Desempenho (Como estou indo), Estratégia (Prioridades, Tendências, grupos da matriz). Usa os sete estados e os limites do motor (`dominioMateria.ts`, sem mexer em limiar). Estado nunca vai só em cor: tem rótulo e símbolo de forma (▲ crítico, ◆ fraco, ◐ em desenvolvimento, ● bom/dominado/em manutenção, ○ não diagnosticado). Sem diagnóstico não há barra nem porcentagem.
Fora do componente (texto próprio, não trocado nesta etapa): linha de domínio por concurso em Concursos e `estadoCurto` da Nota simulada. Ficam para a etapa 5.

### Estratégia (seção 8)
Central de Inteligência (`/central`) agora tem três abas de cima, como no mockup:

| Aba | Conteúdo |
| --- | --- |
| **Prioridades** (padrão) | Filtros (matéria, tendência), três indicadores, **mapa de prioridades** (déficit de domínio × importância na prova), **assuntos prioritários**, detalhe do assunto escolhido (motivo, confiança, desempenho, custo, ganho, previsão, tendência com gráfico, próxima ação, links para recuperação e edital), os grupos completos da antiga Matriz de assuntos, a lista "sem dados para posicionar" e a evolução entre os grupos |
| **Tendências** | Resumo da ativação (critério em vigor, backtest, ajuste aplicado ou não), filtro alta/queda/estável/inconclusiva com contagem, lista por assunto com previsão e variação e, em "Série, janelas e amostra", taxa, janelas, amostra efetiva e o gráfico |
| **Provas e editais** | As cinco abas antigas, todas mantidas: Resumo, Provas, Editais, Incidência, Histórico |

- `?aba=` aceita os ids novos (`prioridades`, `tendencias`, `fontes`) e os antigos (`resumo`, `provas`, `editais`, `incidencia`, `historico`): todo link antigo cai na seção certa. Sem `aba`, abre em Prioridades (antes abria em Resumo).
- **Matriz de assuntos** deixou de ser tela separada: `/matriz-assuntos` redireciona para `/central?aba=prioridades` (a rota continua respondendo e no menu fica oculta). Mapa, lista e grupos usam a mesma conta (`assuntosDoEstado`), então não há dois lugares com o mesmo assunto.
- **Mapa**: a classificação do quadrante é a do motor (`grupoDoAssunto`), a linha do meio é essa classificação (domínio bom ou acima × abaixo; Zona de pontos × fora) e dentro de cada metade a posição é proporcional ao valor real (déficit = 1 − domínio estimado; importância = questões esperadas). Cada ponto é um botão (Tab e Enter/Espaço) e há **alternativa em tabela**. Sem diagnóstico, sem incidência ou sem previsão de questões: o assunto vai para a lista "Sem dados para posicionar", nunca para um canto do mapa. Tamanho do ponto é fixo (posição é a única informação).
- Nomes dos quatro grupos da matriz na tela agora seguem o mockup: Prioridade máxima (antes Desenvolver), Manter domínio (antes Manter), Estudar se compensar (antes Se sobrar tempo), Manutenção leve. Os ids internos não mudaram.
- Provas e editais: o assistente de importar (escopo → prompt → validação → prévia → confirmar), retificações com prévia, equivalências em lote, regras de anuladas e dedup **não foram tocados**.

### Conflitos entre o mockup e decisões registradas (nada escolhido em silêncio)
1. **Indicadores do topo do mockup** (Incidência 68%, Domínio 62%, Pontos por hora 14,3): os números são ilustrativos e um "domínio geral" ou "incidência total" único não existe no motor. Troquei por indicadores que existem e têm denominador: assuntos no mapa, prioridade máxima, maior retorno por hora (só entre assuntos do mapa, isto é, com diagnóstico e incidência conhecidos).
2. **Filtro de concurso do mockup**: o app trabalha com o plano ativo e, com 2+ concursos marcados, a visão conjunta (tela Concursos). O seletor de plano continua na lateral; a Prioridades mostra o concurso e leva a Concursos. Não criei um filtro novo que escondesse a conta conjunta.
3. **Mockup do Desempenho** (7 dias / 30 dias / Ciclo e Pontos de atenção) segue, mas o card "Domínio 68%" virou "Matérias na meta" por ser a leitura honesta do mesmo dado.
4. A decisão de 28/12 de que a matéria com plano de recuperação **não** passa na frente no dia não foi tocada.

## Onde está cada coisa (inventário da etapa 1 conferido)
Toda rota antiga responde, com os mesmos parâmetros. Teste: `src/navegacao.test.ts` (inalterado) e `src/dominio/estrategiaDesempenho.test.ts` (novo). Rota nova: nenhuma.

## Testes e conferência
- `npx vitest run`: todos passam, incluindo a linha de base do motor sem alteração. `npm run build` e `tsc` limpos.
- Novos testes (fixtures fictícias, caso vazio, parcial e completo): quadrante = grupo do motor e posição dentro da metade certa; vazio manda tudo para "sem dados"; assunto sem diagnóstico nunca entra no mapa; janelas 7/30/ciclo; acerto nulo (não 0%) sem questões; acerto do ciclo conta só desde o início; domínio por matéria separa "sem diagnóstico".
- Navegador local, com dados fictícios (vazio, parcial, um concurso, dois concursos), em 390, 820 e 1280 px, claro e escuro: todas as rotas da Estratégia (`?aba=` novos e antigos) e `/painel` abrem sem erro de console, sem rolagem lateral, com título; `/matriz-assuntos` redireciona; escolher ponto por Enter abre o detalhe. Contraste (4,5:1) conferido em chips de estado e rótulos do mapa nas quatro paletas, claro e escuro. Conforme a instrução do projeto, sem capturas de tela.
- Dois concursos × um: o "maior retorno" muda (1,61 × 1,54 ponto/h) porque o ganho soma os concursos; é o comportamento já existente do motor.

## Limitações e o que fica para a etapa 5
- Trocar o texto de domínio de Concursos e Nota simulada pelo componente; ícones; preservar rolagem e filtros ao voltar.
- Tabelas com cabeçalho fixo e busca/ordenação em Raio-X e Painel (hoje rolam em contêiner próprio).
- Filtro de banca/janela na Prioridades (só matéria e tendência por enquanto) e sem tamanho de ponto no mapa.
- Defeito de regra: nenhum encontrado.

## Rollback
Reverter o PR restaura as abas antigas da Central (Resumo como padrão) e a tela Matriz de assuntos; nenhum dado salvo muda (o estado salvo não ganhou campos). O bloco `visao` do Painel entra no fim da ordem salva por quem usa Organizar tela; ao reverter, o id some sem efeito.
