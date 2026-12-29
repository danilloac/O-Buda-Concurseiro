// Texto de um PDF, lido no próprio navegador (pdf.js carregado só quando precisa).
// Devolve as linhas de cada página, remontadas pela altura do texto.

export async function linhasDoPdf(arquivo: File, aoAvancar?: (pagina: number, total: number) => void): Promise<string[][]> {
  const pdfjs = await import('pdfjs-dist')
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) })
  try {
    const doc = await tarefa.promise
    return await linhasDoDocumento(doc, aoAvancar)
  } finally {
    await tarefa.destroy()
  }
}

/** Só o que o app precisa do documento do pdf.js (separado para testar a leitura sem navegador). */
export interface DocumentoPdf {
  numPages: number
  getPage(n: number): Promise<{ getTextContent(): Promise<{ items: unknown[] }> }>
}

export async function linhasDoDocumento(doc: DocumentoPdf, aoAvancar?: (pagina: number, total: number) => void): Promise<string[][]> {
  const paginas: string[][] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const pagina = await doc.getPage(p)
    const conteudo = await pagina.getTextContent()
    const pedacos: { x: number; y: number; t: string }[] = []
    for (const bruto of conteudo.items) {
      const item = bruto as { str?: string; transform?: number[] }
      if (typeof item.str !== 'string' || !item.str.trim() || !item.transform) continue
      pedacos.push({ x: item.transform[4], y: item.transform[5], t: item.str })
    }
    // Agrupa por linha (mesma altura, com folga de 2 pontos), de cima para baixo.
    pedacos.sort((a, b) => b.y - a.y || a.x - b.x)
    const linhas: { y: number; partes: { x: number; t: string }[] }[] = []
    for (const pc of pedacos) {
      const linha = linhas.find((l) => Math.abs(l.y - pc.y) <= 2)
      if (linha) linha.partes.push(pc)
      else linhas.push({ y: pc.y, partes: [pc] })
    }
    paginas.push(
      linhas.map((l) =>
        l.partes
          .sort((a, b) => a.x - b.x)
          .map((x) => x.t)
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim(),
      ),
    )
    aoAvancar?.(p, doc.numPages)
  }
  return paginas
}
