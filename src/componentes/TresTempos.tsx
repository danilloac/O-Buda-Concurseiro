import type { QualMeta } from '../dominio/giro'

const ROTULO: Record<QualMeta, { curto: string; longo: string }> = {
  minimo: { curto: 'mín', longo: 'mínimo' },
  ideal: { curto: 'ideal', longo: 'ideal' },
  maximo: { curto: 'máx', longo: 'máximo' },
}

const ORDEM: QualMeta[] = ['minimo', 'ideal', 'maximo']

/**
 * Os três tempos de uma matéria (ou de uma parte dela): mínimo · ideal · máximo.
 * Sempre aparecem os três; um deles fica em destaque (o próximo alvo, ou o ideal quando não há progresso).
 */
export function TresTempos({
  faixa,
  destaque = 'ideal',
  fmt = (n: number) => `${n}`,
  unidade = 'min',
  pequeno = false,
  rotulo,
  className = '',
}: {
  faixa: { minimo: number; ideal: number; maximo: number }
  destaque?: QualMeta | null
  fmt?: (n: number) => string
  /** Vai depois do último número ("min"). Vazio quando fmt já traz a unidade. */
  unidade?: string
  pequeno?: boolean
  /** Texto antes dos tempos, ex.: "núcleo" ou "semana". */
  rotulo?: string
  className?: string
}) {
  const leitura = ORDEM.map((q) => `${ROTULO[q].longo} ${fmt(faixa[q])}${unidade ? ' ' + unidade : ''}`).join(', ')
  return (
    <span
      className={`tres-tempos${pequeno ? ' pequeno' : ''}${className ? ' ' + className : ''}`}
      role="img"
      aria-label={`${rotulo ? rotulo + ': ' : ''}${leitura}${destaque ? `. Em destaque: ${ROTULO[destaque].longo}` : ''}`}
    >
      {rotulo && <span className="tt-rotulo">{rotulo}</span>}
      {ORDEM.map((q) => (
        <span key={q} className={`tt tt-${q}${destaque === q ? ' ativo' : ''}`}>
          <small>{ROTULO[q].curto}</small>
          <b>{fmt(faixa[q])}</b>
        </span>
      ))}
      {unidade && <span className="tt-unidade">{unidade}</span>}
    </span>
  )
}
