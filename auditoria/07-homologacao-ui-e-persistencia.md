# Homologação de UI, persistência e segurança
| Item | Estado | Evidência / motivo |
|---|---|---|
| Layout automático (rota /fontes, 390 e 1280 px, 100% de fonte, 8 estados, 84 aberturas) | PASS | `resultados/verificar-layout.txt`: 0 problemas. A varredura completa (todas as rotas e larguras) estourou 500 s aqui e NÃO terminou: não homologada. |
| Mobile/desktop, claro/escuro, 4 paletas, teclado, 200% de fonte | NÃO HOMOLOGADO nesta auditoria | só a rota /fontes foi varrida; sem E2E visual por pessoa. Registros anteriores em `docs/redesign-etapa5.md` e `docs/verificar-layout.md` |
| Fluxo ponta a ponta no navegador (importar lote, ativar fonte, ver o Hoje mudar) | NÃO HOMOLOGADO | só domínio (script G01/G02: fontes → pesosNaProva → prioridadesDasMaterias). Sem capturas (regra do projeto) |
| PWA, offline, atualização de cache | NÃO VERIFICADO | build gera `sw.js`; nenhum teste offline executado |
| Sincronia entre aparelhos, concorrência | NÃO HOMOLOGADO | só testes unitários (`sincronia.test.ts`, passam) |
| Supabase: migrations, RLS, dois usuários | NÃO HOMOLOGADO | `scripts/testar-rls.sh` exige projeto de teste autorizado; não rodado |
| Backup: exportar/restaurar/migrar | PARCIAL | `lerBackup`+`migrar` lêem o backup real e as 3 auditorias passam; restauração pela interface não testada |
| Segredos no pacote | PASS com ressalva | teste Z03 varre padrões; `.env.example` só tem nomes. A varredura não prova ausência de segredos de formato desconhecido |
| Dados pessoais | VER A-07 | carga inicial da planilha em `src/dados/` |
| Chamada a IA paga | PASS | Z01/Z02: sem endpoint nem SDK de IA em `src/`, `api/` ou `package.json` |
| Volume | PARCIAL | leitor: 50 000 nós distintos em 330 ms; 6 000 nós em 49 ms. Caminho repetido: lento (A-01). Backup real sem os anos/estratos de árvores |
