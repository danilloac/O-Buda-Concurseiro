# Varredura de layout: botões cortados, sobrepostos ou cobertos (28/12/2026)

Pedido do Danillo: no celular (Android, tela Ciclo, relógio rodando em outra matéria) o texto de "Voltar ao relógio" e "Já estudei" saía do botão e cobria o vizinho, o relógio flutuante cobria o botão Registrar e as barras do topo e de baixo deixavam o texto de trás aparecer. A varredura da etapa 5 media só a rolagem lateral e não tinha o relógio rodando.

Só visual: `linhaDeBase.test.ts` não foi alterado.

## O que causava

1. **Botões sem quebra de linha.** `.botao` tinha `white-space: nowrap` e, no toque, `.casca button { min-width: 44px }` trocava o `min-width: auto` por 44px. Na linha do Próximo estudo (`flex: 1` com base 0) os botões encolhiam abaixo do próprio texto, e o texto saía para cima do vizinho. Com `justify-content: center` o conteúdo sobra para os dois lados: o ícone de play de "Voltar ao relógio" ia parar na borda esquerda da tela. Era a "pontinha azul solta" da imagem.
2. **Relógio fora da casca.** O relógio minimizado (`.pilula-foco`) é desenhado fora de `.casca`, e as regras `.casca:has(.pilula-foco) …` (Registrar mais alto, espaço no fim da tela) nunca valiam. O botão Registrar ficava debaixo do relógio e o último cartão atrás dos dois.
3. **Barras translúcidas.** Topo e barra de baixo usavam 92% e 94% de opacidade com desfoque.
4. **Tamanhos fixos.** Caixas de 28px para "10", 4 colunas de números, rodapé do assistente a 64px da base e rótulos da barra de baixo que não cabem com fonte maior.

## O que mudou (na base, não tela por tela)

- Bloco "Base anti-corte" no fim de `src/estilo.css`: botões, abas, selos e chips quebram a linha (`white-space: normal`, `overflow-wrap`), `.botao` tem `min-width: min-content`, grupos de botões quebram a linha e cada botão cresce para ocupar o resto.
- `src/componentes/reservaFlutuante.ts` mede a barra de baixo e o relógio e grava `--nav-h` e `--pilula-h`. O Registrar sempre fica acima do relógio e o fim de cada tela reserva `barra + Registrar + relógio`. Funciona com qualquer tamanho de fonte.
- Barra de baixo: se um rótulo não cabe na coluna, ele encolhe até 9,5px; abaixo disso a barra mostra só os ícones (os nomes seguem para leitores de tela).
- Topo e barra de baixo agora têm fundo sólido (`--fundo` e `--superficie`).
- Quadros de números (`.kpis`, `.mc-numeros`) usam colunas em `em`, que crescem com a fonte. Caixas de número e ✓ crescem com o texto. Rodapé do assistente e passos usam as variáveis de espaço.
- Relógio minimizado: nome da matéria em até 2 linhas (o nome inteiro está no `aria-label` e na tela do foco).

## Como rodar

```
npm run verificar:layout                      # rápido: 4 larguras, fontes 100 e 200%, 4 estados, abre folhas e menus
npm run verificar:layout -- --completa        # 8 larguras, 100/130/200%, 10 estados, celular deitado (leva bastante tempo)
npm run verificar:layout -- --rotas=/giro,/ --larguras=320,412 --fontes=130 --estados=foco-rodando
npm run verificar:layout -- --sem-cliques     # só as telas, sem abrir folhas
npm run verificar:layout -- --json=saida.json # lista em JSON
```

Precisa do Chromium do Playwright (`require('playwright')`; em outro lugar, `CHROMIUM_PATH=/caminho/chromium`). Sobe o Vite sozinho na porta 5199 se ele não estiver rodando. Sai com código 1 se achar problema. Não faz parte de `npm test`: abre navegador e leva minutos.

### O que ele confere

| Tipo | Falha quando |
| --- | --- |
| `texto-fora` | o texto passa da caixa do próprio botão, aba, chip ou etiqueta |
| `texto-cortado` | reticências ou `overflow: hidden` escondem o rótulo de algo clicável |
| `sobreposto` | dois elementos clicáveis se cruzam |
| `coberto` | algo (relógio, Registrar, barras, folha) fica por cima de um clicável |
| `rolagem-lateral` / `fora-da-janela` | a página rola para os lados ou um clicável sai da janela |
| `passa-do-cartao` | um botão, campo ou lista de seleção passa da borda do cartão (ou folha) onde está, mesmo sem a página rolar |
| `barra-translucida` | topo ou barra de baixo com fundo que deixa passar o texto de trás |

Cada tela é conferida no topo e no fim da rolagem (é no fim que o relógio e o Registrar não podem cobrir nada). Conteúdo que passa por trás de uma barra no meio da rolagem é normal e não conta.

### Estados e tamanhos

- Larguras: 320, 360, 390, 412, 768, 1024, 1280, 1440 e celular deitado (844 × 360).
- Fonte do sistema a 130% e 200%: o script reescreve os `font-size` em px das folhas de estilo (como o Android faz com o texto).
- Estados (montados com o código do app, em `montarSementes`): `padrao`, `foco-rodando`, `foco-pausado`, `foco-mesma-materia`, `recuperacao`, `dois-concursos`, `plano-em-espera`, `dia-sem-tempo`, `vazio`, `cartoes-novos` e `cartoes-novos-longos` (Baixa energia hoje ligada, duração da prova preenchida e dois simulados, um com resultado oficial: o script confere que "Baixa energia hoje", "Tempo durante a prova" e "Previsto × resultado" aparecem e acusa `cartao-ausente` se não), `nomes-longos` (matéria, assunto, plano e concurso com mais de 100 caracteres) e `ligacoes-longas` (Central > Aproveitar provas, com assuntos e opções de lista de seleção enormes; o script confere que o cartão aparece em `/central?aproveitar=1`).
- Aberturas: depois de cada tela, toca em cada botão (até `--limite`, 18 por tela; 40 com `--completa`; use `--limite=60` nas telas com muitas confirmações, como Planos e Concursos) (um por vez, sem os que apagam ou zeram dados) e confere de novo com a folha, o menu ou a janela aberta.

### Exceção marcada

Um elemento com `data-vl-ignorar` é pulado. Hoje só o nome da matéria no relógio minimizado, que o usuário escolhe, pode ter qualquer tamanho e fica em até 2 linhas.
