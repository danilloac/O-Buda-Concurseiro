import type { Dominio, EstadoDominio as Estado, NivelConfianca } from '../dominio/dominioMateria'

/**
 * Estado de domínio de uma matéria ou assunto: o ÚNICO componente que desenha isto em todas as telas.
 * Os sete estados e os limites vêm do motor (dominioMateria.ts); aqui só se escolhe o texto, o símbolo e o tom.
 * O estado nunca é comunicado só por cor: o rótulo e um símbolo de forma sempre aparecem.
 * Sem questões suficientes ("Não diagnosticado") não há barra nem porcentagem: falta de dado não é 0%.
 */

export const TOM_DO_ESTADO: Record<Estado, 'neutro' | 'critico' | 'atencao' | 'info' | 'sucesso'> = {
  'Não diagnosticado': 'neutro',
  Crítico: 'critico',
  Fraco: 'atencao',
  'Em desenvolvimento': 'info',
  Bom: 'sucesso',
  Dominado: 'sucesso',
  'Em manutenção': 'sucesso',
}

const SIMBOLO: Record<Estado, string> = {
  'Não diagnosticado': '○',
  Crítico: '▲',
  Fraco: '◆',
  'Em desenvolvimento': '◐',
  Bom: '●',
  Dominado: '●',
  'Em manutenção': '●',
}

const pct = (v: number) => `${Math.round(v * 100)}%`
const CONFIANCA: Record<NivelConfianca, string> = { 'sem dados': 'sem dados', baixa: 'confiança baixa', média: 'confiança média', alta: 'confiança alta' }

export type DadosDoDominio = Pick<Dominio, 'estado' | 'estimado' | 'resolvidas'> & Partial<Pick<Dominio, 'observado' | 'confianca' | 'provisorio'>>

/** Texto curto do estado, para listas e tabelas (ex.: "Fraco · 54% em 22 questões"). */
export function textoDoDominio(d: DadosDoDominio): string {
  if (d.estado === 'Não diagnosticado' || d.resolvidas === 0) return d.resolvidas > 0 ? `${d.estado} · ${d.resolvidas} ${d.resolvidas === 1 ? 'questão' : 'questões'}` : `${d.estado} · sem questões`
  return `${d.estado} · ${pct(d.estimado)} estimado em ${d.resolvidas} questões`
}

/**
 * `forma`: "chip" (só o estado), "barra" (estado + barra + amostra) ou "linha" (estado + amostra, sem barra).
 * `meta` desenha o traço da meta de acerto na barra.
 */
export function EstadoDominio({ d, forma = 'linha', meta }: { d: DadosDoDominio; forma?: 'chip' | 'linha' | 'barra'; meta?: number }) {
  const tom = TOM_DO_ESTADO[d.estado]
  const temNumero = d.estado !== 'Não diagnosticado' && d.resolvidas > 0
  const amostra = temNumero
    ? `${pct(d.estimado)} estimado${d.observado != null ? ` (acerto bruto ${pct(d.observado)})` : ''} em ${d.resolvidas} questões${d.confianca ? ` · ${CONFIANCA[d.confianca]}` : ''}${d.provisorio ? ' · provisório' : ''}`
    : d.resolvidas > 0
      ? `${d.resolvidas} ${d.resolvidas === 1 ? 'questão' : 'questões'}: ainda pouco para diagnosticar`
      : 'sem questões registradas'
  const chip = (
    <span className={`estado-dominio ${tom}`} title={amostra}>
      <span aria-hidden="true">{SIMBOLO[d.estado]}</span> {d.estado}
    </span>
  )
  if (forma === 'chip') return chip
  return (
    <span className="dominio-bloco">
      {chip}
      {forma === 'barra' && temNumero && (
        <span className="dominio-trilho" role="img" aria-label={`Domínio estimado de ${pct(d.estimado)}${meta !== undefined ? `, meta ${pct(meta)}` : ''}`}>
          <span className={`dominio-barra ${tom}`} style={{ width: `${Math.round(d.estimado * 100)}%` }} />
          {meta !== undefined && <span className="dominio-meta" style={{ left: `${Math.round(meta * 100)}%` }} />}
        </span>
      )}
      <span className="discreto dominio-amostra">{amostra}</span>
    </span>
  )
}
