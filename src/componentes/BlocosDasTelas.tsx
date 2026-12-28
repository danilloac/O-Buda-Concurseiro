import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeISO } from '../dominio/datas'
import { cartoesDasProvas } from '../dominio/cartaoProva'
import { horasDoDia, linhasDoGiro, metaEmDestaque, oQueFazerAgora, faseDoGiro, resumoDoGiro } from '../dominio/giro'
import { faixaAcerto, fmtPct, totais } from '../dominio/log'
import { ajustarNoGiro } from '../dominio/sessoes'
import { porMateria, porSemana, resumoGeral, semanasDoLog } from '../dominio/painel'
import { Anel } from './Anel'
import { Dica } from './Ajuda'
import { ParouEm } from './ParouEm'
import { useRegistrarSessao } from './RegistrarSessao'
import { presetDaFila, useFilaDoDia } from './ProximoEstudo'
import { TiposDeDia } from './TiposDeDia'
import { AvisoAtencao } from './AtencaoMaterias'
import { NumeroDeHoje, SemanaEmDias } from './Ritmo'
import { IconePlay } from './Icones'
import { ListaQuestoes, ListaSessoes } from './ListaSessoes'
import { Passo } from './Minutos'
import { OQueFazer } from './OQueFazer'
import { RoscaGiro } from './Rosca'
import { TresTempos } from './TresTempos'
import { GraficoColunas, GraficoLinha, Minilinha, type Ponto } from './Graficos'
import { fmtMin } from '../dominio/evolucao'

/** Blocos das telas que funcionam sozinhos (leem o próprio estado), para poderem ser colocados em qualquer tela. */

/** O que já foi registrado hoje, com toque para corrigir ou apagar. */
/** As sessões e questões de hoje; `dentro` = sem cartão próprio, para ficar embaixo do anel do dia. */
function RegistradoHoje({ hoje, dentro = false }: { hoje: string; dentro?: boolean }) {
  const { estado } = useEstado()
  const sessoes = (estado.sessoes ?? []).filter((s) => s.data === hoje)
  // Questões lançadas à mão hoje. As do Tec (leitura ou planilha) viram um item só: são centenas
  // de linhas e se corrigem na tela Questões.
  const doDiaLog = estado.log.filter((l) => l.data === hoje)
  const questoes = doDiaLog.filter((l) => !l.obs.startsWith('Tec'))
  const tec = doDiaLog.filter((l) => l.obs.startsWith('Tec'))
  const tecTotais = totais(tec)
  if (!sessoes.length && !questoes.length && !tec.length) return null
  const Caixa = dentro ? 'div' : 'section'
  return (
    <Caixa className={dentro ? 'registrado-hoje dentro' : 'cartao registrado-hoje'}>
      <div className="secao-titulo">
        {dentro ? <h3>Registrado hoje</h3> : <h2>Registrado hoje</h2>}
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
    </Caixa>
  )
}

const ATALHOS = [1, 2, 3, 4, 5]
const DIAS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']


const fmtHoras = (h: number) => (Number.isInteger(h) ? `${h}h` : `${String(h).replace('.', ',')}h`)

