import { useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { fmtMin, NOME_FRENTE, tempoNoPeriodo, type Periodo } from '../dominio/evolucao'
import { GraficoColunas, type Ponto } from './Graficos'

const PERIODOS: { id: Periodo; nome: string }[] = [
  { id: 7, nome: '7 dias' },
  { id: 30, nome: '30 dias' },
  { id: 90, nome: '90 dias' },
  { id: 'tudo', nome: 'Tudo' },
]
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

/** Painel: tempo de estudo no período (sessões), constância, por matéria, por frente e por semana. */
export function TempoPeriodo() {
  const { estado } = useEstado()
  const [periodo, setPeriodo] = useState<Periodo>(30)
  const hoje = hojeDoApp()
  const t = tempoNoPeriodo(estado, hoje, periodo)
  const maxMat = Math.max(1, ...t.porMateria.map((x) => x.minutos))
  const semanas: Ponto[] = t.semanas.map((s) => ({
    rotulo: dm(s.inicio),
    valor: Math.round((s.minutos / 60) * 10) / 10,
    dica: (
      <>
        <b>Semana de {dm(s.inicio)}</b>
        <br />
        {fmtMin(s.minutos)}
      </>
    ),
  }))
  const semSessoes = (estado.sessoes ?? []).length === 0

  return (
    <section className="cartao tempo-periodo">
      <div className="secao-titulo">
        <h2>Tempo de estudo</h2>
        <div className="segmentado mini periodos" role="radiogroup" aria-label="Período">
          {PERIODOS.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={periodo === p.id} onClick={() => setPeriodo(p.id)}>
              {p.nome}
            </button>
          ))}
        </div>
      </div>
      <p className="discreto subtitulo">
        {dm(t.inicio)} a {dm(hoje)}. O tempo vem das sessões registradas; a constância também conta os dias com questões no Log.
      </p>

      <div className="kpis quatro">
        <div className="kpi">
          <span className="kpi-rotulo">Tempo</span>
          <b>{fmtMin(t.minutos)}</b>
          <span className="discreto">em sessões</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Por dia estudado</span>
          <b>{t.mediaPorDiaEstudado ? fmtMin(t.mediaPorDiaEstudado) : '—'}</b>
          <span className="discreto">média</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Constância</span>
          <b>{Math.round(t.constancia * 100)}%</b>
          <span className="discreto">
            {t.diasEstudados} de {t.dias} dias
          </span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Dias falhados</span>
          <b>{t.dias - t.diasEstudados}</b>
          <span className="discreto">abaixo de {estado.parametros.minConstancia ?? 20} min</span>
        </div>
      </div>

      {semSessoes ? (
        <p className="vazio">As horas por matéria e por frente aparecem conforme você registra estudos (pelo Registrar ou pelo modo foco).</p>
      ) : (
        <div className="grade graficos tempo-grade">
          <div>
            <h3 className="mini-titulo">Horas por matéria</h3>
            {t.porMateria.length === 0 ? (
              <p className="vazio">Nada no período.</p>
            ) : (
              <ul className="barras-tempo">
                {t.porMateria.map((x) => (
                  <li key={x.materiaId ?? 'erros'}>
                    <span className="bt-nome">{x.nome}</span>
                    <span className="bt-trilho" aria-hidden="true">
                      <span style={{ width: `${(x.minutos / maxMat) * 100}%` }} />
                    </span>
                    <span className="bt-valor">{fmtMin(x.minutos)}</span>
                  </li>
                ))}
              </ul>
            )}
            {t.porFrente.length > 0 && (
              <>
                <h3 className="mini-titulo">Por frente</h3>
                <div className="frentes" role="img" aria-label={t.porFrente.map((f) => `${NOME_FRENTE[f.frente]} ${fmtMin(f.minutos)}`).join(', ')}>
                  {t.porFrente.map((f) => (
                    <span key={f.frente} className={`frente ${f.frente}`} style={{ flexGrow: f.minutos }} title={`${NOME_FRENTE[f.frente]}: ${fmtMin(f.minutos)}`} />
                  ))}
                </div>
                <ul className="frentes-legenda">
                  {t.porFrente.map((f) => (
                    <li key={f.frente}>
                      <span className={`sessao-ponto ${f.frente}`} aria-hidden="true" /> {NOME_FRENTE[f.frente]} · {fmtMin(f.minutos)} ({Math.round((f.minutos / t.minutos) * 100)}%)
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div>
            <h3 className="mini-titulo">Ritmo semanal (horas)</h3>
            <GraficoColunas pontos={semanas} formato={(v) => `${String(v).replace('.', ',')}h`} rotuloEixo="Horas de estudo por semana" altura={180} />
          </div>
        </div>
      )}
    </section>
  )
}
