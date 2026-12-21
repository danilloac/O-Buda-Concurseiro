import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { dataPorExtenso, hojeISO } from '../dominio/datas'
import { cartoesDasProvas } from '../dominio/cartaoProva'
import { horasDoDia, linhasDoGiro, metaEmDestaque, planoDoDia, resumoDoGiro } from '../dominio/giro'
import { TresTempos } from '../componentes/TresTempos'
import { doDia, fmtPct, totais } from '../dominio/log'
import { Anel } from '../componentes/Anel'
import { Dica } from '../componentes/Ajuda'
import { useRegistrarSessao } from '../componentes/RegistrarSessao'
import { ProximoEstudo } from '../componentes/ProximoEstudo'
import { AtencaoMaterias } from '../componentes/AtencaoMaterias'
import { AvisoEdital, NumerosDoTopo, SemanaEmDias } from '../componentes/Ritmo'
import { IconeAbrir, IconeSomar } from '../componentes/Icones'
import { linkDaParte, linkValido } from '../dominio/cadernos'
import type { Materia } from '../dominio/tipos'
import { ListaQuestoes, ListaSessoes } from '../componentes/ListaSessoes'
import { fmtMin } from '../dominio/evolucao'
import { detalheDaRevisao, feitoHoje, revisoesDeHoje, textoDoCaderno } from '../dominio/blocosDoDia'

/** Atalhos para abrir o caderno do núcleo e da cauda da matéria em outra aba. */
function LinksDoPlano({ materia, nucleo, cauda }: { materia: Materia; nucleo: boolean; cauda: boolean }) {
  const ln = nucleo ? linkDaParte(materia, 'nucleo') : undefined
  const lc = cauda && materia.temCauda ? linkDaParte(materia, 'cauda') : undefined
  if (!ln && !lc) return null
  return (
    <span className="plano-links">
      {ln && (
        <a href={ln} target="_blank" rel="noopener noreferrer" title={`Abrir o caderno ${materia.temCauda ? 'do núcleo ' : ''}de ${materia.nome}`}>
          <IconeAbrir /> {materia.temCauda ? 'Núcleo' : 'Caderno'}
        </a>
      )}
      {lc && (
        <a href={lc} target="_blank" rel="noopener noreferrer" title={`Abrir o caderno da cauda de ${materia.nome}`}>
          <IconeAbrir /> Cauda
        </a>
      )}
    </span>
  )
}

/** O que já foi registrado hoje, com toque para corrigir ou apagar. */
function RegistradoHoje({ hoje }: { hoje: string }) {
  const { estado } = useEstado()
  const sessoes = (estado.sessoes ?? []).filter((s) => s.data === hoje)
  // Questões lançadas à mão hoje. As do Tec (leitura ou planilha) viram um item só: são centenas
  // de linhas e se corrigem na tela Questões.
  const doDiaLog = estado.log.filter((l) => l.data === hoje)
  const questoes = doDiaLog.filter((l) => !l.obs.startsWith('Tec'))
  const tec = doDiaLog.filter((l) => l.obs.startsWith('Tec'))
  const tecTotais = totais(tec)
  if (!sessoes.length && !questoes.length && !tec.length) return null
  return (
    <section className="cartao registrado-hoje">
      <div className="secao-titulo">
        <h2>Registrado hoje</h2>
        <span className="discreto">{fmtMin(sessoes.reduce((a, s) => a + s.minutos, 0))} · toque para corrigir</span>
      </div>
      {sessoes.length > 0 && <ListaSessoes sessoes={[...sessoes].reverse()} />}
      {questoes.length > 0 && (
        <div style={{ marginTop: sessoes.length ? 8 : 0 }}>
          <ListaQuestoes linhas={[...questoes].reverse()} />
        </div>
      )}
      {tec.length > 0 && (
        <ul className="sessoes" style={{ marginTop: sessoes.length || questoes.length ? 8 : 0 }}>
          <li>
            <Link className="sessao" to="/registrar">
              <span className="sessao-ponto questoes" aria-hidden="true" />
              <span className="sessao-txt">
                <b>Importação do Tec</b>
                <small>
                  {tecTotais.resolvidas} questões em {new Set(tec.map((l) => `${l.materiaId}|${l.topico}`)).size} tópicos de{' '}
                  {new Set(tec.map((l) => l.materiaId)).size} matérias
                </small>
              </span>
              <span className="sessao-min">{fmtPct(tecTotais.pct)}</span>
              <span className="sessao-editar" aria-hidden="true">
                Ver
              </span>
            </Link>
          </li>
        </ul>
      )}
      <Link className="link-discreto" to="/historico" style={{ display: 'inline-block', marginTop: 10 }}>
        Ver e corrigir dias anteriores
      </Link>
    </section>
  )
}

