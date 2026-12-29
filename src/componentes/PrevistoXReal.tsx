import { useMemo } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { analisePosProva } from '../dominio/posProva'
import { projetarNota } from '../dominio/projecaoNota'
import type { Simulado } from '../dominio/tipos'

const pc = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`)

/** Compara a projeção do app (cenário intermediário de hoje) com o resultado de um simulado ou da prova, matéria a matéria. */
export function PrevistoXReal({ simulado }: { simulado: Simulado }) {
  const { estado } = useEstado()
  const analise = useMemo(() => {
    const proj = projetarNota(estado, hojeDoApp())
    if (!proj) return null
    const nome = (id: string) => estado.materias.find((m) => m.id === id)?.nome ?? id
    const real = simulado.linhas.filter((l) => l.questoes > 0).map((l) => ({ materia: nome(l.materiaId), acertos: l.certas, questoes: l.questoes }))
    const previsto = proj.materias.filter((m) => m.resolvidas > 0).map((m) => ({ materia: m.nome, previsto: m.pct.intermediario, questoes: real.find((r) => r.materia === m.nome)?.questoes ?? 0 }))
    return analisePosProva(previsto, real)
  }, [estado, simulado])
  if (!analise || !analise.linhas.some((l) => l.erro !== null)) return null
  return (
    <section className="cartao" style={{ marginTop: 14 }} aria-label="Previsto e resultado">
      <div className="secao-titulo">
        <h2>Previsto × resultado: {simulado.nome || 'Simulado'}</h2>
      </div>
      <ul className="saude-detalhes">
        {analise.linhas.map((l) => (
          <li key={l.materia}>
            <b>{l.materia}:</b> previsto {pc(l.previsto)}, real {pc(l.real)}
            {l.situacao === 'foi-pior' && ' (abaixo do previsto)'}
            {l.situacao === 'foi-melhor' && ' (acima do previsto)'}
          </li>
        ))}
      </ul>
      {analise.frases.map((f) => (
        <p key={f} className="discreto">{f}</p>
      ))}
      <p className="discreto">A previsão usa os dados de hoje, não os de antes do simulado. Serve de calibração, não muda a incidência.</p>
    </section>
  )
}
