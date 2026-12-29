import { desserializar, serializar, todosOsPlanos, type Cofre } from './planos'
import type { EstadoApp } from './tipos'

// Backup em arquivo: todos os planos (registros, matérias, edital, ajustes) num JSON que a
// pessoa guarda onde quiser e restaura depois, mesmo em outro aparelho.

export const FORMATO_BACKUP = 'buda-backup'

export interface ArquivoBackup {
  formato: typeof FORMATO_BACKUP
  criadoEm: string // ISO
  dados: ReturnType<typeof serializar>
}

export function montarBackup(c: Cofre, agora = new Date()): ArquivoBackup {
  return { formato: FORMATO_BACKUP, criadoEm: agora.toISOString(), dados: serializar(c) }
}

export const nomeDoArquivo = (agora = new Date()) => `buda-backup-${agora.toISOString().slice(0, 10)}.json`

export interface ResumoBackup {
  criadoEm: string
  planos: { nome: string; sessoes: number; questoes: number; materias: number }[]
}

export function resumirCofre(c: Cofre): ResumoBackup['planos'] {
  return todosOsPlanos(c).map((e) => ({
    nome: e.parametros.concurso || 'Plano sem nome',
    sessoes: (e.sessoes ?? []).length,
    questoes: (e.log ?? []).length,
    materias: e.materias.length,
  }))
}

/** `comPerfil`: o arquivo trazia um perfil de aprendizagem. Sem ele (backup antigo), ao restaurar fica o perfil que a pessoa já tem. */
export type LeituraBackup = { ok: true; cofre: Cofre; resumo: ResumoBackup; comPerfil: boolean } | { ok: false; erro: string }

/** Lê o texto de um arquivo de backup; aceita também o documento salvo cru (sem o envelope). */
export function lerBackup(texto: string, migrar: (x: unknown) => EstadoApp): LeituraBackup {
  let bruto: unknown
  try {
    bruto = JSON.parse(texto)
  } catch {
    return { ok: false, erro: 'Este arquivo não é um backup do app (não é um JSON válido).' }
  }
  const envelope = bruto as Partial<ArquivoBackup> | null
  const dados = envelope && envelope.formato === FORMATO_BACKUP ? envelope.dados : bruto
  const d = dados as { materias?: unknown; parametros?: unknown } | null
  if (!d || typeof d !== 'object' || !Array.isArray(d.materias) || !d.parametros || typeof d.parametros !== 'object')
    return { ok: false, erro: 'Este arquivo não parece um backup do app: faltam as matérias e o plano.' }
  try {
    const cofre = desserializar(dados, migrar)
    return { ok: true, cofre, comPerfil: !!(dados as { perfil?: unknown }).perfil, resumo: { criadoEm: envelope?.criadoEm ?? '', planos: resumirCofre(cofre) } }
  } catch {
    return { ok: false, erro: 'Não consegui ler este backup. Ele pode estar incompleto ou ser de outra versão.' }
  }
}

/** Cofre a gravar ao restaurar um backup: o do arquivo, mantendo o perfil de aprendizagem atual quando o arquivo não tinha um. */
export function cofreRestaurado(atual: Cofre, lido: { cofre: Cofre; comPerfil: boolean }): Cofre {
  return lido.comPerfil || !atual.perfil ? lido.cofre : { ...lido.cofre, perfil: atual.perfil }
}
