import { describe, expect, it } from 'vitest'
import { linhasDoDocumento } from './pdf'

// Leitura de PDF com o pdf.js real (build legado, que roda no Node), sobre um PDF mínimo montado aqui. Sem arquivo pessoal.
function pdfMinimo(linhas: { x: number; y: number; t: string }[]): Uint8Array {
  const conteudo = `BT /F1 12 Tf ${linhas.map((l) => `1 0 0 1 ${l.x} ${l.y} Tm (${l.t}) Tj`).join(' ')} ET`
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n'
  const posicoes: number[] = []
  objetos.forEach((o, i) => {
    posicoes.push(pdf.length)
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${posicoes.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new TextEncoder().encode(pdf)
}

describe('leitura de PDF (pdfjs-dist 6)', () => {
  it('remonta as linhas pela altura do texto, de cima para baixo e da esquerda para a direita', async () => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const dados = pdfMinimo([
      { x: 200, y: 700, t: 'Direito' },
      { x: 50, y: 700, t: 'Questao 1' },
      { x: 50, y: 650, t: 'Segunda linha' },
    ])
    const tarefa = pdfjs.getDocument({ data: dados, useWorkerFetch: false })
    const paginas = await linhasDoDocumento(await tarefa.promise)
    await tarefa.destroy()
    expect(paginas).toEqual([['Questao 1 Direito', 'Segunda linha']])
  })
})
