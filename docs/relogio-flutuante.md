# Relógio flutuante do modo foco

- **Dentro do app:** o relógio minimizado (pílula) agora é arrastável (mouse ou dedo). A posição fica em `buda:pilula-pos:v1` e é reajustada se a janela mudar. Arrastada para fora do canto, a pílula deixa de reservar espaço no fim da tela (`reservaFlutuante.ts` ignora `.pilula-foco.solta`).
- **Fora do app:** botão ⧉ no modo foco abre um Picture-in-Picture (vídeo alimentado por um canvas que desenha o relógio, `flutuarRelogio.ts`). No Android a janela do sistema é pequena e arrastável sobre outros apps.
- **Limites:** o navegador exige um toque para abrir a janela; abrir sozinha ao minimizar só existe no Chrome de computador (auto-PiP 134+ para vídeo com áudio) e não foi usado aqui. Android e iOS (que não oferece essa janela para canvas) dependem do aparelho; não foi testado em aparelho real. O tempo mostrado vem dos carimbos de hora do relógio do foco, então não atrasa com timers congelados; o desenho na janela pode atualizar com atraso se o sistema suspender a página.

## Segundo plano, pausa e fim do tempo
- O desenho da janela e a checagem de fim de foco/pausa são batidas de um **Web Worker** (`buda:tick`), porque o `setInterval` da página é espaçado (e depois quase parado) em segundo plano. O worker não sofre esse espaçamento; o vídeo da janela segue tocando (mudo), o que também mantém a página ativa. Não foi possível confirmar em aparelho real.
- **Pausar/continuar na janela:** os botões de mídia do sistema chamam o mesmo toque de Pausar/Retomar do relógio do estudo (Media Session); se o sistema pausar o vídeo, ele é retomado para o desenho não parar. Onde o navegador ignorar o Media Session, o botão não afeta o relógio.
- **Fim do tempo com a janela aberta:** a batida do worker roda a mesma checagem do app; o aviso do fim vira notificação (a página está em segundo plano) e a janela passa a mostrar "Tempo extra" ou "Pausado".
