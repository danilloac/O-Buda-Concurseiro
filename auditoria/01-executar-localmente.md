# Executar

```bash
npm ci
npm run typecheck          # resultados/typecheck.txt (exit 0)
npm test                   # resultados/testes.txt: 116 arquivos passam, 2 pulados; 1421 testes passam, 3 pulados
npm run build              # resultados/build.txt (exit 0)
npm audit --omit=dev       # 0 vulnerabilidades
npm audit                  # 4 moderadas, só em dependência de build (glob/minimatch via vite-plugin-pwa)
node --experimental-strip-types scripts/auditoria/validar-buda-completo.mjs . sintetico 2026-12-30
node --experimental-strip-types scripts/auditoria/validar-buda-completo.mjs . /caminho/backup.json 2026-12-30   # opcional, só leitura
for s in validar-buda-auditoria validar-buda-segunda-auditoria validar-buda-terceira-auditoria; do
  node --experimental-strip-types scripts/auditoria/$s.mjs . /caminho/backup.json 2026-12-30; done
node --experimental-strip-types scripts/auditoria/validar-sintetico.mjs .
BUDA_BACKUP=/caminho/backup.json BUDA_SAIDA=saida.json npx vitest run src/dominio/fontes/medicaoBackup.test.ts   # backtest P×A
npm run verificar:layout -- --rotas=/fontes --larguras=390,1280 --fontes=100   # varredura de layout automática
```
Códigos de saída: 1 se algum FAIL, 0 se todos passam; SKIPs são listados no fim. Desde a v8 o modo sintético sai com 0 (S05 corrigido). Também: `npm run verificar:bundle`, `node scripts/verificar-layout-por-rota.mjs`, `node scripts/verificar-pwa.mjs`, `node --experimental-strip-types scripts/benchmark-leitor.mjs .`
