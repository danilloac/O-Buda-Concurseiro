import type { EstadoApp, ParouEm } from './tipos'

// "Parei em": uma frase curta por matéria para saber onde retomar (ex.: "Cap. 3, art. 54").

export const MAX_PAREI_EM = 140

export function pareiEmDe(e: EstadoApp, materiaId: string | undefined): ParouEm | null {
  if (!materiaId) return null
  const p = e.pareiEm?.[materiaId]
  return p && p.texto.trim() ? p : null
}

/** Grava (ou, com texto vazio, apaga) o "Parei em" da matéria. */
export function definirPareiEm(e: EstadoApp, materiaId: string, texto: string, hoje: string): EstadoApp {
  const t = texto.replace(/\s+/g, ' ').trim().slice(0, MAX_PAREI_EM)
  const atual = e.pareiEm ?? {}
  if (!t) {
    if (!(materiaId in atual)) return e
    const { [materiaId]: _fora, ...resto } = atual
    return { ...e, pareiEm: Object.keys(resto).length ? resto : undefined }
  }
  if (atual[materiaId]?.texto === t) return e
  return { ...e, pareiEm: { ...atual, [materiaId]: { texto: t, em: hoje } } }
}
