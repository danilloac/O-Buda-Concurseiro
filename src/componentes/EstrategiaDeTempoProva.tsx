import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { estrategiaDeProva } from '../dominio/estrategiaDeProva'
import { alterarRegras, regrasDe, type BlocoNota } from '../dominio/notaSimulada'
import type { Projecao } from '../dominio/projecaoNota'
import { segundosPorQuestaoReal } from '../dominio/tenhoMinutos'

const NOMES_SITUACAO = { folgado: 'Há folga', justo: 'Cabe, sem sobra', apertado: 'O tempo aperta', 'sem-ritmo': 'Sem ritmo medido' } as const

/** Como distribuir o tempo durante a prova: ordem, minutos por matéria, marcos e o que fazer com questão duvidosa. */
export function EstrategiaDeTempoProva({ blocos, projecao }: { blocos: BlocoNota[]; projecao: Projecao | null }) {
  const { estado, atualizar } = useEstado()
  const regras = regrasDe(estado)
  const [texto, setTexto] = useState(regras.duracaoMin ? String(regras.duracaoMin) : '')
  const est = useMemo(() => {
    const acerto = new Map((projecao?.materias ?? []).filter((m) => m.resolvidas > 0).map((m) => [m.materiaId, m.pct.intermediario]))
    const simulados = estado.simulados.filter((s) => s.tempoMin > 0)
    const qSim = simulados.reduce((t, s) => t + s.linhas.reduce((a, l) => a + l.questoes, 0), 0)
    const minSim = simulados.reduce((t, s) => t + s.tempoMin, 0)
    const segPessoal = qSim >= 20 ? (minSim * 60) / qSim : segundosPorQuestaoReal(estado, hojeDoApp())
    return estrategiaDeProva({
      duracaoMin: regras.duracaoMin ?? null,
      materias: blocos.flatMap((b) => b.linhas.map((l) => ({ materia: l.materia.nome, questoes: Math.round(l.questoes), acerto: acerto.get(l.materia.id) ?? null }))),
      segPessoal,
      anulaErrada: regras.anulaErrada,
    })
  }, [blocos, projecao, estado, regras.duracaoMin, regras.anulaErrada])

  const salvar = () => {
    const v = Math.round(Number(texto.replace(',', '.')))
    atualizar((e) => alterarRegras(e, { duracaoMin: Number.isFinite(v) && v > 0 && v <= 600 ? v : null }))
  }

  return (
    <section className="cartao" id="estrategia-prova" aria-label="Estratégia de tempo na prova">
      <div className="secao-titulo">
        <h2>Tempo durante a prova</h2>
        {!('semDados' in est) && <span className="chip">{NOMES_SITUACAO[est.situacao]}</span>}
      </div>
      <div className="campo">
        <label htmlFor="duracao-prova">Duração da prova (min)</label>
        <input id="duracao-prova" type="text" inputMode="numeric" value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={salvar} placeholder="ex.: 270" />
      </div>
      {'semDados' in est ? (
        <p className="discreto">{est.semDados}</p>
      ) : (
        <>
          <p>
            {est.totalQuestoes} questões em {est.duracaoMin} min: cerca de {est.segMedios} s por questão, com {est.reservaMin} min de reserva para marcar o cartão e revisar.
          </p>
          <ol className="saude-detalhes">
            {est.ordem.map((p) => (
              <li key={p.materia}>
                <b>{p.materia}:</b> {p.questoes} questões em {p.minutos} min ({p.segPorQuestao} s cada){p.acerto !== null ? `, acerto previsto ${Math.round(p.acerto * 100)}%` : ', sem acerto medido'}.
              </li>
            ))}
          </ol>
          <p className="discreto">
            Marcos: {est.marcos.map((m) => `aos ${m.aoMinuto} min, ${m.questoesFeitas} questões`).join('; ')}.
          </p>
          <p>{est.regraDeDuvida}</p>
          {est.frases.map((f) => (
            <p key={f} className="discreto">{f}</p>
          ))}
        </>
      )}
    </section>
  )
}
