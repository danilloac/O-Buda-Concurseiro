# Motor de aprendizagem adaptativa

Documento técnico curto, atualizado a cada etapa. Código novo em `src/dominio/aprendizado/`. Nenhuma IA é chamada: tudo é regra determinística, estatística e dados locais.

## Etapa 1: dados, catálogo e perfil (este PR)

**O que existe**
- `aprendizado/metodos.ts`: catálogo genérico de 58 métodos em 7 famílias, com id estável, formato, técnica, recursos exigidos e duração mínima e sugerida de UMA sessão. Contextos (`exclusivo`, `caminhada`, `academia`, `tarefas`, `passageiro`, `computador`, `outro`) filtram por viabilidade (`cabeNoContexto`): caminhada, academia e tarefas só aceitam áudio. `emParalelo` marca a execução junto de outra atividade, que não se compara a estudo concentrado.
- `aprendizado/perfil.ts`: perfil de aprendizagem da pessoa. Seis estados por método (sem preferência, preferencial, aceito, quero experimentar, não me adapto, indisponível), em escopo global, por matéria ou por tópico; a regra mais específica vence (`estadoDoMetodo`). `podeRecomendarSozinho`: bloqueado e indisponível nunca; "quero experimentar" só com a experimentação ligada. Catálogo editável: métodos próprios (`u-N`), renomear, mudar duração, arquivar (o histórico continua achando o método).
- Questionário de 10 perguntas genéricas, com várias respostas, "outro", "nenhuma" e "não sei". Ele só gera **sugestões**; cada uma é aplicada só se a pessoa marcar. Respostas em conflito (gosta e tem dificuldade do mesmo método) e preferências já salvas ficam desmarcadas.
- Preset de exemplo (`PRESETS`), nome neutro, aplicado só por ação da pessoa, com prévia; por padrão só preenche o que está sem preferência. Nenhum outro arquivo do motor o referencia (teste).
- Exportar e importar só preferências (`buda-preferencias` v1): nada de evidência, registro ou dado do plano. Preferências por matéria ou tópico não são trazidas (os ids são de outro plano).
- `aprendizado/tipos.ts`: modelo de dados das etapas seguintes (protocolo, intervenção, avaliação, resultado, registro da recomendação), todo opcional no estado (`intervencoes?`, `avaliacoes?`).

**Onde o perfil mora.** No cofre (`Cofre.perfil`), ao lado dos planos: é da pessoa, vale para todos os planos, e segue a sincronização, o backup e a restauração. As evidências (etapa 2) ficam em cada plano.

**Migração.** Sem mudar a versão do estado. Documento antigo, sem perfil, ganha um perfil neutro **uma vez** (`desserializar`; o id é fixo e a data vem do plano, então ler de novo dá o mesmo perfil). Campos que faltarem voltam ao neutro. Restaurar um backup sem perfil mantém o perfil atual (`cofreRestaurado`). Dados antigos sem método continuam "método desconhecido": nada é inferido de "aula" nem de "revisão".

**Tela.** Configurações → Perfil de aprendizagem (`/perfil-aprendizagem`).

**Limitações.** O perfil ainda não influencia a recomendação do Hoje (etapa 3 e 4). Não há multiusuário local: o perfil é um por cofre (por conta, quando há login).
