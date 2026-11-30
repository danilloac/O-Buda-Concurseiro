import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { dataCurta, hojeISO } from '../dominio/datas'
import {
  concluida,
  definirErros,
  fecharGiro,
  linhasDoGiro,
  moverNaOrdem,
  oQueFazerAgora,
  resumoDoGiro,
  rotuloStatus,
  somarMinutos,
  type LinhaGiro,
} from '../dominio/giro'
import { desde, fmtPct, totais } from '../dominio/log'
import { Passo } from '../componentes/Minutos'
import { OQueFazer } from '../componentes/OQueFazer'

/** Régua de minutos: faixa até o mínimo, até o ideal e até o máximo, com o feito por cima. */
function Regua({ l }: { l: LinhaGiro }) {
  const { minimo, ideal, maximo } = l.metas
  const topo = Math.max(maximo, l.minutos, 1)
  const pos = (v: number) => `${Math.min(100, (v / topo) * 100)}%`
  const nucleo = Math.min(l.marcacao.nucleo, topo)
  const cauda = Math.min(l.marcacao.cauda, topo - nucleo)
  return (
    <div className="regua" aria-hidden="true">
      <div className="regua-trilho">
        <span className="regua-faixa minimo" style={{ width: pos(minimo) }} />
        <span className="regua-faixa ideal" style={{ left: pos(minimo), width: `calc(${pos(ideal)} - ${pos(minimo)})` }} />
        <span className="regua-faixa extra" style={{ left: pos(ideal), width: `calc(${pos(maximo)} - ${pos(ideal)})` }} />
        <span className="regua-feito nucleo" style={{ width: pos(nucleo) }} />
        <span className="regua-feito cauda" style={{ left: pos(nucleo), width: pos(cauda) }} />
      </div>
      <div className="regua-marcas">
        <span style={{ left: pos(minimo) }}>{minimo}</span>
        <span style={{ left: pos(ideal) }}>{ideal}</span>
        <span style={{ left: pos(maximo) }}>{maximo}</span>
      </div>
    </div>
  )
}

