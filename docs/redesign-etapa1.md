# Redesign UX/UI, etapa 1: tokens, paletas e Aparência

Origem: `prompt-redesign-ux-ui-buda-concurseiro.md` e o kit de mockups (cinco telas), seção 10, etapa 1. Inventário em `docs/redesign-inventario.md`.

## O que mudou

| Item | Antes | Agora | Arquivos |
| --- | --- | --- | --- |
| Paletas | 4 temas (Azul marinho, Grafite e âmbar sempre escuro, Verde floresta, Terracota) | **4 paletas, cada uma clara e escura**: Azul e Terracota (padrão), Floresta e Dourado, Ametista e Jade, Grafite e Âmbar | `src/estilo.css` (seção 1), `src/componentes/aparencia.ts` |
| Modo | Automático, Claro, Escuro, ignorado no âmbar | Automático, Claro, Escuro **independente da paleta**: 8 combinações explícitas e resolução automática | `Tema.tsx`, `aparencia.ts` |
| Tokens | Cores soltas; marca única | Camada semântica (`:root`: faixas, sucesso, alerta, erro, informação, neutro, séries) + camada de paleta (`[data-paleta]`): superfícies, texto, borda, primária, **ação/acento** (`--acao`, `--sobre-acao`, `--acao-hover/-suave/-tx`), foco, selecionado | `estilo.css` |
| Botões de ação | Cor primária | Cor de **ação** da paleta (terracota, dourado, jade, âmbar), como nos mockups; links, seleção e menu seguem a primária | `estilo.css` (`.botao`, `.fab`) |
| Aparência | Seletor com bolinha de cor | Quatro cartões com **prévia real** (mini cartão com os mesmos tokens, no modo em uso), seleção marcada ("Em uso"), controle separado de modo, **Restaurar padrão**; troca imediata | `Tema.tsx`, `telas/Conta.tsx` |
| Primeira renderização | Script em `index.html` | Mesmo script, agora com a regra nova e migração; `theme-color` da barra por paleta e modo | `index.html` |
| Linha de base do motor | não existia | Snapshot de ordem do Hoje, ganho por hora, incidência, nota e revisões com dados fictícios | `src/dominio/linhaDeBase.test.ts` |

Nenhum arquivo de `src/dominio/` com regra de negócio foi tocado (só o `node-minimo.d.ts` de tipos para os testes lerem arquivos).

## Migração da escolha salva (neste aparelho)

| Estava salvo | Fica |
| --- | --- |
| Nada | Azul e Terracota, Automático |
| Azul marinho | Azul e Terracota, modo preservado |
| Terracota | Azul e Terracota (a ação terracota continua), modo preservado |
| Verde floresta | Floresta e Dourado, modo preservado |
| Grafite e âmbar (era sempre escuro) | Grafite e Âmbar, **Escuro** |

A escolha continua em `localStorage` (`buda:paleta`, `buda:tema`), por aparelho, como antes: o modo automático depende do sistema de cada aparelho, e a nuvem não guarda preferências visuais hoje. Se o Danillo quiser sincronizar a paleta entre aparelhos, é uma etapa à parte (campo opcional no estado, com migração).

## Contraste (calculado, WCAG 2.x)

`src/componentes/contrasteTemas.test.ts` mede 35 pares em cada uma das 8 combinações, direto no `estilo.css`, com alvo de 4,5:1 para texto e 3:1 para foco e ação como controle. Alguns valores do arquivo precisaram de ajuste:

- Dourado do Floresta (claro): `#a87923` dava 3,87:1 com texto branco; ficou `#8f6a1b` (4,95:1).
- `--ideal` (verde do ciclo, claro): texto branco dava 4,29:1; ficou `#2b8252` (4,75:1). Defeito que já existia, achado pelo teste.
- Demais cores de referência do arquivo foram mantidas.

| Paleta e modo | Texto / fundo | Texto secundário / superfície | Primária / fundo | Texto sobre primária | Texto sobre ação | Texto de destaque / destaque suave |
|---|---|---|---|---|---|---|
| Azul e Terracota, claro | 13,25 | 5,43 | 10,37 | 11,48 | 4,99 | 5,28 |
| Azul e Terracota, escuro | 15,24 | 5,74 | 7,33 | 7,47 | 7,43 | 6,92 |
| Floresta e Dourado, claro | 12,02 | 5,71 | 7,16 | 7,90 | 4,95 | 5,32 |
| Floresta e Dourado, escuro | 14,96 | 5,73 | 8,43 | 9,11 | 9,57 | 8,46 |
| Ametista e Jade, claro | 13,11 | 6,27 | 8,30 | 9,05 | 5,47 | 6,27 |
| Ametista e Jade, escuro | 15,22 | 5,75 | 8,24 | 8,81 | 9,21 | 7,80 |
| Grafite e Âmbar, claro | 13,58 | 6,18 | 11,11 | 12,24 | 4,67 | 5,93 |
| Grafite e Âmbar, escuro | 14,99 | 5,46 | 10,74 | 10,74 | 7,96 | 6,83 |


