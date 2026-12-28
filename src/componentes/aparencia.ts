/**
 * Aparência (redesign, etapa 1): quatro paletas, cada uma clara e escura, e um modo (Automático, Claro, Escuro) independente.
 * Este arquivo não depende de React: o Tema.tsx usa, e src/componentes/aparencia.test.ts confere inclusive o script de index.html,
 * que repete a mesma regra antes da primeira pintura (sem flash).
 */

export type Paleta = 'azul-terracota' | 'floresta-dourado' | 'ametista-jade' | 'grafite-ambar'
export type Tema = 'auto' | 'claro' | 'escuro'

export const PALETA_PADRAO: Paleta = 'azul-terracota'
export const CHAVE_TEMA = 'buda:tema'
export const CHAVE_PALETA = 'buda:paleta'

export const PALETAS: { valor: Paleta; nome: string; descricao: string }[] = [
  { valor: 'azul-terracota', nome: 'Azul e Terracota', descricao: 'Padrão. Azul-marinho firme com ação em terracota' },
  { valor: 'floresta-dourado', nome: 'Floresta e Dourado', descricao: 'Verde profundo com acento dourado' },
  { valor: 'ametista-jade', nome: 'Ametista e Jade', descricao: 'Roxo sóbrio com acento verde-jade' },
  { valor: 'grafite-ambar', nome: 'Grafite e Âmbar', descricao: 'Cinza grafite com acento âmbar' },
]

/** Cor da barra do navegador (meta theme-color): o fundo da paleta em cada modo. */
export const COR_BARRA: Record<Paleta, { claro: string; escuro: string }> = {
  'azul-terracota': { claro: '#f5f3f0', escuro: '#131d2b' },
  'floresta-dourado': { claro: '#f4f4f0', escuro: '#14211c' },
  'ametista-jade': { claro: '#f7f4fa', escuro: '#201828' },
  'grafite-ambar': { claro: '#f4f4f2', escuro: '#17181a' },
}

export const TEMAS: { valor: Tema; nome: string }[] = [
  { valor: 'auto', nome: 'Automático' },
  { valor: 'claro', nome: 'Claro' },
  { valor: 'escuro', nome: 'Escuro' },
]

const ehPaleta = (v: unknown): v is Paleta => PALETAS.some((p) => p.valor === v)

export interface Aparencia {
  paleta: Paleta
  tema: Tema
}

/**
 * Lê o que estava salvo e devolve a escolha válida, migrando os quatro temas antigos (23/12/2026):
 * azul marinho e terracota viram Azul e Terracota (a ação antiga em terracota continua), verde floresta vira Floresta e Dourado,
 * grafite e âmbar vira Grafite e Âmbar. O modo salvo é preservado; o âmbar antigo era sempre escuro, então quem o usava fica em Escuro.
 * Sem nada salvo: Azul e Terracota no Automático.
 */
export function migrarAparencia(paletaSalva: string | null | undefined, temaSalvo: string | null | undefined): Aparencia & { mudou: boolean } {
  const modo: Tema = temaSalvo === 'claro' || temaSalvo === 'escuro' ? temaSalvo : 'auto'
  if (ehPaleta(paletaSalva)) return { paleta: paletaSalva, tema: modo, mudou: false }
  if (paletaSalva === 'ambar') return { paleta: 'grafite-ambar', tema: 'escuro', mudou: true }
  if (paletaSalva === 'verde') return { paleta: 'floresta-dourado', tema: modo, mudou: true }
  // 'azul', 'terracota', ausente ou desconhecido
  return { paleta: PALETA_PADRAO, tema: modo, mudou: paletaSalva != null && paletaSalva !== '' }
}

/** O modo escuro vale quando escolhido, ou no Automático se o sistema estiver escuro. */
export const resolverEscuro = (tema: Tema, sistemaEscuro: boolean): boolean => tema === 'escuro' || (tema === 'auto' && sistemaEscuro)

export function lerAparencia(armazem: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null): Aparencia {
  if (!armazem) return { paleta: PALETA_PADRAO, tema: 'auto' }
  let r: ReturnType<typeof migrarAparencia>
  try {
    r = migrarAparencia(armazem.getItem(CHAVE_PALETA), armazem.getItem(CHAVE_TEMA))
  } catch {
    return { paleta: PALETA_PADRAO, tema: 'auto' }
  }
  if (r.mudou) gravarAparencia(armazem, r)
  return { paleta: r.paleta, tema: r.tema }
}

export function gravarAparencia(armazem: Pick<Storage, 'setItem' | 'removeItem'>, a: Aparencia) {
  try {
    armazem.setItem(CHAVE_PALETA, a.paleta)
    if (a.tema === 'auto') armazem.removeItem(CHAVE_TEMA)
    else armazem.setItem(CHAVE_TEMA, a.tema)
  } catch {
    /* sem armazenamento: só não lembra */
  }
}
