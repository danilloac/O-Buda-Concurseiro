import type { CadernosMateria, EstadoApp, FrenteSessao, Materia } from './tipos'

// Links dos cadernos de questões (núcleo, cauda e caderno de erros). Na fila do
// Hoje, o item da matéria abre o caderno da parte certa em outra aba.

const TEC = 'https://www.tecconcursos.com.br/questoes/cadernos/'

/** Aceita o link inteiro, o endereço sem https:// ou só o número do caderno do Tec. */
export function normalizarLink(texto: string): string {
  const t = texto.trim()
  if (!t) return ''
  if (/^\d{4,}$/.test(t)) return TEC + t
  if (/^https?:\/\//i.test(t)) return t
  if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(t)) return 'https://' + t
  return t
}

/** Só links http(s) abrem; o resto é tratado como vazio. */
export function linkValido(texto: string | undefined): string | undefined {
  const l = normalizarLink(texto ?? '')
  return /^https?:\/\/\S+$/i.test(l) ? l : undefined
}

/** O link da parte da matéria. Sem cauda, o do núcleo vale para a matéria toda. */
export function linkDaParte(m: Materia | undefined, parte: 'nucleo' | 'cauda'): string | undefined {
  if (!m) return undefined
  return linkValido(parte === 'cauda' && m.temCauda ? m.cadernos?.cauda : m.cadernos?.nucleo)
}

/** O caderno que um item da fila abre: núcleo/cauda da matéria ou o caderno de erros. */
export function linkDoItem(e: EstadoApp, x: { frente: FrenteSessao; materiaId?: string | null }): string | undefined {
  if (x.frente === 'erros') return linkValido(e.parametros.linkCadernoErros)
  if (x.frente === 'nucleo' || x.frente === 'cauda') return linkDaParte(e.materias.find((m) => m.id === x.materiaId), x.frente)
  return undefined
}

export function alterarCadernos(e: EstadoApp, materiaId: string, patch: CadernosMateria): EstadoApp {
  const limpa = (v: string | undefined) => (v === undefined ? undefined : normalizarLink(v) || undefined)
  return {
    ...e,
    materias: e.materias.map((m) => {
      if (m.id !== materiaId) return m
      const c: CadernosMateria = { ...m.cadernos }
      if ('nucleo' in patch) c.nucleo = limpa(patch.nucleo)
      if ('cauda' in patch) c.cauda = limpa(patch.cauda)
      if (!c.nucleo) delete c.nucleo
      if (!c.cauda) delete c.cauda
      const { cadernos: _, ...resto } = m
      return Object.keys(c).length ? { ...resto, cadernos: c } : resto
    }),
  }
}

export function alterarLinkErros(e: EstadoApp, texto: string): EstadoApp {
  const l = normalizarLink(texto)
  const { linkCadernoErros: _, ...resto } = e.parametros
  return { ...e, parametros: l ? { ...resto, linkCadernoErros: l } : resto }
}

/** "Abrir caderno do núcleo", "da cauda", "de erros" ou só "Abrir caderno". */
export function rotuloDoLink(e: EstadoApp, x: { frente: FrenteSessao; materiaId?: string | null }): string {
  if (x.frente === 'erros') return 'Abrir caderno de erros'
  const m = e.materias.find((y) => y.id === x.materiaId)
  if (m?.temCauda && x.frente === 'nucleo') return 'Abrir caderno do núcleo'
  if (m?.temCauda && x.frente === 'cauda') return 'Abrir caderno da cauda'
  return 'Abrir caderno'
}