Estados (sucesso, alerta, erro, informação) têm token próprio, independente da marca, e também passam nos pares medidos sobre superfície e fundo de cada paleta.

## Conferido no navegador (build de produção local, Chromium)

Nada foi capturado em imagem, como pede a instrução do projeto. O que foi medido:

- **8 combinações × celular (390 px) e computador (1366 px)**: `data-paleta` e `data-theme` corretos, fundo do `body` igual ao token da paleta, cor de ação certa, `theme-color` da barra certo, sem erro de página, sem rolagem horizontal.
- **Sem flash**: o atributo é gravado ~15 ms depois do início, antes do primeiro paint (~380 ms).
- **Automático**: sem escolha, acompanha o sistema (claro e escuro) e reage quando o sistema muda; com Claro ou Escuro fixo, ignora o sistema.
- **Troca pela tela Conta**: clicar nas quatro paletas e no modo muda tudo na hora; o marcador da janela e o nó da lista continuam os mesmos (a página não reinicia, então filtros, relógio e dados ficam); persiste após recarregar; **Restaurar padrão** volta para Azul e Terracota no Automático.
- **Migração**: azul, terracota, verde e âmbar antigos viram o esperado.
- **Larguras 360, 430, 768 e 1280**: sem rolagem horizontal na tela Conta, com a prévia de cada paleta usando os tokens corretos (fundo e botão).

## Resultados dos testes

`npm test`: 783 passam (75 arquivos), 25 deles novos nesta etapa: 6 da linha de base do motor, 8 de aparência (migração, persistência e script do `index.html`) e 11 de contraste. `npm run build` e `npm run typecheck` sem erros.

## Diferenças entre o arquivo, o kit de mockups e esta entrega (para as etapas 2 a 5)

O kit tem o mesmo prompt e cinco imagens ilustrativas. Pontos que mudam o trabalho seguinte:

1. **Cartão "Próximo estudo"** nos mockups é sólido na cor de marca escura (azul-marinho no Azul e Terracota, verde no Floresta), com o botão em tom claro da ação (terracota claro, dourado). Hoje ele usa degradê (`--prova-1`). Os tokens `--marca-escura` e `--acao` estão prontos; a etapa 2 troca o degradê por cor chapada (o arquivo diz "sem gradientes").
2. **Navegação**: cinco áreas Hoje, Estudar, Desempenho, Estratégia e Configurações (Ajustes no celular). Desktop: item ativo em pílula azul clara no Azul e Terracota e em verde sólido no mockup da Estratégia; usar `--selecionado` e `--primaria` conforme a paleta. Celular: barra de cinco itens com rótulos curtos; o botão Registrar hoje no meio da barra precisa continuar acessível em qualquer área (o mockup não mostra o botão, mas o arquivo pede registro rápido).
3. **Modo foco** (mockup 02): fundo azul-marinho escuro, anel de progresso em terracota claro, botões Pausar (contorno) e Concluir (ação), campo "Objetivo da sessão" e "Anotar onde parei". Hoje o foco tem fundo escuro fixo em CSS com verde; a etapa 3 deve usar os tokens e oferecer o override opcional (modo do foco independente).
4. **Desempenho** (mockup 02): abas 7 dias, 30 dias, Ciclo; cartões Acerto e Domínio; gráfico de linha; "Pontos de atenção" com barras.
5. **Estratégia** (mockup 05): abas Prioridades, Tendências, Provas e editais; filtros de concurso e matéria; três cartões (Incidência, Domínio, Pontos por hora); matriz com quadrantes Manter domínio, Prioridade máxima, Manutenção e Se compensar; lista de assuntos prioritários com botão "Estudar assunto"; tendência de incidência (em alta, em queda). Valores dos mockups são ilustrativos, não entram no código.
6. O mockup do Floresta mostra a logo e o nome com a cor da paleta; hoje a logo segue `--primaria`, então já acompanha.
7. Ícones: o mockup usa traço fino (estilo Lucide); os ícones atuais (`Icones.tsx`) são próprios. Troca de biblioteca fica para a etapa 2, junto com a navegação.
8. **Fora do escopo desta etapa, deixado para as seguintes**: menu em cinco áreas, tela Hoje, foco, Desempenho, Estratégia, busca global, onboarding. O botão de modo do menu lateral e do menu Mais continua alternando Automático, Claro e Escuro.

## Limitações e rollback

- Preferência só neste aparelho (ver acima).
- Degradês dos cartões de prova e cores fixas do foco (verde `#7fe0a8`, roxo do botão) seguem como estavam; a etapa 3 as troca por tokens.
- Rollback: reverter o merge deste PR volta aos quatro temas antigos. Quem já migrou fica com valores novos em `localStorage` (`azul-terracota` etc.); o código antigo os trata como "sem escolha" (azul padrão), sem erro.