export function Giro() {
  const { estado, atualizar } = useEstado()
  const [editando, setEditando] = useState(false)
  const [confirmar, setConfirmar] = useState(false)
  const linhas = linhasDoGiro(estado)
  const resumo = resumoDoGiro(estado, linhas)
  const urgencias = oQueFazerAgora(estado, linhas, resumo)
  const noLog = totais(desde(estado.log, resumo.inicio))
  const pct = resumo.meta ? Math.min(100, Math.round((resumo.minutos / resumo.meta) * 100)) : 0

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Desde {dataCurta(resumo.inicio)} · 1 giro = 1 semana</div>
          <h1>Giro {resumo.numero}</h1>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="botao secundario" onClick={() => setEditando((v) => !v)} aria-pressed={editando}>
            {editando ? 'Pronto' : 'Reordenar'}
          </button>
          <button className="botao" onClick={() => setConfirmar(true)}>
            Fechar giro
          </button>
        </div>
      </header>

      <div className="grade duas">
        <section className="cartao">
          <div className="barra" aria-label={`${pct}% dos minutos ideais`}>
            <span style={{ width: `${pct}%` }} />
          </div>
          <div className="resumo">
            <div>
              <b>
                {resumo.concluidas}/{resumo.totalMaterias}
              </b>
              <span>matérias concluídas</span>
            </div>
            <div>
              <b>
                {resumo.minutos}/{resumo.meta}
              </b>
              <span>min estudados (ideal)</span>
            </div>
            <div>
              <b>
                {resumo.errosMin}/{resumo.errosMeta}
              </b>
              <span>min de caderno de erros</span>
            </div>
            <div>
              <b>
                {resumo.revisaoMin}/{resumo.revisaoMeta}
              </b>
              <span>min de revisão</span>
            </div>
          </div>
          <div className="linha-erros">
            <div>
              <strong>Caderno de erros da semana</strong>
              <div className="discreto">Todas as matérias juntas, fora da meta de cada uma.</div>
            </div>
            <Passo
              rotulo="caderno de erros"
              valor={resumo.errosMin}
              onDelta={(d) => atualizar((e) => definirErros(e, (e.giro.errosMin ?? 0) + d))}
            />
          </div>
          <p className="discreto" style={{ margin: '10px 0 0' }}>
            Registradas no Log desde o início do giro: {noLog.resolvidas} questões · {fmtPct(noLog.pct)} de acerto
          </p>
          {confirmar && (
            <div className="aviso" role="alertdialog" aria-label="Confirmar fechamento do giro">
              <span>
                {resumo.podeFechar
                  ? `Fechar o Giro ${resumo.numero}? Ele vai para o histórico e os minutos recomeçam.`
                  : `Ainda faltam ${resumo.totalMaterias - resumo.concluidas} matérias no mínimo. Fechar mesmo assim?`}
              </span>
              <span style={{ display: 'flex', gap: 8 }}>
                <button className="botao secundario" onClick={() => setConfirmar(false)}>
                  Cancelar
                </button>
                <button
                  className={resumo.podeFechar ? 'botao' : 'botao perigo'}
                  onClick={() => {
                    atualizar((e) => fecharGiro(e, hojeISO()))
                    setConfirmar(false)
                  }}
                >
                  Fechar giro
                </button>
              </span>
            </div>
          )}
        </section>

        <OQueFazer itens={urgencias} />
      </div>

      <div className="legenda" aria-label="Legenda da régua">
        <span><i style={{ background: 'var(--minimo)' }} />até o mínimo</span>
        <span><i style={{ background: 'var(--ideal)' }} />até o ideal</span>
        <span><i style={{ background: 'var(--extra)' }} />até o máximo</span>
        <span><i style={{ background: 'var(--primaria)' }} />núcleo feito</span>
        <span><i style={{ background: 'var(--cauda)' }} />cauda feita</span>
        <span>minutos de 5 em 5</span>
      </div>

      <div className="materias">
        {linhas.map((l, i) => {
          const ehProxima = resumo.proxima?.id === l.materia.id && l.status === 'a-fazer'
          const m = l.metas
          return (
            <article key={l.materia.id} className={`cartao materia${concluida(l.status) ? ' concluida' : ''}`}>
              <div className="cabeca">
                <span className="ordem">{i + 1}</span>
                <div className="titulo">
                  <h3>{l.materia.nome}</h3>
                  <span className="discreto">
                    {l.nivel} · mín {m.minimo} · ideal {m.ideal} · máx {m.maximo} min
                    {l.materia.temCauda ? ` · núcleo ${m.nucleoIdeal} + cauda ${m.caudaIdeal}` : ' · caderno único'}
                  </span>
                </div>
                {ehProxima ? (
                  <span className="status proxima">Próxima</span>
                ) : (
                  <span className={`status ${l.status}`}>{rotuloStatus(l.status, l.minutos, m)}</span>
                )}
              </div>

              <Regua l={l} />

              <div className="minutos-materia">
                <div className="campo-min">
                  <span>{l.materia.temCauda ? 'Núcleo' : 'Questões'}</span>
                  <Passo
                    rotulo={`${l.materia.temCauda ? 'núcleo' : 'questões'} de ${l.materia.nome}`}
                    valor={l.marcacao.nucleo}
                    max={m.nucleoMax}
                    onDelta={(d) => atualizar((e) => somarMinutos(e, l.materia.id, 'nucleo', d))}
                  />
                </div>
                {l.materia.temCauda && (
                  <div className="campo-min">
                    <span>Cauda</span>
                    <Passo
                      rotulo={`cauda de ${l.materia.nome}`}
                      valor={l.marcacao.cauda}
                      max={m.caudaMax}
                      onDelta={(d) => atualizar((e) => somarMinutos(e, l.materia.id, 'cauda', d))}
                    />
                  </div>
                )}
                {l.naFilaDeRevisao && (
                  <div className="campo-min">
                    <span>Revisão</span>
                    <Passo
                      rotulo={`revisão de ${l.materia.nome}`}
                      valor={l.marcacao.revisao}
                      onDelta={(d) => atualizar((e) => somarMinutos(e, l.materia.id, 'revisao', d))}
                    />
                  </div>
                )}
              </div>

              <div className="rodape-materia">
                <span className="discreto">Revisão espaçada: {l.revisarMateria?.nome ?? '—'}</span>
                {editando ? (
                  <div className="mover">
                    <button aria-label={`Subir ${l.materia.nome}`} disabled={i === 0} onClick={() => atualizar((e) => moverNaOrdem(e, l.materia.id, -1))}>
                      ↑
                    </button>
                    <button
                      aria-label={`Descer ${l.materia.nome}`}
                      disabled={i === linhas.length - 1}
                      onClick={() => atualizar((e) => moverNaOrdem(e, l.materia.id, 1))}
                    >
                      ↓
                    </button>
                  </div>
                ) : (
                  <span className="discreto">
                    {l.minutos} de {m.ideal} min
                  </span>
                )}
              </div>
            </article>
          )
        })}
      </div>

      {estado.historico.length > 0 && (
        <p className="discreto" style={{ marginTop: 18 }}>
          {estado.historico.length} giros fechados. <Link to="/historico">Ver o histórico</Link>
        </p>
      )}
    </>
  )
}
