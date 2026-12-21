import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { dataPorExtenso, hojeISO } from '../dominio/datas'
import { cartoesDasProvas } from '../dominio/cartaoProva'
import { horasDoDia, linhasDoGiro, resumoDoGiro } from '../dominio/giro'
import { fmtPct, totais } from '../dominio/log'
import { Anel } from '../componentes/Anel'
import { Dica } from '../componentes/Ajuda'
import { useRegistrarSessao } from '../componentes/RegistrarSessao'
import { presetDaFila, ProximoEstudo, useFilaDoDia } from '../componentes/ProximoEstudo'
import { AvisoAtencao } from '../componentes/AtencaoMaterias'
import { AvisoEdital, Constancia, EditalVisto, NumeroDeHoje, SemanaEmDias } from '../componentes/Ritmo'
import { IconePlay } from '../componentes/Icones'
import { ListaQuestoes, ListaSessoes } from '../componentes/ListaSessoes'
import { fmtMin } from '../dominio/evolucao'
import { BlocosOrganizaveis, type Bloco } from '../componentes/BlocosOrganizaveis'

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
const DIAS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']

function saudacao(h = new Date().getHours()) {
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

const fmtHoras = (h: number) => (Number.isInteger(h) ? `${h}h` : `${String(h).replace('.', ',')}h`)

/** Trilha sugerida para hoje, na ordem, de acordo com o tempo disponível. */
function TrilhaDeHoje({ horas, daRotina, ajustado, diaSemana }: { horas: number; daRotina: number; ajustado: boolean; diaSemana: string }) {
  const { atualizar } = useEstado()
  const { iniciar } = useRegistrarSessao()
  const { fila, fase } = useFilaDoDia()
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
              </span>
              <span className="pd-min">{x.minutos} min</span>
              <button type="button" className="pd-play" aria-label={`Iniciar ${x.titulo}`} onClick={() => iniciar(presetDaFila(x))}>
                <IconePlay />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="discreto">{fase === 'descanso' ? 'Tudo no máximo da semana. Hora de descansar.' : 'Sem tempo para estudar hoje: some horas acima para montar a trilha.'}</p>
      )}
    </section>
  )
}

export function Hoje() {
  const { estado, atualizar, cofre } = useEstado()
  const hoje = hojeISO()
  const cartoes = cartoesDasProvas(estado.provas, hoje, estado.parametros.concurso)
  const daRotina = horasDoDia(estado.parametros, hoje)
  const ajustado = estado.horasHoje?.data === hoje
  const horas = ajustado ? estado.horasHoje!.horas : daRotina
  const linhas = linhasDoGiro(estado)
  const resumo = resumoDoGiro(estado, linhas)
  const [a, mes, d] = hoje.split('-').map(Number)
  const diaSemana = DIAS[(new Date(Date.UTC(a, mes - 1, d)).getUTCDay() + 6) % 7]

  const alternarLembrete = (id: string) => atualizar((e) => ({ ...e, lembretes: e.lembretes.map((l) => (l.id === id ? { ...l, feito: !l.feito } : l)) }))

  const blocos: Bloco[] = [
    { id: 'provas', titulo: 'Provas e contagem', largura: 'cheia', conteudo: (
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
    ) },
    { id: 'numeros', titulo: 'Números do dia', largura: 'cheia', conteudo: (
      <>
        <NumeroDeHoje hoje={hoje} metaMin={horas * 60} />
        <AvisoAtencao linhas={linhas} hoje={hoje} />
      </>
    ) },
    { id: 'proximo', titulo: 'Próximo estudo', largura: 'cheia', conteudo: <ProximoEstudo depois={0} /> },
    { id: 'aviso-edital', titulo: 'Aviso do edital', largura: 'cheia', conteudo: <AvisoEdital hoje={hoje} /> },
    { id: 'trilha', titulo: 'Trilha de hoje', largura: 'meia', conteudo: <TrilhaDeHoje horas={horas} daRotina={daRotina} ajustado={ajustado} diaSemana={diaSemana} /> },
    { id: 'semana', titulo: 'Sua semana', largura: 'meia', conteudo: (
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
    ) },
    { id: 'registrado', titulo: 'Registrado hoje', largura: 'meia', conteudo: <RegistradoHoje hoje={hoje} /> },
    { id: 'constancia', titulo: 'Constância', largura: 'meia', conteudo: <Constancia hoje={hoje} /> },
    { id: 'edital-visto', titulo: 'Edital visto', largura: 'meia', conteudo: <EditalVisto hoje={hoje} /> },
    { id: 'lembretes', titulo: 'Lembretes', largura: 'meia', conteudo: (
          <>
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
          </>
    ) },
  ]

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

      <BlocosOrganizaveis tela="hoje" blocos={blocos} />
    </>
  )
}
