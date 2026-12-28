# Redesign UX/UI, etapa 2: navegação em cinco áreas e tela Hoje

Origem: `prompt-redesign-ux-ui-buda-concurseiro.md`, seções 3 e 5, e o kit de mockups (telas 01 e 02, Azul e Terracota). Inventário em `docs/redesign-inventario.md`. Nenhuma fórmula, dado ou importação mudou: `src/dominio/linhaDeBase.test.ts` e seu snapshot passam sem alteração.

## Onde foi parar cada tela

Toda rota antiga continua respondendo, com os mesmos parâmetros (`?aba=`, `?ia=1`, `?retificacao=`, `#zerar-questoes`). Só o menu foi reagrupado. As telas da área aparecem como uma faixa de atalhos no alto do conteúdo (em qualquer largura), então todas ficam a um toque.

| Área | Telas (rota) |
| --- | --- |
| **Hoje** | Hoje (`/`), O que pede atenção (`/atencao`, aberta pelo aviso de pendências) |
| **Estudar** | Ciclo (`/giro`), Matérias (`/materias`), Questões (`/registrar`), Revisão (`/revisao`), Erros (`/erros`), Recuperação (`/recuperacao`) |
| **Desempenho** | Painel (`/painel`), Saúde da preparação (`/saude`), Evolução (`/evolucao`), Raio-X (`/raio-x`), Simulados (`/simulados`), Nota simulada (`/nota-simulada`), Histórico (`/historico`) |
| **Estratégia** | Central de Inteligência (`/central`), Edital (`/edital`), Pontos da prova (`/pontos-da-prova`), Matriz de assuntos (`/matriz-assuntos`), **Importar edital e provas** (`/importar`, antes só por link) |
| **Configurações** (Ajustes no celular) | Configuração (`/configuracao`), Concursos (`/concursos`), Planos (`/planos`), Tec × edital (`/equivalencias`), **Planilha do Tec** (`/tec-planilha`, antes só por link), Conta (`/conta`: login, aparência, backup, zerar) |

Dois itens ganharam lugar no menu (Importar e Planilha do Tec); antes só abriam por link de outra tela. Não saiu nada.

Recursos que não são rotas, depois da mudança:

| Recurso | Onde está agora |
| --- | --- |
| Registrar estudo | Lateral (botão com a cor de ação) e, no celular, botão redondo flutuante em qualquer área |
| Anotações, Como usar o app, Modo claro/escuro/automático | Rodapé da lateral; no celular, no menu `⋯` da faixa de cima |
| Seletor de plano | Lateral (com 2+ planos) e menu `⋯` no celular |
| Busca global | Lateral, lupa da faixa de cima no celular, `Ctrl/Cmd+K` ou `/` |
| Organizar tela, modo foco, relógio minimizado, avisos | Iguais |

## Navegação (seção 3)

- **Desktop (≥ 1100 px)**: lateral com as cinco áreas, ícones de traço fino, área ativa em destaque; recolhível (botão no rodapé, escolha lembrada neste aparelho).
- **Tablet largo (900 a 1099 px)**: a lateral vira só ícones (76 px), com nome acessível e dica.
- **Tablet e celular (< 900 px)**: barra de baixo com as cinco áreas (rótulos curtos: Hoje, Estudar, Desempenho, Estratégia, Ajustes), com área segura; faixa de cima com a marca, a busca e o menu `⋯`.
- **Busca global sem IA** (`src/busca.ts`): telas, matérias, assuntos do edital, questões do Log, caderno de erros, revisões (fila e agendadas), concursos e provas anteriores. Sem acento e sem diferenciar maiúsculas; todas as palavras precisam aparecer; o que começa pelo termo vem primeiro. Só lê o que está salvo e leva à tela certa. Não calcula nada do motor.

## Tela Hoje (seção 5)

