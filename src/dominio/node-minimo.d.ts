// Só o que o relatório de homologação (homologacaoV3.test.ts) usa do Node: gravar um arquivo de texto na pasta docs.
// Os testes rodam no Node pelo Vitest; o app no navegador não importa estes módulos.
declare module 'node:fs' {
  export function writeFileSync(caminho: string, conteudo: string): void
  export function mkdirSync(caminho: string, opcoes?: { recursive?: boolean }): void
}
declare module 'node:path' {
  export function dirname(caminho: string): string
}
