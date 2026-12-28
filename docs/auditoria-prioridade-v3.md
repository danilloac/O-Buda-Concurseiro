# Auditoria prioridade-v3 (28/12/2026): retorno do plano de recuperação, homologação da tendência e P1

Arquivo de origem: `buda-auditoria-prioridade-v3.md` (auditor sem acesso ao código, sessão sem provas ativas). O `main` já incluía até o PR 127. Cada ponto foi conferido no código e em teste antes de mudar. Valem as decisões do Danillo: anulada conta na incidência; o app nunca chama IA (gera prompt, ele cola a resposta); a matéria com plano de recuperação **não** passa na frente no dia; plano encerrado à mão não recomeça sozinho; regras de balanceamento do dia e nomes (Raiz, Ramos, Pausa, Ciclo) intactos; preferências salvas (como o peso das refeitas) não foram sobrescritas. Nenhum item contrariou essas decisões. Nenhum teste usou a conta ou o banco reais.

## 1. O que se confirmou e o que não

| Ponto da auditoria | Confirmado? | O que foi feito |
|---|---|---|
| Recuperação: "76 min de atividades + 15 inéditas, ganho 0,02, retorno 0,04/h" | **Sim.** O `porHora` do plano era o do **assunto** (ganho ÷ horas de uma intervenção genérica: teoria + 10 ou 15 inéditas proporcionais à parte do assunto), enquanto os minutos mostrados eram os do **plano concreto**. Além disso, no plano sem causa (diagnóstico) a reavaliação nem entrava nos minutos | `PlanoRecuperacao.porHora` agora é ganho ÷ (minutos do plano ÷ 60), com a reavaliação **dentro** de `minutos` (uma só vez). O número antigo ficou com outro nome, `porHoraOportunidade`, e a tela mostra os dois nomeados. `minutosReavaliacao` e `ganhoProvavel` (com faixa) entram no plano |
| ROI do Próximo (matéria e assunto) já pelo custo da intervenção | Já estava (PRs 124 e 125) | Só teste: a cota semanal dobrada não muda o retorno do assunto nem da matéria |
| Ganho provável separado do potencial | Já estava (PR 127) | O plano passou a mostrar potencial, provável com faixa e horas do plano |
| Recuperação sugerida no Hoje sem ele ter registrado nada | **Parcial.** O plano já aparecia na linha do assunto do Próximo, mas só como informação: sem seguir, adiar ou recusar | Três ações no Hoje e na tela Recuperação: **Seguir este plano**, **Adiar 7 dias** (some do Hoje até a data e volta sozinho) e **Recusar** (não volta nem ao registrar questões; "Seguir" reabre). Não cria tarefa nova: a atividade continua dentro da passada que a matéria já tem (sem duplicar), dividida em 5, 10 e 15 min. Recusado não pede tempo na rotina até a prova nem conta na Saúde |
| Reavaliação por inéditas; distinguir bruto, repetidas, inéditas | **Parcial.** As refeitas já saíam da reavaliação, mas a tela não mostrava a diferença | O cartão mostra acerto bruto, quantas foram refeitas ("prática repetida, que não prova aprendizagem nova") e quantas inéditas contam. Nenhum padrão do peso das refeitas foi mudado |
| Tendência de ponta a ponta (importar → incidência → previsão → ganho → ranking → Hoje; desativar, reimportar, retificar) | **Não havia defeito** (PR 126 já testou) | Entra no relatório automatizado (seção 3) |
| Cargo de outra área/especialidade pesando como cargo igual | **Sim.** "Analista Judiciário Área TI" × "Área Administrativa" dividiam 3 de 4 palavras e valiam peso cheio; a especialidade da ficha nem era lida | Cargo só parecido vale **metade** dos 30% do cargo; a especialidade da ficha entra no texto do cargo; o texto da tela diz isso |
| Saúde: "O tempo da rotina cobre o que está pendente" com esforço desconhecido | **Sim** (`tempoAteProva.ts`) | Com leitura parcial: "As pendências com tempo estimado cabem na rotina: X pedidos para Y livres. O esforço total é desconhecido." |
| Saúde → Cobertura: "0 com questões feitas" × 59 do Edital | **Sim** | Duas medidas nomeadas: "À mão: N marcados como vistos…" e "Pelos registros: N com questões no Log, N só estudados, N aprendidos". Sem converter prática em domínio |
| "Incidência fica sólida a partir de 3" | **Sim** (`qualidadeDados.ts`) | "A partir de 3 provas ativas o app começa a estimar a incidência por assunto; é o mínimo para estimar, não prova de solidez: cobertura e representatividade também contam" |
| Nota simulada: agregado ainda com "entre X e Y" | **Sim** (só no índice agregado; o por concurso já tinha sido corrigido) | Cenários em vez de intervalo: sem pontuar no que falta, se render como o medido (suposição) e teto teórico |
| Pontos da prova: "94 questões na prova" | **Sim** | Rótulo "questões no quadro agregado estimado (não é o total oficial de nenhuma prova)" com mais de um concurso, e "questões no quadro estimado" quando o total não é oficial; o aviso manda ver o total de cada concurso em Nota simulada → Por concurso |
| Retificação: contagem do escopo específico além do 239→240 | **Sim** | A linha "População comparada" traz "No escopo TRT 8: 13 → 14 itens. TRT 4: 14 itens, sem mudança", e avisa se o outro concurso mudou. Teste: aplicar no TRT 8 deixa o quadro e os itens do TRT 4 iguais |
| Ajuda da revisão ("escolha os dias") | **Sim**, uma frase na tela Agendadas | Diz que as datas saem do desempenho e da prova, com escolha manual como opção |
| Revisão adaptativa em ambiente isolado | Já testada (PRs 92 e 127) | Nada a mudar |
| Equivalências Tec × edital em lote, dupla atribuição | Já existiam (PRs 103, 127) | Nada a mudar |