- Saudação com o primeiro nome (da conta Google, quando entrou), data e chips das provas com a contagem de dias.
- **Próximo estudo** primeiro, em cor chapada (sem degradê), botão Iniciar estudo no tom de ação da paleta (`--acao-no-escuro`, novo token testado em contraste nas 8 combinações). Logo abaixo: assunto, Iniciar, Já estudei, Pular, Outra opção, Adiar. Os detalhes (retomada, etapa, plano de recuperação com Seguir, Adiar 7 dias e Recusar, Parei em, três tempos, Por que esta?, Objetivo e como avaliar) ficam depois dessas ações.
- **Tempo disponível agora**: atalhos 5, 10, 15, 30, 60 min e Outro (campo livre) sempre à vista, usando o mesmo motor do "Tenho X min".
- **Meta de hoje** (anel com a porcentagem) e o que já foi registrado, na lateral.
- **Pendências** (bloco novo): revisões de hoje (com as atrasadas), fila de revisão, assuntos a diagnosticar, planos de recuperação, matérias pedindo atenção e dados que limitam as recomendações, cada uma com a tela que resolve. Só lê o que o motor já calcula; sem nada pendente, diz isso.
- **Trilha de hoje** (com tipos de dia e editar tempos) na faixa principal.
- **Recolhidos** (uma linha com resumo até abrir; a escolha fica neste aparelho): Sua semana, Sequência, Edital visto e Lembretes.
- Computador (conteúdo ≥ 780 px): duas faixas, principal (blocos "inteiros") e lateral (blocos "meia"). Celular: uma coluna na ordem salva.
- **Organizar tela**: continua, com os mesmos ids de bloco. Quem salvou uma ordem a mantém; o bloco novo (Pendências) entra no fim da ordem salva.

## Conflitos entre o mockup e decisões registradas

1. **Meta do dia**: o mockup mostra uma barra horizontal. Mantive o anel com a porcentagem dentro (decisão de 23/12).
2. **Tempo disponível**: o mockup mostra os atalhos à vista; a limpeza de 21/12 os tinha recolhido ("Tenho pouco tempo agora"). Deixei à vista porque o prompt pede microjanela em um toque. Para voltar a recolher, é só trocar o componente `TenhoAgora` em `ProximoEstudo.tsx`.
3. **Contagem das provas**: os cartões grandes saíram do corpo do Hoje e viraram chips no alto, como no mockup. Os cartões de mensagem (pré-edital, véspera, dia da prova, descanso) continuam como "Avisos das provas".
4. **Sua semana e demais blocos secundários** (decisão de 21/12 de que ficavam no Hoje): continuam no Hoje, agora recolhidos.

## Limitações e pendências

- Com a lateral só em ícones (900 a 1099 px) o seletor de plano não aparece; o chip do plano no Hoje leva a `/planos`.
- Filtros e posição de rolagem ao voltar entre telas ficam para a etapa 5 (transversal).
- Os ícones continuam os próprios do app; a troca por uma biblioteca fica para a etapa 5.
- Modo foco (etapa 3), Desempenho, Estratégia e Central (etapa 4) não foram tocados além de onde moram no menu.

## Rollback

Reverter o merge deste PR volta ao menu em três grupos e à tela Hoje anterior. A ordem de blocos salva usa os mesmos ids nos dois lados; o id novo `pendencias` é ignorado pela versão antiga. As escolhas de menu recolhido e de blocos recolhidos ficam só em `localStorage` (`buda:menu-recolhido`, `buda:recolhivel:*`).

## Testes

- `src/navegacao.test.ts`: as 26 rotas antigas continuam mapeadas e em cada área do inventário; cada uma tem seu elemento no `App.tsx`.
- `src/busca.test.ts`: busca por tipo, acento, ranking, limite por grupo, outros planos.
- `src/componentes/catalogo.test.ts`: ids antigos do Hoje preservados, ação principal primeiro, larguras por faixa.
- `contrasteTemas.test.ts`: par novo da ação sobre o cartão escuro, nas 8 combinações.
- Conferido no navegador local (Chromium) em 360, 390, 768, 1000, 1280 e 1440 px, claro e escuro, com dia de 15 min, de 3 h e sem disponibilidade: nenhuma rolagem horizontal, nenhuma sobreposição entre elementos irmãos das regiões novas, botão Iniciar visível sem rolar, rótulos da barra sem corte, botão Registrar sem cobrir o Iniciar; as 26 rotas (com os parâmetros) abrem sem erro de página.
