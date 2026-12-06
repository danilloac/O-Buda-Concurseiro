import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { dataPorExtenso, hojeISO } from '../dominio/datas'
import { cartoesDasProvas } from '../dominio/cartaoProva'
import { horasDoDia, linhasDoGiro, planoDoDia, resumoDoGiro } from '../dominio/giro'
import { doDia, fmtPct, totais } from '../dominio/log'
import { Anel } from '../componentes/Anel'
import { Dica } from '../componentes/Ajuda'
import { ProximoEstudo } from '../componentes/ProximoEstudo'
import { AvisoGiroVencido } from '../componentes/AvisoGiro'
import { RevisoesDoDia } from './Agendadas'
import { AvisoEdital, Constancia, NumerosDoTopo, SemanaEmDias } from '../componentes/Ritmo'
import { ListaQuestoes, ListaSessoes } from '../componentes/ListaSessoes'
import { fmtMin } from '../dominio/evolucao'
import { parteDeHoje, revisoesDeHoje, textoDaParte } from '../dominio/blocosDoDia'

/** O que já foi registrado hoje, com toque para corrigir ou apagar. */
function RegistradoHoje({ hoje }: { hoje: string }) {
  const { estado } = useEstado()
  const sessoes = (estado.sessoes ?? []).filter((s) => s.data === hoje && !s.semDia)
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
const DIAS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']

function saudacao(h = new Date().getHours()) {
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

const fmtHoras = (h: number) => (Number.isInteger(h) ? `${h}h` : `${String(h).replace('.', ',')}h`)

export function Hoje() {
  const { estado, atualizar, cofre } = useEstado()
  const hoje = hojeISO()
  const cartoes = cartoesDasProvas(estado.provas, hoje, estado.parametros.concurso)
  const daRotina = horasDoDia(estado.parametros, hoje)
  const ajustado = estado.horasHoje?.data === hoje
  const horas = ajustado ? estado.horasHoje!.horas : daRotina
  const linhas = linhasDoGiro(estado)
  const resumo = resumoDoGiro(estado, linhas)
  const plano = planoDoDia(estado, horas, linhas)
  const [a, mes, d] = hoje.split('-').map(Number)
  const diaSemana = DIAS[(new Date(Date.UTC(a, mes - 1, d)).getUTCDay() + 6) % 7]
  const logHoje = totais(doDia(estado.log, hoje))
  const parteErros = plano.erros > 0 ? parteDeHoje(estado, plano.erros, hoje) : null
  const revHoje = revisoesDeHoje(estado, plano.revisao, hoje)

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

      <AvisoGiroVencido />
      <ProximoEstudo />

      <NumerosDoTopo hoje={hoje} />
      <AvisoEdital hoje={hoje} />
      <Constancia hoje={hoje} />

      <div className="grade duas">
        <section className="cartao plano-dia">
          <div className="secao-titulo">
            <h2>Tempo de hoje</h2>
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

          <ul className="divisao-hoje" aria-label="Divisão do tempo de hoje">
            <li className="ineditas">
              <b>{fmtMin(plano.ineditas)}</b> inéditas
            </li>
            <li className="erros">
              <b>{fmtMin(plano.erros)}</b> caderno de erros <Dica termo="erros" />
            </li>
            <li className="revisao">
              <b>{fmtMin(plano.revisao)}</b> revisão <Dica termo="revisao" />
            </li>
          </ul>
          {parteErros && (
            <p className="detalhe" style={{ margin: '8px 0 0' }}>
              <b>Erros de hoje, parte {parteErros.numero} de {parteErros.total}:</b> {textoDaParte(parteErros)}
            </p>
          )}
          <p className="discreto" style={{ margin: '8px 0 0' }}>
            A fila do card Próximo segue esta divisão. Semana: {resumo.errosMin} de {resumo.errosMeta} min de erros, {revHoje.pendentes}{' '}
            {revHoje.pendentes === 1 ? 'revisão pendente' : 'revisões pendentes'}.
          </p>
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

          <RegistradoHoje hoje={hoje} />

          <RevisoesDoDia />


          {estado.lembretes.length > 0 && (
            <section className="cartao">
              <div className="secao-titulo">
                <h2>Lembretes</h2>
                <span className="discreto">desmarcam ao fechar o giro</span>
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
