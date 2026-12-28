// Só o que os testes usam do Node: gravar um arquivo na pasta docs (homologacaoV3.test.ts) e ler o estilo.css e o index.html (src/componentes/*.test.ts).
// Os testes rodam no Node pelo Vitest; o app no navegador não importa estes módulos.
declare module 'node:fs' {
  export function readFileSync(caminho: string | URL, codificacao: string): string
  export function writeFileSync(caminho: string, conteudo: string): void
  export function mkdirSync(caminho: string, opcoes?: { recursive?: boolean }): void
}
declare module 'node:path' {
  export function dirname(caminho: string): string
}