/** Trilha sugerida para hoje, na ordem, de acordo com o tempo disponível. */
function TrilhaDeHoje({ horas, daRotina, ajustado, diaSemana }: { horas: number; daRotina: number; ajustado: boolean; diaSemana: string }) {
  const { atualizar } = useEstado()
  const { iniciar } = useRegistrarSessao()
  const { fila, fase, semDisp, adiadas, desfazerAdiar } = useFilaDoDia()
  const hoje = hojeISO()
  const definirHoras = (h: number) => atualizar((e) => ({ ...e, horasHoje: { data: hoje, horas: Math.min(16, Math.max(0, h)) } }))
  const total = fila.reduce((a, x) => a + x.minutos, 0)
  return (
    <section className="cartao plano-dia trilha">
      <div className="secao-titulo">
        <h2>Trilha de hoje</h2>
        <span className="discreto">{fila.length > 0 ? `${fmtMin(total)} no total` : ''}</span>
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
      <TiposDeDia />
      <p className="discreto" style={{ margin: '8px 0 var(--e3)' }}>
        {ajustado ? `Só para hoje. Sua rotina de ${diaSemana} é ${fmtHoras(daRotina)}.` : `Da sua rotina de ${diaSemana}. Mudar aqui vale só para hoje.`}
      </p>
      {fila.length > 0 ? (
        <ol className="trilha-lista" aria-label="Trilha sugerida">
          {fila.map((x, i) => (
            <li key={x.chave}>
              <span className="trilha-n" aria-hidden="true">
                {i + 1}
              </span>
              <span className="trilha-txt">
                <b>{x.titulo}</b>
                <small>{x.detalhe}</small>
                {x.frente !== 'erros' && <ParouEm materiaId={x.materiaId} soLer className="pequeno" />}
              </span>
              <span className="pd-min">{x.minutos} min</span>
              <button type="button" className="pd-play" aria-label={`Iniciar ${x.titulo}`} onClick={() => iniciar(presetDaFila(x))}>
                <IconePlay />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="discreto">
          {semDisp
            ? 'Dia sem disponibilidade: nenhuma atividade obrigatória hoje.'
            : adiadas > 0
              ? 'Você adiou o que sobrava de hoje. Nenhum tempo saiu do Ciclo.'
              : fase === 'descanso'
                ? 'Tudo no máximo da semana. Hora de descansar.'
                : 'Sem tempo para estudar hoje: some horas acima para montar a trilha.'}
          {adiadas > 0 && (
            <>
              {' '}
              <button type="button" className="link-discreto" onClick={desfazerAdiar}>
                Trazer de volta
              </button>
            </>
          )}
        </p>
      )}
    </section>
  )
}


/** Horas disponíveis hoje: as ajustadas só para hoje ou as da rotina do dia da semana. */
function horasDeHoje(estado: ReturnType<typeof useEstado>['estado'], hoje: string) {
  const daRotina = horasDoDia(estado.parametros, hoje)
  const ajustado = estado.horasHoje?.data === hoje
  const horas = ajustado ? estado.horasHoje!.horas : daRotina
  const [a, mes, d] = hoje.split('-').map(Number)
  const diaSemana = DIAS[(new Date(Date.UTC(a, mes - 1, d)).getUTCDay() + 6) % 7]
  return { daRotina, ajustado, horas, diaSemana }
}

export function BlocoTrilha() {
  const { estado } = useEstado()
  const h = horasDeHoje(estado, hojeISO())
  return <TrilhaDeHoje horas={h.horas} daRotina={h.daRotina} ajustado={h.ajustado} diaSemana={h.diaSemana} />
}

export function BlocoNumeros() {
  const { estado } = useEstado()
  const hoje = hojeISO()
  const linhas = linhasDoGiro(estado)
  return (
    <>
      <NumeroDeHoje hoje={hoje} metaMin={horasDeHoje(estado, hoje).horas * 60}>
        <RegistradoHoje hoje={hoje} dentro />
      </NumeroDeHoje>
      <AvisoAtencao linhas={linhas} hoje={hoje} />
    </>
  )
}

export function BlocoProvas() {
  const { estado } = useEstado()
  const hoje = hojeISO()
  const cartoes = cartoesDasProvas(estado.provas, hoje, estado.parametros.concurso)
  return (
    <>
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
    </>
  )
}

export function BlocoSemana() {
  const { estado } = useEstado()
  const hoje = hojeISO()
  const linhas = linhasDoGiro(estado)
  const resumo = resumoDoGiro(estado, linhas)
  return (
          <section className="cartao">
            <div className="secao-titulo">
              <h2>Sua semana</h2>
              <Link to="/giro" className="link-discreto">
                Ver o ciclo →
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
                <strong>Nenhuma matéria no ciclo ainda.</strong>
                <Link to="/configuracao" className="botao">
                  Cadastrar matérias
                </Link>
              </div>
            ) : resumo.podeFechar ? (
              <div className="aviso">
                <strong>Todas as matérias no mínimo. Hora de fechar o ciclo!</strong>
                <Link to="/giro" className="botao">
                  Fechar ciclo
                </Link>
              </div>
            ) : null}
          </section>
  )
}

export function BlocoLembretes() {
  const { estado, atualizar } = useEstado()
  const alternarLembrete = (id: string) => atualizar((e) => ({ ...e, lembretes: e.lembretes.map((l) => (l.id === id ? { ...l, feito: !l.feito } : l)) }))
  return (
    <>
          {estado.lembretes.length > 0 && (
            <section className="cartao">
              <div className="secao-titulo">
                <h2>Lembretes</h2>
                <span className="discreto">tarefas fora do ciclo</span>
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
    </>
  )
}

export function BlocoProgressoGiro() {
  const { estado, atualizar } = useEstado()
  const linhas = linhasDoGiro(estado)
  const resumo = resumoDoGiro(estado, linhas)
  const pct = resumo.meta ? Math.min(100, Math.round((resumo.minutos / resumo.meta) * 100)) : 0
  return (
        <section className="cartao progresso-giro">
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
              <b>{resumo.revisaoMin} min</b>
              <span>de revisão</span>
              <TresTempos className="resumo-tempos" faixa={resumo.revisaoFaixa} destaque={metaEmDestaque(resumo.revisaoMin, resumo.revisaoFaixa)} pequeno />
            </div>
            <div>
              <b>{resumo.errosMin} min</b>
              <span>de caderno de erros</span>
              <TresTempos className="resumo-tempos" faixa={resumo.errosFaixa} destaque={metaEmDestaque(resumo.errosMin, resumo.errosFaixa)} pequeno />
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
        </section>
  )
}

export function BlocoOQueFazer() {
  const { estado } = useEstado()
  const linhas = linhasDoGiro(estado)
  const resumo = resumoDoGiro(estado, linhas)
  const fase = faseDoGiro(estado, linhas, resumo)
  const urgencias = fase === 'descanso' ? [] : oQueFazerAgora(estado, linhas, resumo, fase)
  return <OQueFazer itens={urgencias} naGiro fase={fase} recolhivel />
}

const curta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const pct0 = (v: number) => `${Math.round(v * 100)}%`

function usePainel() {
  const { estado } = useEstado()
  const meta = estado.parametros.metaAcerto
  const r = resumoGeral(estado)
  const hoje = hojeISO()
  const semanas = porSemana(estado.log, semanasDoLog(estado.log, hoje))
  const materias = porMateria(estado, hoje)
  const fracas = [...materias].sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0))
  const colunas: Ponto[] = semanas.map((s) => ({
    rotulo: curta(s.semana),
    valor: s.resolvidas,
    dica: (
      <>
        <strong>Semana de {curta(s.semana)}</strong>
        <span>{s.resolvidas} questões</span>
      </>
    ),
  }))
  const linha: Ponto[] = semanas.map((s) => ({
    rotulo: curta(s.semana),
    valor: s.pct,
    dica: (
      <>
        <strong>Semana de {curta(s.semana)}</strong>
        <span>{s.pct === null ? 'Sem questões' : `${fmtPct(s.pct)} de acerto · ${s.acertos}/${s.resolvidas}`}</span>
      </>
    ),
  }))
  return { estado, meta, r, semanas, materias, fracas, colunas, linha, vazio: estado.log.length === 0 }
}

const SemQuestoes = () => <p className="vazio cartao">Os dados aparecem quando houver questões no Log.</p>

export function BlocoResumoPainel() {
  const { r, meta, vazio } = usePainel()
  if (vazio) return <SemQuestoes />
  return (
      <section className="kpis tres" aria-label="Resumo geral">
        <div className="kpi">
          <span className="kpi-rotulo">Questões</span>
          <b>{r.resolvidas}</b>
          <span className="discreto">{r.acertos} acertos</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Acerto geral</span>
          <b>{fmtPct(r.pct)}</b>
          <span className="discreto">meta {pct0(meta)}</span>
        </div>
        <div className="kpi">
          <span className="kpi-rotulo">Por dia de estudo</span>
          <b>{Math.round(r.mediaPorDia)}</b>
          <span className="discreto">{r.diasEstudados} dias com questões</span>
        </div>
      </section>

  )
}

export function BlocoGraficosPainel() {
  const { colunas, linha, meta, vazio } = usePainel()
  if (vazio) return <SemQuestoes />
  return (
      <div className="grade graficos">
        <section className="cartao">
          <div className="secao-titulo">
            <h2>Questões por semana</h2>
          </div>
          <GraficoColunas pontos={colunas} formato={(v) => String(v)} rotuloEixo="Questões resolvidas por semana" />
        </section>
        <section className="cartao">
          <div className="secao-titulo">
            <h2>Acerto semanal</h2>
          </div>
          <GraficoLinha
            pontos={linha}
            formato={pct0}
            rotuloEixo="Percentual de acerto por semana"
            referencia={{ valor: meta, rotulo: `meta ${pct0(meta)}` }}
          />
        </section>
      </div>

  )
}

export function BlocoAcertoPorMateria() {
  const { fracas, meta, vazio } = usePainel()
  if (vazio) return <SemQuestoes />
  return (
      <section className="cartao">
        <div className="secao-titulo">
          <h2>Acerto por matéria</h2>
          <span className="discreto">da mais fraca para a mais forte</span>
        </div>
        <ul className="barras-materia">
          {fracas.map((l) => {
            const p = l.pct ?? 0
            return (
              <li key={l.materia.id}>
                <span className="bm-nome">{l.materia.nome}</span>
                <span className="bm-trilho" aria-hidden="true">
                  <span className="bm-barra" style={{ width: `${p * 100}%` }} />
                  <span className="bm-meta" style={{ left: `${meta * 100}%` }} />
                </span>
                <span className="bm-valor">
                  <span className={`pct ${faixaAcerto(p, meta)}`}>{fmtPct(l.pct)}</span>
                  <span className="discreto"> · {l.resolvidas}</span>
                </span>
              </li>
            )
          })}
        </ul>
        <p className="discreto legenda-meta">
          <span className="bm-meta-amostra" aria-hidden="true" /> meta de {pct0(meta)} · número ao lado = questões
          resolvidas
        </p>
      </section>

  )
}

export function BlocoTabelaMaterias() {
  const { materias, meta, vazio } = usePainel()
  if (vazio) return <SemQuestoes />
  return (
      <details className="cartao tabela-semanas">
        <summary>Tabela por matéria: questões, acertos e evolução</summary>
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th scope="col">Matéria</th>
                <th scope="col" className="num">Questões</th>
                <th scope="col" className="num">Acertos</th>
                <th scope="col" className="num">%</th>
                <th scope="col">Evolução</th>
                <th scope="col">Ciclo</th>
              </tr>
            </thead>
            <tbody>
              {materias.map((l) => (
                <tr key={l.materia.id}>
                  <th scope="row">{l.materia.nome}</th>
                  <td className="num">{l.resolvidas}</td>
                  <td className="num">{l.acertos}</td>
                  <td className="num">
                    <span className={`pct ${faixaAcerto(l.pct ?? 0, meta)}`}>{fmtPct(l.pct)}</span>
                  </td>
                  <td>
                    <Minilinha
                      valores={l.semanas.map((s) => s.pct)}
                      meta={meta}
                      rotulo={`Acerto semanal de ${l.materia.nome}: ${l.semanas.map((s) => fmtPct(s.pct)).join(', ')}`}
                    />
                  </td>
                  <td>{l.materia.entraNoGiro ? <span className="chip primaria">Sim</span> : <span className="chip">Não</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

  )
}

export function BlocoTabelaSemanas() {
  const { semanas, vazio } = usePainel()
  if (vazio) return <SemQuestoes />
  return (
      <details className="cartao tabela-semanas">
        <summary>Ver os números por semana</summary>
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead>
              <tr>
                <th scope="col">Semana</th>
                <th scope="col" className="num">Questões</th>
                <th scope="col" className="num">Acertos</th>
                <th scope="col" className="num">%</th>
              </tr>
            </thead>
            <tbody>
              {semanas.map((s) => (
                <tr key={s.semana}>
                  <th scope="row">{curta(s.semana)}</th>
                  <td className="num">{s.resolvidas}</td>
                  <td className="num">{s.acertos}</td>
                  <td className="num">{fmtPct(s.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
  )
}
