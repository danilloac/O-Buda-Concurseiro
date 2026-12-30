// Avisos sobre o que uma série consegue (ou não) afirmar. Texto simples, sem inventar o que o filtro não diz.
import type { SerieEstatistica } from './tipos'

export function avisosDaSerie(s: SerieEstatistica): string[] {
  const f = s.filtros
  const a: string[] = []
  if (f.bancas.length > 1) a.push(`A série mistura ${f.bancas.length} bancas (${f.bancas.join(', ')}) sem contagem por banca: não dá para extrair só uma delas daqui.`)
  if (f.orgaos.length > 1 && f.bancas.length <= 1) a.push('A série reúne vários órgãos sem contagem por órgão: não filtra um órgão sozinho.')
  if (f.anuladas === 'excluidas') a.push('Anuladas removidas no filtro: a evidência é restrita (anulada também mostra o interesse da banca).')
  if (f.anuladas === 'desconhecido') a.push('Não se sabe se as anuladas estão incluídas: a evidência fica marcada como restrita e nenhuma anulada é presumida.')
  if (f.amostragem === 'cortada') a.push('Há corte de amostra (por exemplo, por dificuldade): não representa a incidência histórica completa.')
  if (f.escopo === 'restrito') a.push('O filtro restringe as matérias: vale só dentro desse recorte; não estima a composição da prova inteira.')
  return a
}

/** Planilha de acertos/erros colada no lugar da árvore: não é incidência. */
export function pareceDesempenhoPessoal(texto: string): boolean {
  const linhas = texto.split(/\r?\n/).filter((l) => l.trim()).slice(0, 6)
  return linhas.some((l) => /[\t;,]/.test(l) && /\b(acertos?|erros?|resolvidas?|%\s*acerto|aproveitamento)\b/i.test(l))
}
