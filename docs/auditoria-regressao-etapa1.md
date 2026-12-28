# Auditoria de regressão (28/12/2026), etapa 1: prévia da retificação e retorno por hora

Arquivo de origem: `buda-auditoria-regressao-28-12-2026.md` (auditor sem acesso ao código). Esta etapa cobre só os dois primeiros P0.

## 1. Prévia e recálculo da retificação

**Confirmado, com causa.** Em plano com dois concursos e nenhum quadro preenchido, uma retificação com escopo exclusivo de um concurso (`concursoAlvo`) chamava `salvarQuadro(..., { versaoEdital })` e criava um quadro vazio para ele. Com um quadro existindo, `concursosVivos()` deixa de ser `null` e o ganho passa do modo "quadro único do plano" para o modo "um quadro por concurso" (soma ponderada por importância × urgência). Os pontos de antes e de depois ficam em escalas diferentes: no fixture, 3,0 → 8,0 pts por um único tema novo, sem que nada do edital, das provas ou do desempenho tivesse mudado. No plano inteiro (`concursoAlvo` ausente) o quadro não era criado, e por isso não havia o salto. O PR #121 não reproduziu porque o fixture dele já tinha os dois quadros preenchidos.

**Era gravado, não só mostrado.** `aplicarRetificacao` devolve o estado que a tela salva: o quadro vazio ia junto, e a ordem do Hoje mudava de verdade depois de aplicar.

**Correção.**
- `centralEdital.ts`: a versão do edital só é anotada em quadro que já existe. Quadro só nasce se o texto traz questões ou regras.
- `central.ts` (prévia): a parte de cada matéria passa a ser medida na população inteira de cada lado (antes tirava os assuntos novos do depois, e a matéria que ganhou o item parecia encolher e as outras crescer). Quando a matéria não foi citada e o número de questões dela é estimado pelo nº de itens do edital, a linha diz isso (redistribuição da estimativa, não de incidência).
- Quando uma retificação leva o plano do modo único para o modo por concurso (porque o texto trouxe quadro), a prévia avisa que os pontos de antes e de depois não são comparáveis.

**Não confirmado.** O 2,8 → 7,8 exato do auditor: o fixture daqui dá 3,0 → 8,0 pelo mesmo mecanismo. Mudanças em matérias não citadas no plano inteiro também existiam, e vêm da estimativa de questões por itens (agora explicada na linha).

## 2. Retorno esperado por hora

**Confirmado.** O divisor da matéria era o tempo ideal dela no Ciclo (cota de agenda), sem reavaliação; o do assunto era a fatia dessa cota mais a reavaliação. Resultado: duas bases de custo na mesma tela, e o retorno mudava quando se mudava a cota (horas da semana, nível automático) sem que o custo real mudasse.

**Correção** (`custoIntervencao.ts`, versão do cálculo `prioridade-v3`):
- Custo da intervenção do assunto = uma sessão de teoria (`minPorRevisao`) + as inéditas da reavaliação (10, ou 15 se crítico, × `minPorInedita`). Independe do Ciclo.
- Custo do assunto = a intervenção inteira × min(1, parte do assunto na matéria × 5), piso de 15 min. Assim a matéria custa no máximo 5 intervenções e o mesmo conteúdo fatiado em 5 ou em 14 itens rende o mesmo por hora (testado). Custo da matéria = soma dos assuntos que ainda têm ganho. Sem edital: uma intervenção.
- A cota do Ciclo continua existindo (`cotaDoCiclo`, `horas` do assunto, usada para dimensionar sessões na Matriz), mas não entra mais no retorno por hora.
- Sem divisão por zero: ganho ou custo nulos dão 0.
- Texto "Está sem estudo registrado: voltar a ela evita esquecer" trocado, quando não há estudo, por "Ainda não há estudo registrado nesta matéria: o primeiro contato é o diagnóstico do que você já domina."

**Efeito no Hoje (dados de teste: 7 matérias, 5 vagas, 8 h).**

| | ordem do dia |
|---|---|
| antes (ganho ÷ cota do Ciclo) | M1, M2, M7, M3, M4 |
| depois (ganho ÷ custo da intervenção) | M6, M1, M3, M7, M2 |

A ordem agora segue sobretudo a distância da meta (o ganho) e só pesa o tamanho do edital até 5 intervenções. Os valores absolutos de ponto/h ficam menores; só a ordem e as comparações valem.

**Quadro vazio já gravado.** Quadro que só guarda a versão do edital (deixado por retificações antigas) não conta como preenchido (`quadroPreenchido`) e não liga o cálculo por concurso; nada é apagado. Questões, regras, importância ou conclusão voltam a valer.

**Não feito nesta etapa.** "Ganho provável nesta sessão" calibrado por dados observados (hoje só há ganho potencial e faixa por confiança), e urgência/cobertura como fatores separados no ranking. O custo é estimativa provisória, igual por assunto do mesmo estado.

## Testes
`src/dominio/auditoriaRegressao1.test.ts` (19). Três asserções antigas de `auditoriaPosEtapa3`, `etapa4P1` e `quadroConcurso` mudaram porque conferiam a fórmula antiga.
