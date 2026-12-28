import { strFromU8, unzipSync } from 'fflate'
import { abasDoXlsx, lerCsv } from '../dominio/tecPlanilha'

export interface Aba {
  nome: string
  linhas: string[][]
}

/** Texto de um CSV salvo em UTF-8 ou no padrão do Excel no Windows. */
function decodificar(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf)
  } catch {
    return new TextDecoder('windows-1252').decode(buf)
  }
}

/** As abas de um .xlsx, ou o CSV/TSV/TXT como uma aba só. */
export async function lerArquivoComoAbas(f: File): Promise<Aba[]> {
  const buf = await f.arrayBuffer()
  const bytes = new Uint8Array(buf)
  // .xlsx é um zip (começa com "PK").
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const zip = unzipSync(bytes, { filter: (a) => a.name.endsWith('.xml') || a.name.endsWith('.rels') })
    return abasDoXlsx(Object.fromEntries(Object.entries(zip).map(([k, v]) => [k, strFromU8(v)])))
  }
  if (/\.xls$/i.test(f.name)) throw new Error('Arquivo .xls antigo: salve como .xlsx ou .csv e tente de novo.')
  return [{ nome: f.name, linhas: lerCsv(decodificar(buf)) }]
}