const ATALHOS = [1, 2, 3, 4, 5]
const CHAVE_PLANO_ABERTO = 'buda:hoje-plano-aberto'
const DIAS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']

function saudacao(h = new Date().getHours()) {
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

const fmtHoras = (h: number) => (Number.isInteger(h) ? `${h}h` : `${String(h).replace('.', ',')}h`)

export function Hoje() {
  const { estado, atualizar, cofre } = useEstado()
  const { abrir } = useRegistrarSessao()
  const hoje = hojeISO()
  const cartoes = cartoesDasProvas(estado.provas, hoje, estado.parametros.concurso)
  const daRotina = horasDoDia(estado.parametros, hoje)
  const ajustado = estado.horasHoje?.data === hoje
  const horas = ajustado ? estado.horasHoje!.horas : daRotina
  const linhas = linhasDoGiro(estado)
  const porId = new Map(linhas.map((l) => [l.materia.id, l]))
  const resumo = resumoDoGiro(estado, linhas)
  const plano = planoDoDia(estado, horas, linhas, 0, feitoHoje(estado.sessoes, hoje))
  const linkErros = linkValido(estado.parametros.linkCadernoErros)
  const fase = plano.fase
  const [a, mes, d] = hoje.split('-').map(Number)
  const diaSemana = DIAS[(new Date(Date.UTC(a, mes - 1, d)).getUTCDay() + 6) % 7]
  const logHoje = totais(doDia(estado.log, hoje))
  const revHoje = revisoesDeHoje(estado, plano.revisao, hoje)
  const revisaoAlvo = revHoje.itens[0]?.materiaId

  const [planoAberto, setPlanoAberto] = useState(() => {
    try {
      return localStorage.getItem(CHAVE_PLANO_ABERTO) === '1'
    } catch {
      return false
    }
  })
  const alternarPlano = () => {
    const novo = !planoAberto
    setPlanoAberto(novo)
    try {
      localStorage.setItem(CHAVE_PLANO_ABERTO, novo ? '1' : '0')
    } catch {
      /* ignora */
    }
  }

  const definirHoras = (h: number) => atualizar((e) => ({ ...e, horasHoje: { data: hoje, horas: Math.min(16, Math.max(0, h)) } }))

  const alternarLembrete = (id: string) => atualizar((e) => ({ ...e, lembretes: e.lembretes.map((l) => (l.id === id ? { ...l, feito: !l.feito } : l)) }))

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre data">{dataPorExtenso()}</div>
          <h1>{saudacao()}! Bora girar.</h1>
        </div>
        <span className="topo-chips">
          {cofre.outros.length > 0 && (
            <Link className="chip" to="/planos" title="Trocar de plano">
              {estado.parametros.concurso}
            </Link>
          )}
          <span className="chip primaria">
            Giro {resumo.numero} <Dica termo="giro" />
          </span>
        </span>
      </header>

      {cartoes.length > 0 && (
        <div className="provas-bloco" aria-label="Suas provas">
          {cartoes.some((c) => c.fase === 'contagem') && (
            <section className="provas" style={{ order: 1 }}>
              {cartoes
                .filter((c) => c.fase === 'contagem')
                .map((c) => (
                  <div className="prova" key={c.id} title={c.sub}>
                    <div className="nome">{c.nome}</div>
                    <div className="dias">
                      {c.dias}
                      <small>dias</small>
                    </div>
                    <div className="sem">{c.sub}</div>
                  </div>
                ))}
            </section>
          )}
          {cartoes
            .filter((c) => c.fase !== 'contagem')
            .map((c) => (
              <div className={`prova mensagem fase-${c.fase}`} key={c.id} style={{ order: c.fase === 'pre-edital' ? 2 : 0 }}>
                <div className="nome">
                  {c.nome} <span className="fase">{c.sub}</span>
                </div>
                <div className="titulo-msg">{c.titulo}</div>
                <p className="texto-msg">{c.mensagem}</p>
                {c.fase === 'pre-edital' && c.id === 'pre-edital' && (
                  <Link className="acao-msg" to="/configuracao">
                    Saiu o edital? Marque a data da prova
                  </Link>
                )}
              </div>
            ))}
        </div>
      )}

      <ProximoEstudo depois={2} />

      <NumerosDoTopo hoje={hoje} metaMin={horas * 60} />
      <AvisoEdital hoje={hoje} />

      <div className="grade duas">
        <div className="coluna">
          <section className={`cartao plano-dia${planoAberto ? '' : ' recolhido'}`}>
            <button type="button" className="secao-titulo plano-cabeca" aria-expanded={planoAberto} onClick={alternarPlano}>
              <span>
                <h2>Seu plano para hoje</h2>
                <span className="discreto plano-resumo">
                  {fmtHoras(horas)} · inéditas {plano.ineditas} min · erros {plano.erros} min · revisão {plano.revisao} min
                </span>
              </span>
              <span className="link-discreto">{planoAberto ? 'Recolher ▴' : 'Ver e ajustar ▾'}</span>
            </button>
            {planoAberto && (
              <>
                <div className="horas">
                  <span className="horas-rotulo">Tempo disponível</span>
                  <div className="passo">
                    <button aria-label="Menos meia hora" onClick={() => definirHoras(horas - 0.5)}>
                      −
                    </button>
                    <output aria-live="polite">{fmtHoras(horas)}</output>
                    <button aria-label="Mais meia hora" onClick={() => definirHoras(horas + 0.5)}>
                      +
                    </button>
                  </div>
                  <div className="atalhos" aria-label="Atalhos de horas">
                    {ATALHOS.map((h) => (
                      <button key={h} className={h === horas ? 'ativo' : ''} onClick={() => definirHoras(h)}>
                        {h}h
                      </button>
                    ))}
                  </div>
                </div>
                <p className="discreto" style={{ margin: '8px 0 0' }}>
                  {ajustado
                    ? `Ajustado só para hoje. Sua rotina de ${diaSemana} é ${fmtHoras(daRotina)}.`
                    : `Puxado da sua rotina de ${diaSemana}. Mudar aqui vale só para hoje.`}{' '}
                  O tempo é dividido em 3 frentes <Dica termo="divisao" />
                </p>

                <ol className="plano" aria-label="Plano de hoje">
                  <li>
                    <span className="passo-n ineditas" aria-hidden="true">
                      1
                    </span>
                    <div className="plano-corpo">
                      <div className="plano-linha">
                        <h3>Questões inéditas</h3>
                        <span className="num">{plano.ineditas} min</span>
                      </div>
                      {plano.materias.length > 0 ? (
                        <>
                          <div className="detalhe">
                            {fase === 'minimo'
                              ? plano.passada
                                ? `Em passadas curtas de ${plano.passada} min, voltando às matérias até fechar o mínimo. Toque numa matéria quando terminar a passada.`
                                : 'Na ordem do giro. Toque numa matéria quando terminar o bloco.'
                              : `Todos os ${fase === 'ideal' ? 'mínimos' : 'ideais'} batidos: rumo ao ${fase === 'ideal' ? 'ideal' : 'máximo'}, as matérias mais difíceis primeiro. Toque numa matéria quando terminar o bloco.`}
                          </div>
                          <ul className="plano-materias">
                            {plano.materias.map((m) => (
                              <li key={m.materia.id} className="plano-materia-linha">
                                <button
                                  type="button"
                                  className="plano-materia"
                                  onClick={() =>
                                    abrir({
                                      alvo: m.materia.id,
                                      parte: m.nucleo > 0 || !m.cauda ? 'nucleo' : 'cauda',
                                      minutos: Math.min(plano.passada ?? Infinity, m.nucleo || m.minutos),
                                    })
                                  }
                                >
                                  <span className="pm-nome">{m.materia.nome}</span>
                                  <span className="pm-detalhe">
                                    <span>
                                      Hoje:{' '}
                                      {m.materia.temCauda
                                        ? [m.nucleo || !m.cauda ? `núcleo ${m.nucleo} min` : '', m.cauda ? `cauda ${m.cauda} min` : '']
                                            .filter(Boolean)
                                            .join(' + ')
                                        : `${m.minutos} min`}
                                      {m.passadas && m.passadas > 1 ? ` em ${m.passadas} passadas` : ''}
                                    </span>
                                    {porId.get(m.materia.id) && (
                                      <TresTempos
                                        rotulo="semana"
                                        className="pm-tempos"
                                        faixa={porId.get(m.materia.id)!.metas}
                                        destaque={metaEmDestaque(porId.get(m.materia.id)!.minutos, porId.get(m.materia.id)!.metas)}
                                        pequeno
                                      />
                                    )}
                                  </span>
                                  <span className="pm-mais" aria-hidden="true">
                                    <IconeSomar />
                                  </span>
                                </button>
                                <LinksDoPlano materia={m.materia} nucleo={m.nucleo > 0 || !m.cauda} cauda={m.cauda > 0} />
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : (
                        <div className="detalhe">
                          {resumo.totalMaterias === 0
                            ? 'Nenhuma matéria no giro.'
                            : fase === 'descanso'
                              ? 'Tudo no máximo da semana: matérias, caderno de erros e revisão. Hora de descansar; se quiser estudar mais, registre normalmente.'
                              : plano.ineditas
                                ? 'Todas as matérias já estão no máximo da semana.'
                                : 'Sem tempo de inéditas hoje.'}
                        </div>
                      )}
                    </div>
                  </li>
                  <li>
                    <span className="passo-n erros" aria-hidden="true">
                      2
                    </span>
                    <div className="plano-corpo">
                      <div className="plano-linha">
                        <h3>
                          Caderno de erros <Dica termo="erros" />
                        </h3>
                        <span className="num">{plano.erros} min</span>
                      </div>
                      <div className="detalhe">{textoDoCaderno(estado)}</div>
                      <div className="detalhe frente-semana">
                        <span>Semana: {resumo.errosMin} min</span>
                        <TresTempos faixa={resumo.errosFaixa} destaque={metaEmDestaque(resumo.errosMin, resumo.errosFaixa)} pequeno />
                      </div>
                      {(plano.erros > 0 || linkErros) && (
                        <div className="acoes-linha" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {plano.erros > 0 && (
                            <button className="botao secundario pequeno" onClick={() => abrir({ alvo: 'erros', minutos: plano.erros })}>
                              + Registrar erros
                            </button>
                          )}
                          {linkErros && (
                            <a className="botao secundario pequeno" href={linkErros} target="_blank" rel="noopener noreferrer">
                              <IconeAbrir /> Abrir caderno de erros
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                  <li>
                    <span className="passo-n revisao" aria-hidden="true">
                      3
                    </span>
                    <div className="plano-corpo">
                      <div className="plano-linha">
                        <h3>
                          Revisão de teoria <Dica termo="revisao" />
                        </h3>
                        <span className="num">{plano.revisao} min</span>
                      </div>
                      {revHoje.itens.length > 0 ? (
                        <>
                          <ul className="topicos">
                            {revHoje.itens.map((t) => (
                              <li key={t.chave}>
                                <b>{t.materia}</b> · {detalheDaRevisao(t)}
                              </li>
                            ))}
                          </ul>
                          <div className="detalhe">
                            Parte de hoje: {revHoje.itens.length} de {revHoje.pendentes} {revHoje.pendentes === 1 ? 'revisão pendente' : 'revisões pendentes'}{' '}
                            (agendadas vencidas primeiro, depois a fila de teoria)
                          </div>
                        </>
                      ) : (
                        <div className="detalhe">
                          {revHoje.pendentes === 0
                            ? 'Nenhuma revisão pendente.'
                            : fase !== 'minimo'
                              ? `Revisão já no ${fase === 'ideal' ? 'ideal' : 'máximo'} da semana.`
                              : 'Sem revisão hoje.'}
                        </div>
                      )}
                      <div className="detalhe frente-semana">
                        <span>Semana: {resumo.revisaoMin} min</span>
                        <TresTempos faixa={resumo.revisaoFaixa} destaque={metaEmDestaque(resumo.revisaoMin, resumo.revisaoFaixa)} pequeno />
                      </div>
                      {plano.revisao > 0 && revHoje.itens.length > 0 && (
                        <span className="acoes-linha">
                          <button
                            className="botao secundario pequeno"
                            onClick={() =>
                              abrir({
                                alvo: revisaoAlvo ?? 'revisao',
                                parte: 'revisao',
                                minutos: revHoje.itens[0]?.minutos ?? plano.revisao,
                                topico: revHoje.itens[0]?.topico,
                              })
                            }
                          >
                            + Registrar revisão
                          </button>
                          <Link to="/revisao" className="link-discreto">
                            Ver a fila
                          </Link>
                        </span>
                      )}
                    </div>
                  </li>
                </ol>
                <div className="atalho-log">
                  <span>
                    {logHoje.resolvidas > 0
                      ? `Hoje no Log: ${logHoje.resolvidas} questões · ${fmtPct(logHoje.pct)} de acerto`
                      : 'Nenhuma questão lançada hoje ainda.'}
                  </span>
                  <Link to="/registrar" className="link-discreto">
                    Ver questões →
                  </Link>
                </div>
              </>
            )}
          </section>

          <section className="cartao">
            <div className="secao-titulo">
              <h2>Sua semana</h2>
              <Link to="/giro" className="link-discreto">
                Ver o giro →
              </Link>
            </div>
            <div className="anel">
              <Anel valor={resumo.minutos} total={resumo.meta} />
              <div>
                <div className="grande">
                  {resumo.concluidas} de {resumo.totalMaterias}
                </div>
                <div className="discreto">
                  matérias já no mínimo <Dica termo="metas" />
                </div>
                <div className="discreto">
                  {resumo.minutos} de {resumo.meta} min do ideal
                </div>
              </div>
            </div>
            <SemanaEmDias hoje={hoje} />
            {resumo.totalMaterias === 0 ? (
              <div className="aviso">
                <strong>Nenhuma matéria no giro ainda.</strong>
                <Link to="/configuracao" className="botao">
                  Cadastrar matérias
                </Link>
              </div>
            ) : resumo.podeFechar ? (
              <div className="aviso">
                <strong>Todas as matérias no mínimo. Hora de fechar o giro!</strong>
                <Link to="/giro" className="botao">
                  Fechar giro
                </Link>
              </div>
            ) : null}
          </section>
        </div>

        <div className="coluna">
          <RegistradoHoje hoje={hoje} />

          <AtencaoMaterias linhas={linhas} hoje={hoje} recolhido />

          {estado.lembretes.length > 0 && (
            <section className="cartao">
              <div className="secao-titulo">
                <h2>Lembretes</h2>
                <span className="discreto">tarefas fora do giro</span>
              </div>
              <div className="lembretes">
                {estado.lembretes.map((l) => (
                  <button key={l.id} className={`lembrete${l.feito ? ' feito' : ''}`} aria-pressed={l.feito} onClick={() => alternarLembrete(l.id)}>
                    <span className="caixa">{l.feito ? '✓' : ''}</span>
                    <span>
                      {l.nome}
                      {l.nota ? <small> · {l.nota}</small> : null}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  )
}
