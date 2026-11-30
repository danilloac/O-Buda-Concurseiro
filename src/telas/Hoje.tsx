import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { contagemRegressiva, dataPorExtenso, hojeISO } from '../dominio/datas'
import { horasDoDia, linhasDoGiro, oQueFazerAgora, planoDoDia, resumoDoGiro } from '../dominio/giro'
import { OQueFazer } from '../componentes/OQueFazer'
import { doDia, fmtPct, totais } from '../dominio/log'
import { Anel } from '../componentes/Anel'
import { Dica } from '../componentes/Ajuda'
import { useRegistrarSessao } from '../componentes/RegistrarSessao'

const ATALHOS = [1, 2, 3, 4, 5]
const DIAS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']

function saudacao(h = new Date().getHours()) {
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

const fmtHoras = (h: number) => (Number.isInteger(h) ? `${h}h` : `${String(h).replace('.', ',')}h`)

export function Hoje() {
  const { estado, atualizar } = useEstado()
  const { abrir } = useRegistrarSessao()
  const hoje = hojeISO()
  const daRotina = horasDoDia(estado.parametros, hoje)
  const ajustado = estado.horasHoje?.data === hoje
  const horas = ajustado ? estado.horasHoje!.horas : daRotina
  const linhas = linhasDoGiro(estado)
  const resumo = resumoDoGiro(estado, linhas)
  const plano = planoDoDia(estado, horas, linhas)
  const urgencias = oQueFazerAgora(estado, linhas, resumo)
  const [a, mes, d] = hoje.split('-').map(Number)
  const diaSemana = DIAS[(new Date(Date.UTC(a, mes - 1, d)).getUTCDay() + 6) % 7]
  const proxima = linhas.find((l) => l.materia.id === resumo.proxima?.id)
  const logHoje = totais(doDia(estado.log, hoje))
  const idDaMateria = (nome: string) => estado.materias.find((m) => m.nome === nome)?.id
  const revisaoAlvo = plano.topicos[0] ? idDaMateria(plano.topicos[0].materia) : undefined

  const definirHoras = (h: number) =>
    atualizar((e) => ({ ...e, horasHoje: { data: hoje, horas: Math.min(16, Math.max(0, h)) } }))

  const alternarLembrete = (id: string) =>
    atualizar((e) => ({ ...e, lembretes: e.lembretes.map((l) => (l.id === id ? { ...l, feito: !l.feito } : l)) }))

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre data">{dataPorExtenso()}</div>
          <h1>{saudacao()}! Bora girar.</h1>
        </div>
        <span className="chip primaria">
          Giro {resumo.numero} <Dica termo="giro" />
        </span>
      </header>

      <section className="provas" aria-label="Contagem regressiva para as provas">
        {estado.provas.map((p) => {
          const c = contagemRegressiva(p.data, hoje)
          return (
            <div className="prova" key={p.id} title={c.texto}>
              <div className="nome">
                {p.nome} · {p.banca}
              </div>
              <div className="dias">
                {Math.max(0, c.dias)}
                <small>dias</small>
              </div>
              <div className="sem">{c.texto}</div>
            </div>
          )
        })}
      </section>

      <div className="grade duas">
        <section className="cartao plano-dia">
          <div className="secao-titulo">
            <h2>Seu plano para hoje</h2>
          </div>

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
              <span className="passo-n erros" aria-hidden="true">1</span>
              <div className="plano-corpo">
                <div className="plano-linha">
                  <h3>
                    Caderno de erros <Dica termo="erros" />
                  </h3>
                  <span className="num">{plano.erros} min</span>
                </div>
                <div className="detalhe">
                  Refaça ≈ {plano.questoesErros} questões erradas, de todas as matérias · semana: {resumo.errosMin} de {resumo.errosMeta} min
                </div>
                {plano.erros > 0 && (
                  <button className="botao secundario pequeno" onClick={() => abrir({ alvo: 'erros', minutos: plano.erros })}>
                    + Registrar erros
                  </button>
                )}
              </div>
            </li>
            <li>
              <span className="passo-n revisao" aria-hidden="true">2</span>
              <div className="plano-corpo">
                <div className="plano-linha">
                  <h3>
                    Revisão de teoria <Dica termo="revisao" />
                  </h3>
                  <span className="num">{plano.revisao} min</span>
                </div>
                {plano.topicos.length > 0 ? (
                  <ul className="topicos">
                    {plano.topicos.map((t) => (
                      <li key={t.id}>
                        <b>{t.materia}</b> · {t.topico}
                        {t.recorrente ? <span className="chip perigo-suave">erro recorrente</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="detalhe">{plano.revisao ? 'A fila de revisão está vazia.' : 'Sem revisão hoje.'}</div>
                )}
                {plano.revisao > 0 && plano.topicos.length > 0 && (
                  <span className="acoes-linha">
                    <button className="botao secundario pequeno" onClick={() => abrir({ alvo: revisaoAlvo ?? 'revisao', parte: 'revisao', minutos: plano.revisao })}>
                      + Registrar revisão
                    </button>
                    <Link to="/revisao" className="link-discreto">
                      Ver a fila
                    </Link>
                  </span>
                )}
              </div>
            </li>
            <li>
              <span className="passo-n ineditas" aria-hidden="true">3</span>
              <div className="plano-corpo">
                <div className="plano-linha">
                  <h3>Questões inéditas</h3>
                  <span className="num">{plano.ineditas} min</span>
                </div>
                {plano.materias.length > 0 ? (
                  <>
                    <div className="detalhe">Na ordem do giro. Toque numa matéria quando terminar o bloco.</div>
                    <ul className="plano-materias">
                      {plano.materias.map((m) => (
                        <li key={m.materia.id}>
                          <button
                            type="button"
                            className="plano-materia"
                            onClick={() => abrir({ alvo: m.materia.id, parte: m.nucleo > 0 || !m.cauda ? 'nucleo' : 'cauda', minutos: m.nucleo || m.minutos })}
                          >
                            <span className="pm-nome">{m.materia.nome}</span>
                            <span className="pm-detalhe">
                              {m.materia.temCauda
                                ? `núcleo ${m.nucleo} min${m.cauda ? ` + cauda ${m.cauda} min` : ''}`
                                : `${m.minutos} min`}{' '}
                              · ≈ {m.questoes} questões
                            </span>
                            <span className="pm-mais" aria-hidden="true">+</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <div className="detalhe">
                    {resumo.totalMaterias === 0 ? 'Nenhuma matéria no giro.' : plano.ineditas ? 'Todas as matérias já estão no máximo da semana.' : 'Sem tempo de inéditas hoje.'}
                  </div>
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
        </section>

        <div className="coluna">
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
            {proxima ? (
              <div className="aviso">
                <div>
                  <div className="discreto">Próxima do ciclo</div>
                  <strong>{proxima.materia.nome}</strong>
                  <div className="discreto">
                    Faltam {Math.max(0, proxima.metas.minimo - proxima.minutos)} min para o mínimo · alvo {proxima.metas.ideal} min
                  </div>
                </div>
                <button
                  className="botao"
                  onClick={() => abrir({ alvo: proxima.materia.id, minutos: Math.max(5, Math.min(60, proxima.metas.minimo - proxima.minutos)) })}
                >
                  + Registrar
                </button>
              </div>
            ) : resumo.totalMaterias === 0 ? (
              <div className="aviso">
                <strong>Nenhuma matéria no giro ainda.</strong>
                <Link to="/configuracao" className="botao">
                  Cadastrar matérias
                </Link>
              </div>
            ) : (
              <div className="aviso">
                <strong>Todas as matérias no mínimo. Hora de fechar o giro!</strong>
                <Link to="/giro" className="botao">
                  Fechar giro
                </Link>
              </div>
            )}
          </section>

          <OQueFazer itens={urgencias} />

          {estado.lembretes.length > 0 && (
            <section className="cartao">
              <div className="secao-titulo">
                <h2>Lembretes</h2>
                <span className="discreto">tarefas fora do giro</span>
              </div>
              <div className="lembretes">
                {estado.lembretes.map((l) => (
                  <button
                    key={l.id}
                    className={`lembrete${l.feito ? ' feito' : ''}`}
                    aria-pressed={l.feito}
                    onClick={() => alternarLembrete(l.id)}
                  >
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
