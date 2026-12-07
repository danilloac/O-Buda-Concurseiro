import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { dataCurta, hojeISO } from '../dominio/datas'
import {
  concluida,
  faixaDaParte,
  fecharGiro,
  intercalarOrdem,
  linhasDoGiro,
  metaEmDestaque,
  moverNaOrdem,
  oQueFazerAgora,
  ordemIntercalada,
  resumoDoGiro,
  rotuloStatus,
  type LinhaGiro,
} from '../dominio/giro'
import { desde, fmtPct, totais } from '../dominio/log'
import { ajustarNoGiro } from '../dominio/sessoes'
import { Passo } from '../componentes/Minutos'
import { OQueFazer } from '../componentes/OQueFazer'
import { Dica, IntroTela } from '../componentes/Ajuda'
import { useRegistrarSessao } from '../componentes/RegistrarSessao'
import { ProximoEstudo } from '../componentes/ProximoEstudo'
import { RoscaGiro } from '../componentes/Rosca'
import { TresTempos } from '../componentes/TresTempos'
import { IconePlay, IconeSomar } from '../componentes/Icones'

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

type Filtro = 'pendentes' | 'concluidas' | 'todas'

export function Giro() {
  const { estado, atualizar } = useEstado()
  const { abrir, iniciar } = useRegistrarSessao()
  const [editando, setEditando] = useState(false)
  const jaIntercalada = ordemIntercalada(estado).join('|') === estado.giro.ordem.join('|')
  const [confirmar, setConfirmar] = useState(false)
  const [aberta, setAberta] = useState<string | null>(null)
  const linhas = linhasDoGiro(estado)
  const resumo = resumoDoGiro(estado, linhas)
  const urgencias = oQueFazerAgora(estado, linhas, resumo)
  const noLog = totais(desde(estado.log, resumo.inicio))
  const pct = resumo.meta ? Math.min(100, Math.round((resumo.minutos / resumo.meta) * 100)) : 0
  const pendentes = linhas.filter((l) => !concluida(l.status)).length
  const [filtro, setFiltro] = useState<Filtro>(pendentes > 0 ? 'pendentes' : 'todas')
  const filtroEfetivo: Filtro = editando ? 'todas' : filtro
  const visiveis = linhas
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => (filtroEfetivo === 'todas' ? true : filtroEfetivo === 'pendentes' ? !concluida(l.status) : concluida(l.status)))

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">
            Semana desde {dataCurta(resumo.inicio)} <Dica termo="giro" />
          </div>
          <h1>Giro {resumo.numero}</h1>
        </div>
        <button className="botao" onClick={() => setConfirmar(true)}>
          Fechar giro
        </button>
      </header>

      {confirmar && (
        <div className="aviso confirmar-giro" role="alertdialog" aria-label="Confirmar fechamento do giro">
          <span>
            {resumo.podeFechar
              ? `Fechar o Giro ${resumo.numero}? Ele vai para o Histórico e os minutos recomeçam do zero.`
              : `Ainda faltam ${resumo.totalMaterias - resumo.concluidas} matérias no mínimo. Fechar mesmo assim? Ele vai para o Histórico e os minutos recomeçam.`}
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

      <IntroTela id="giro" titulo="Sua semana, matéria por matéria">
        <p>
          Cada matéria tem uma faixa de minutos na semana. Chegou ao <b>mínimo</b>, ela está concluída; o <b>ideal</b> é o alvo. Some os
          minutos pelo botão <b>Registrar</b> ou abrindo a matéria aqui. Quando tudo chegar ao mínimo, feche o giro.
        </p>
      </IntroTela>

      <ProximoEstudo depois={0} />


      <div className="grade duas">
        <section className="cartao">
          <div className="secao-titulo">
            <h2>Progresso da semana</h2>
            <span className="discreto">{pct}% do ideal</span>
          </div>
          <RoscaGiro linhas={linhas} pct={pct} />
          <div className="resumo">
            <div>
              <b>
                {resumo.concluidas}/{resumo.totalMaterias}
              </b>
              <span>matérias no mínimo</span>
            </div>
            <div>
              <b>
                {resumo.minutos}/{resumo.meta}
              </b>
              <span>min de questões (ideal)</span>
            </div>
            <div>
              <b>
                {resumo.revisaoMin}/{resumo.revisaoMeta}
              </b>
              <span>min de revisão</span>
            </div>
            <div>
              <b>
                {resumo.errosMin}/{resumo.errosMeta}
              </b>
              <span>min de caderno de erros</span>
            </div>
          </div>
          <div className="linha-erros">
            <div>
              <strong>
                Caderno de erros <Dica termo="erros" />
              </strong>
              <div className="discreto">Todas as matérias juntas, fora da meta de cada uma.</div>
            </div>
            <Passo
              rotulo="caderno de erros"
              valor={resumo.errosMin}
              onDelta={(d) => atualizar((e) => ajustarNoGiro(e, null, 'erros', d, hojeISO()))}
            />
          </div>
          <p className="discreto" style={{ margin: '10px 0 0' }}>
            No Log desde o início do giro: {noLog.resolvidas} questões · {fmtPct(noLog.pct)} de acerto
          </p>
        </section>

        <OQueFazer itens={urgencias} naGiro />
      </div>

      <div className="barra-materias">
        <div className="segmentado" role="tablist" aria-label="Filtrar matérias">
          {(
            [
              ['pendentes', `Faltando (${pendentes})`],
              ['concluidas', `No mínimo (${resumo.concluidas})`],
              ['todas', `Todas (${linhas.length})`],
            ] as [Filtro, string][]
          ).map(([f, r]) => (
            <button key={f} role="tab" aria-selected={filtroEfetivo === f} disabled={editando} onClick={() => setFiltro(f)}>
              {r}
            </button>
          ))}
        </div>
        <span className="barra-materias-acoes">
          <Dica>
            <strong>Como ler a régua</strong>
            <span className="legenda">
              <span><i style={{ background: 'var(--minimo)' }} />até o mínimo</span>
              <span><i style={{ background: 'var(--ideal)' }} />até o ideal</span>
              <span><i style={{ background: 'var(--extra)' }} />até o máximo</span>
              <span><i style={{ background: 'var(--primaria)' }} />núcleo feito</span>
              <span><i style={{ background: 'var(--cauda)' }} />cauda feita</span>
            </span>
          </Dica>
          <button className="botao secundario pequeno" onClick={() => setEditando((v) => !v)} aria-pressed={editando}>
            {editando ? 'Pronto' : 'Mudar a ordem'}
          </button>
        </span>
      </div>

      {editando && (
        <div className="cartao intercalar">
          <p>
            Como na planilha, a ordem intercala matérias <b>difíceis</b> e <b>fáceis</b> para não juntar duas ou três pesadas seguidas. A cada giro novo ela é
            refeita pelo nível do momento (o acerto muda o nível). Mexa à vontade com as setas: a troca vale até o próximo giro, e quem fica à frente dentro de cada
            grupo continua à frente.
          </p>
          <div className="intercalar-acoes">
            <button
              className="botao pequeno"
              disabled={jaIntercalada}
              onClick={() => atualizar((e) => intercalarOrdem(e))}
            >
              {jaIntercalada ? 'Já está intercalada' : 'Intercalar fáceis e difíceis agora'}
            </button>
            <label className="intercalar-caixa">
              <input
                type="checkbox"
                checked={estado.parametros.intercalarNoGiro !== false}
                onChange={(ev) => atualizar((e) => ({ ...e, parametros: { ...e.parametros, intercalarNoGiro: ev.target.checked } }))}
              />
              Refazer a ordem a cada giro novo
            </label>
          </div>
        </div>
      )}

      {visiveis.length === 0 && (
        <p className="vazio cartao">{filtroEfetivo === 'pendentes' ? 'Todas as matérias chegaram ao mínimo. Bom trabalho!' : 'Nenhuma matéria no mínimo ainda.'}</p>
      )}

      <div className="materias">
        {visiveis.map(({ l, i }) => {
          const ehProxima = resumo.proxima?.id === l.materia.id && l.status === 'a-fazer'
          const m = l.metas
          const expandida = aberta === l.materia.id && !editando
          return (
            <article key={l.materia.id} className={`cartao materia${concluida(l.status) ? ' concluida' : ''}${expandida ? ' expandida' : ''}`}>
              <div className="cabeca">
                <span className="ordem">{i + 1}</span>
                <button
                  type="button"
                  className="titulo"
                  aria-expanded={expandida}
                  onClick={() => setAberta(expandida ? null : l.materia.id)}
                  disabled={editando}
                >
                  <h3>{l.materia.nome}</h3>
                  <span className="linha-tempos">
                    <span className="discreto">{l.minutos} min feitos</span>
                    <TresTempos faixa={m} destaque={metaEmDestaque(l.minutos, m)} pequeno />
                  </span>
                </button>
                {editando ? null : ehProxima ? (
                  <span className="status proxima">Próxima</span>
                ) : (
                  <span className={`status ${l.status}`}>{rotuloStatus(l.status, l.minutos, m)}</span>
                )}
                {editando ? (
                  <div className="mover">
                    <span className={`selo ${l.nivel === 'Facilidade' ? 'bem' : 'atencao'}`} title={l.nivel}>
                      {l.nivel === 'Facilidade' ? 'Fácil' : l.nivel === 'Lei seca' ? 'Lei seca' : 'Difícil'}
                    </span>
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
                  <span className="seta" aria-hidden="true">
                    {expandida ? '▴' : '▾'}
                  </span>
                )}
              </div>

              <Regua l={l} />

              {expandida && (
                <div className="detalhe-materia">
                  <div className="discreto metas-texto linha-tempos">
                    <span>
                      {l.nivel}
                      {l.materia.temCauda ? '' : ' · caderno único'} {l.materia.temCauda ? <Dica termo="nucleo" /> : <Dica termo="metas" />}
                    </span>
                    {l.materia.temCauda && (
                      <>
                        <TresTempos rotulo="núcleo" faixa={faixaDaParte(l, 'nucleo')} destaque={metaEmDestaque(l.marcacao.nucleo, faixaDaParte(l, 'nucleo'))} pequeno />
                        <TresTempos rotulo="cauda" faixa={faixaDaParte(l, 'cauda')} destaque={metaEmDestaque(l.marcacao.cauda, faixaDaParte(l, 'cauda'))} pequeno />
                      </>
                    )}
                  </div>
                  <div className="minutos-materia">
                    <div className="campo-min">
                      <span>{l.materia.temCauda ? 'Núcleo' : 'Questões'}</span>
                      <Passo
                        rotulo={`${l.materia.temCauda ? 'núcleo' : 'questões'} de ${l.materia.nome}`}
                        valor={l.marcacao.nucleo}
                        max={m.nucleoMax}
                        onDelta={(d) => atualizar((e) => ajustarNoGiro(e, l.materia.id, 'nucleo', d, hojeISO()))}
                      />
                    </div>
                    {l.materia.temCauda && (
                      <div className="campo-min">
                        <span>Cauda</span>
                        <Passo
                          rotulo={`cauda de ${l.materia.nome}`}
                          valor={l.marcacao.cauda}
                          max={m.caudaMax}
                          onDelta={(d) => atualizar((e) => ajustarNoGiro(e, l.materia.id, 'cauda', d, hojeISO()))}
                        />
                      </div>
                    )}
                    {(l.naFilaDeRevisao || l.marcacao.revisao > 0) && (
                      <div className="campo-min">
                        <span>Revisão</span>
                        <Passo
                          rotulo={`revisão de ${l.materia.nome}`}
                          valor={l.marcacao.revisao}
                          onDelta={(d) => atualizar((e) => ajustarNoGiro(e, l.materia.id, 'revisao', d, hojeISO()))}
                        />
                      </div>
                    )}
                  </div>
                  <div className="rodape-materia">
                    <span className="discreto">
                      Revisão espaçada: {l.revisarMateria?.nome ?? '—'} <Dica termo="espacada" />
                    </span>
                    <span className="acoes-linha">
                      <button className="botao secundario pequeno" onClick={() => abrir({ alvo: l.materia.id })}>
                        <IconeSomar /> Registrar
                      </button>
                      <button
                        className="botao pequeno"
                        onClick={() => iniciar({ alvo: l.materia.id, minutos: Math.max(15, Math.min(90, l.metas.minimo - l.minutos || 30)) })}
                      >
                        <IconePlay /> Iniciar
                      </button>
                    </span>
                  </div>
                </div>
              )}
            </article>
          )
        })}
      </div>

      {estado.historico.length > 0 && (
        <p className="discreto" style={{ marginTop: 18 }}>
          {estado.historico.length} giros fechados. <Link to="/historico?aba=giros">Ver o histórico</Link>
        </p>
      )}
    </>
  )
}
