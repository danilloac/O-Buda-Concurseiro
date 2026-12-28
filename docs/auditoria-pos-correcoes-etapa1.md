# Auditoria pós-correções, etapa 1 (P0 itens 1, 4 e 5)

Origem: `buda-auditoria-pos-correcoes.md`. Quem auditou não viu o código nem tinha provas ativas; cada ponto foi conferido no código e em teste antes de mudar. Valem as decisões do Danillo: anulada CONTA na incidência, o app nunca chama IA, as regras do dia e os nomes do app não foram tocados.

## Item 1: aviso de prova parcial e anuladas

| Achado | Confirmado? | O que foi feito |
| --- | --- | --- |
| "5 de 60 com 1 anulada" manda somar as anuladas | Sim: `possivelmenteSemAnuladas` valia para qualquer soma ≤ total − anuladas e o aviso dizia "a IA deixou as anuladas de fora… some as linhas" | O pedido de conferência só aparece quando a soma é **exatamente** total − anuladas, em tom de coincidência a conferir. Nos demais casos vale o aviso de prova parcial, que lista as causas possíveis e diz que nada é somado nem imputado. Nunca manda somar linhas |
| Registrar versão do prompt e convenção | Não existia | Campos opcionais da prova: `versaoPrompt` (`prompt-provas-v2-anulada-conta/agregado` ou `/detalhado-v1`) e `anuladasNasContagens` (`sim`, `nao`, `nao-sei`). No contrato detalhado a convenção é lida das questões (anulada com código = `sim`). Pergunta "As contagens incluem as anuladas?" ao adicionar e em Gabarito |
| Total, anuladas e classificadas independentes | Já era assim (`coberturaDaProva`) | Mantido e coberto por teste |
| Reprocessar legado sem duplicar | Já era idempotente (`provaJaCadastrada`, reprocesso por prova) | Nada a mudar |
| 2 publicadas/1 anulada/2 classificadas aceita; 4 classificadas e 3 anuladas bloqueadas; duplicata | Já passavam | Conferidos de novo em `auditoriaEtapa1.test.ts` |

Chip da Central: "anuladas talvez fora" virou "conferir anuladas", com explicação neutra e some quando a convenção é declarada.

## Item 4: prévia da retificação

Conferido: o código comparava `parte` e ganho de **todos** os assuntos do depois contra os do antes, e a parte de cada matéria era dividida pelo ganho **total**. Assunto novo (sem prova) entrava com "parte média + domínio sem dados", puxando o ganho total para cima; isso renormalizava a parte de todas as matérias e o motivo saía como "aumento da incidência de <tema>", embora não houvesse evidência. Em fixture (Português com 3 assuntos bem diagnosticados + 1 tema fictício só para o TRT 8, sem provas): ganho 11,1 → 11,3 e linhas de matéria e de assunto com motivo de incidência.

**Não reproduzido:** o número exato 2,8 → 7,8 (depende dos dados da sessão de quem auditou). O mecanismo é o descrito acima.

Agora (`impactoDaAtualizacao`, `src/dominio/central.ts`):
- Linha "População comparada": quantos assuntos antes/depois, quantos em comum, novos e retirados, e se quadro de questões e regras da nota são iguais antes e depois (comparados por conteúdo, sem a versão do edital).
- Partes por matéria e por assunto só comparam os assuntos que existem dos dois lados.
- Matéria sem prova contada: o motivo diz que só a divisão provisória entre itens mudou, não que o assunto cai mais ou menos. "Aumento/queda de incidência" só vale com incidência medida.
- Ganho em três linhas: assuntos que já existiam (mesma população), assuntos novos (rotulado estimativa provisória) e assuntos retirados. O total misturado saiu.
- Assunto novo: "entra com a parte média da matéria e domínio sem dados, previsão provisória, não incidência medida". Nenhuma incidência é inventada.
- Os outros itens preservados e o escopo por concurso seguem como antes.

## Item 5: alertas e "Em dia"

| Achado | Confirmado? | O que foi feito |
| --- | --- | --- |
| Projeção "Em dia" com 59% medido | Sim: só "sem dados" e "baixa" eram provisórias; "média" (50–80%) caía em ok | Novo estado **Parcial**: sem desvio de nota, mas cobertura < 80% ou regras/quadro por conferir (por concurso) viram "Projeção parcial", com os motivos. Problema e atenção continuam valendo antes do parcial |
| Tempo "Em dia" com 206 assuntos sem diagnóstico | Sim: `cabe` → ok | Parcial quando cabe só o estimado e há assuntos sem diagnóstico ou itens sem duração. Separa **estimadas**, **sem duração** (faixa com palpite de 30 min só para eles) e **desconhecidas** (assuntos sem diagnóstico, fora de qualquer faixa). A frase da faixa diz que ela não inclui os sem diagnóstico |
| Revisão "Em dia" com agenda vazia | Sim | Sem nada agendado e com estudo registrado: "Sem agenda de revisões", estado Sem dados, com atalho para agendar. Com revisão futura e nada atrasado continua Em dia |
| Confiança parece probabilidade | Sim (rótulo) | "Confiança geral" virou "Completude dos dados" (com dica: não é a chance de aprovação); na projeção, "Completude dos dados (média)". Os valores internos não mudaram |

Tela Saúde: selo "Parcial" e contagem "N parciais" ao lado de "sem dados" e "em dia"; "pedem ação" continua contando só problema e atenção.

## Arquivos

`src/dominio/provasAnteriores.ts`, `centralProvas.ts`, `central.ts`, `saude.ts`, `tempoAteProva.ts`; telas `ProvasCentral.tsx`, `AdicionarProva.tsx`, `Saude.tsx`. Testes novos em `auditoriaEtapa1.test.ts` (11); `central.test.ts` e `saude.test.ts` ajustados. Total: 632 testes passando, build ok.

## Rollback e limites

Campos novos da prova são opcionais (nada migrado; prova antiga fica `nao-sei`). Reverter o PR volta tudo. Não testado: provas reais da conta, sincronização com a nuvem e o navegador (sem prints, como pedido). Etapas 2 (P0 itens 2 e 3) e 3 (P1) ficam para as próximas tarefas.
