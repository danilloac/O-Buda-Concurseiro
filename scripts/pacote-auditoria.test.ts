import { describe, expect, it } from 'vitest'
// @ts-expect-error módulo .mjs sem tipos
import { selecionar } from './pacote-auditoria.mjs'

const b = (s: string) => Buffer.from(s)
describe('pacote de auditoria sem segredos', () => {
  it('inclui código comum e recusa .env, backup, chaves e tokens', () => {
    const arquivos: Record<string, Buffer> = {
      'src/a.ts': b('export const x = 1'),
      '.env.local': b('A=1'),
      'buda-backup-2026-12-29.json': b('{}'),
      'src/chave.ts': b('const k = "' + '-----BEGIN ' + 'PRIVATE KEY-----"'),
      'src/jwt.ts': b('const t = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"'),
      'docs/x.md': b('texto'),
      'src/dados.json': b('{"formato":"buda' + '-backup","dados":{}}'),
      'src/seg.ts': b('const senha = "abcdefghijklmnop1234"'),
    }
    const r = selecionar(Object.keys(arquivos), (n: string) => arquivos[n])
    expect(r.incluidos).toEqual(['src/a.ts', 'docs/x.md'])
    expect(r.recusados.map((x: { arquivo: string }) => x.arquivo).sort()).toEqual(['.env.local', 'buda-backup-2026-12-29.json', 'src/chave.ts', 'src/dados.json', 'src/jwt.ts', 'src/seg.ts'].sort())
  })
})