Achado extra: a tela Saúde repetia a chave de lista quando duas matérias têm assuntos com o mesmo nome (aviso do React no console). Corrigido.

## 2. Retorno por hora: como ficou

- **Retorno do plano** = ganho potencial ÷ horas do plano. As horas = soma das atividades (análise dos erros, teoria ou diagnóstico, e a reavaliação com questões inéditas, uma vez só). É o que a fila de tempo até a prova usa para ordenar planos.
- **Oportunidade do assunto** = ganho ÷ custo genérico de uma intervenção. É o que ordena os assuntos dentro da matéria e as matérias no dia. Continua como estava.
- Os dois aparecem com nome diferente. Diagnóstico não mostra "retorno": mostra o ganho potencial e a oportunidade do assunto, dizendo que o plano concreto sai depois do diagnóstico.
- Números brutos são testados antes do arredondamento; na tela, retornos abaixo de 0,1 usam três casas para não virar "0,04" por arredondamento.

## 3. Homologação da tendência

Relatório automatizado, com entrada, esperado, obtido, situação e versões dos algoritmos: [`homologacao-tendencia-prioridade.md`](./homologacao-tendencia-prioridade.md), gerado por `src/dominio/homologacaoV3.test.ts` a cada `npm test` (sem data, determinístico). Versões: prioridade-v3, tendencia-v1, incidencia-v2, prompt-provas-v2-anulada-conta, detalhado-v1. São 23 cenários: A↓/B↑, 10/100 × 1/10, ausência não é queda, assunto novo, totais diferentes, backtest sem vazamento, poucas provas, cadeia completa com desativar, reimportação idempotente, especialidade, cota semanal, regra por concurso, retificação por concurso, retorno do plano (6) e recuperação no Hoje (3), e a frase da Saúde.

## 4. O que não foi possível validar

- **Calibração real:** o ganho provável só deixa de ser provisório com 3 planos fechados na conta real; a tendência só é calibrada com provas reais de anos diferentes. Aqui há só fixtures. Três provas são limiar para avaliar, não garantia.
- A tendência age no assunto dentro da matéria; entre matérias o que ordena é o ganho por hora.
- Persistência na nuvem, login e sincronia não foram exercitados. Provas legadas reais e o texto exato da conta do auditor (2,8→7,8) não foram reproduzidos.
- Coortes de evolução por dificuldade e por banca continuam de fora (já constava).

## 5. Telas conferidas no navegador local

Vite local, conta de teste montada de fixture (sem nuvem, sem salvar capturas), a 390 e 1280 px, sem erro no console e sem rolagem horizontal: **Hoje** (linha do plano com Seguir, Adiar 7 dias e Recusar; adiar tira o plano do Hoje), **Recuperação** (Retorno do plano, chips "Adiado até" e "Recusado"), **Saúde** (frase do esforço desconhecido e as duas medidas de cobertura), **Nota simulada** (cenários no índice agregado) e **Pontos da prova** (rótulo do quadro agregado). Não conferidos na tela: a prévia da retificação com a linha do escopo (coberta por teste) e a janela de provas anteriores com o texto novo do cargo.

## 6. Arquivos e rollback

`recuperacao.ts` (retorno, reavaliação, adiar e recusar, bruto × refeitas), `tipos.ts` (`recuperacoesAdiadas`, opcional), `provasAnteriores.ts` (cargo), `central.ts` (escopo), `saude.ts`, `tempoAteProva.ts`, `qualidadeDados.ts`, `tenhoMinutos.ts`, telas `Recuperacao`, `NotaSimulada`, `PontosDaProva`, `Saude`, `Agendadas`, `ImportarAssistente`, componentes `ProximoEstudo`, `MapaDePontos`, `ProvasDaPrevisao`. Testes novos: `homologacaoV3.test.ts` (23). Total do projeto: 748 passam. Sem migração: o campo novo é opcional. Reverter o PR devolve o comportamento anterior sem perda de dados.
