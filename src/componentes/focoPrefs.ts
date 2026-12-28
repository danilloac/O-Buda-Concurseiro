// Preferências do modo foco, lembradas neste aparelho. Padrão: seguir a paleta e o modo do app, avisar no fim do tempo
// (na tela e por notificação) e nenhum som.
export type AparenciaFoco = 'seguir' | 'claro' | 'escuro'

export interface PrefsFoco {
  /** 'seguir' usa o modo escolhido no app; claro/escuro valem só dentro do foco, na mesma paleta. */
  aparencia: AparenciaFoco
  /** Avisar quando o tempo da sessão ou do bloco chega ao fim (na tela e, com a tela apagada, por notificação). */
  aviso: boolean
  /** Tocar um bipe junto do aviso. Nunca toca sozinho: começa desligado. */
  som: boolean
}

export const CHAVE_PREFS_FOCO = 'buda:foco-prefs:v1'
export const PREFS_FOCO_PADRAO: PrefsFoco = { aparencia: 'seguir', aviso: true, som: false }

export function lerPrefsFoco(armazem: Pick<Storage, 'getItem'> | null): PrefsFoco {
  try {
    const b = armazem?.getItem(CHAVE_PREFS_FOCO)
    const o = b ? (JSON.parse(b) as Partial<PrefsFoco>) : {}
    return {
      aparencia: o.aparencia === 'claro' || o.aparencia === 'escuro' ? o.aparencia : 'seguir',
      aviso: o.aviso !== false,
      som: o.som === true,
    }
  } catch {
    return { ...PREFS_FOCO_PADRAO }
  }
}

export function gravarPrefsFoco(armazem: Pick<Storage, 'setItem'> | null, p: PrefsFoco) {
  try {
    armazem?.setItem(CHAVE_PREFS_FOCO, JSON.stringify(p))
  } catch {
    /* sem armazenamento: só não lembra */
  }
}
