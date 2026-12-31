import { mesmoItemDeFoco } from '../dominio/focoSessao'
import { emojiDoTitulo } from '../dominio/materias'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { LigarTopicoTec } from './LigarTopicoTec'
import { agendarAutomatico } from '../dominio/agendadas'
import { nomesTecDoItem, rotuloDoAssunto } from '../dominio/equivalencia'
import { hojeDoApp } from '../dados/hoje'
import { filaDeBaixaEnergia } from '../dominio/baixaEnergia'
import { somarDias } from '../dominio/evolucao'
import {
  faixaDaParte,
  horasDeDiaComum,
  horasDoDiaReal,
  linhasDoGiro,
  metaEmDestaque,
  oQueFazerAgora,
  planoDoDia,
  resumoDoGiro,
  type FaixaMinutos,
  type LinhaGiro,
} from '../dominio/giro'
import { EtapaDoItem } from './EtapasCadernos'
import { ParouEm } from './ParouEm'
import { TresTempos } from './TresTempos'
import { filaDoDia, type ItemFila } from '../dominio/sessoes'
import { blocosDaFila, feitoHoje } from '../dominio/blocosDoDia'
import { useRegistrarSessao, type Preset } from './RegistrarSessao'
import { MetodoDoDia } from './MetodoDoDia'
import { IconeAbrir, IconePlay, IconePular, IconeSomar } from './Icones'
import { linkDoItem, rotuloDoLink } from '../dominio/cadernos'
import { ritmoDasMaterias } from '../dominio/ritmoMaterias'
import { prioridadesDasMaterias, pontosPorHora } from '../dominio/dominioMateria'
import { assuntoSugerido, assuntosDoEstado } from '../dominio/dominioAssunto'
import { comGanhoCompartilhado } from '../dominio/multiConcurso'
import { useVisaoConcursos } from '../dados/visaoConcursos'
import { adiarRecuperacao, chavePlano, comRetornoDoPlano, topicoDoPlano, iniciarRecuperacao, planosDeDiagnostico, planosDeRecuperacao, planoVisivelNoHoje, recusarRecuperacao } from '../dominio/recuperacao'
import { retaFinalDe } from '../dominio/retaFinal'
import {
  comAlternativa,
  explicarAlternativa,
  lerTempoDigitado,
  motivoSemSessao,
  objetivoDaSessao,
  resumoDoPorQue,
  calculoResumido,
  sessaoNoTempo,
  segundosPorQuestaoReal,
  retomadaDoItem,
  textoDaRetomada,
  totalDaSessao,
  type ObjetivoDaSessao,
} from '../dominio/tenhoMinutos'
import { avisoDeTempo, diaSemDisponibilidade, textoDoAviso, type AvisoDeTempo } from '../dominio/tiposDeDia'

const chavePulados = (dia: string) => `buda:pulados:${dia}`
const chaveAdiados = (dia: string) => `buda:adiados:${dia}`
const AVISO_LISTA = 'buda:lista-do-dia'

function lerLista(chave: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(chave) ?? '[]') as string[]
  } catch {
    return []
  }
}

/** Lista de chaves do dia guardada no aparelho (pulados, adiados), igual em todos os cartões da tela. */
function useListaDoDia(chave: string): [string[], (nova: string[]) => void] {
  const [lista, setLista] = useState(() => lerLista(chave))
  useEffect(() => {
    const ler = () => setLista(lerLista(chave))
    window.addEventListener(AVISO_LISTA, ler)
    return () => window.removeEventListener(AVISO_LISTA, ler)
  }, [chave])
  const gravar = (nova: string[]) => {
    setLista(nova)
    try {
      localStorage.setItem(chave, JSON.stringify(nova))
    } catch {
      /* ignora */
    }
    window.dispatchEvent(new Event(AVISO_LISTA))
  }
  return [lista, gravar]
}

/** Minutos da etapa que abre agora: numa matéria com raiz e ramos no mesmo item, o relógio começa só com a raiz (os ramos vêm depois). */
export function minutosDaEtapa(x: ItemFila): number {
  return x.frente === 'nucleo' && x.partes && x.partes.nucleo > 0 && x.partes.cauda > 0 ? x.partes.nucleo : x.minutos
}

export function presetDaFila(x: ItemFila, topico?: string): Preset {
  if (x.frente === 'erros') return { alvo: 'erros', minutos: x.minutos, detalhe: x.detalhe }
  if (x.frente === 'revisao') return { alvo: x.materiaId ?? 'revisao', parte: 'revisao', minutos: x.minutos, detalhe: x.topico || x.detalhe, topico: x.topico }
  return { alvo: x.materiaId, parte: x.frente, minutos: minutosDaEtapa(x), ...(topico ? { topico } : {}) }
}

/** A fila do dia, na ordem do plano de hoje (as mesmas horas da tela Hoje). */
export function useFilaDoDia() {
  const { estado } = useEstado()
  const hoje = hojeDoApp()
  const [pulados, setPulados] = useListaDoDia(chavePulados(hoje))
  const [adiados, setAdiados] = useListaDoDia(chaveAdiados(hoje))
  const horas = horasDoDiaReal(estado, hoje, hoje)
  const linhas = linhasDoGiro(estado)
  // O que já foi de inéditas hoje sai da fila; erros e revisão vêm fatiados (a parte de hoje).
  const feito = feitoHoje(estado.sessoes, hoje)
  // Vários concursos em foco: domínio e ganho leem também o que foi estudado nos outros concursos, nos assuntos ligados.
  const visao = useVisaoConcursos()
  const comum = comGanhoCompartilhado(assuntosDoEstado(visao.estado, hoje), prioridadesDasMaterias(visao.estado, linhas, hoje), visao.serve)
  const prioridades = comum.prioridades
  const plano = planoDoDia(estado, horas, linhas, feito.ineditas, feito, hoje, pontosPorHora(prioridades))
  const fase = plano.fase
  const urgencias = fase === 'descanso' ? [] : oQueFazerAgora(estado, linhas, resumoDoGiro(estado, linhas), fase)
  const nomeRevisao = plano.topicos[0]?.materia
  const revisaoId = nomeRevisao ? estado.materias.find((m) => m.nome === nomeRevisao)?.id : linhas.find((l) => l.naFilaDeRevisao)?.materia.id
  // Dia sem horas na rotina: erros e revisão em partes do tamanho de um dia comum.
  const horasComuns = horasDeDiaComum(estado.parametros)
  const tamanho = plano.minutosTotais > 0 ? plano : planoDoDia(estado, horasComuns, linhas, 0, feito, hoje, pontosPorHora(prioridades))
  // Dia "sem disponibilidade": nenhuma atividade obrigatória. Adiado: sai da fila de hoje sem tirar tempo do Ciclo.
  const semDisp = diaSemDisponibilidade(estado, hoje)
  const filaCompleta = semDisp ? [] : filaDoDia(plano, urgencias, revisaoId, pulados, blocosDaFila(estado, tamanho, hoje))
  const fila = filaCompleta.filter((x) => !adiados.includes(x.chave))
  const adiadas = filaCompleta.length - fila.length
  const pular = (chave: string) => setPulados([...pulados.filter((c) => c !== chave), chave])
  const adiar = (chave: string) => setAdiados([...adiados.filter((c) => c !== chave), chave])
  const desfazerAdiar = () => setAdiados([])
  const ritmos = ritmoDasMaterias(estado, linhas, hoje)
  const todosPlanos = planosDeRecuperacao(visao.estado, hoje, comum.assuntos)
  // Plano que já está sendo seguido compete pelo que falta nele (ganho ÷ minutos restantes), não pelo custo genérico do assunto.
  const assuntos = comRetornoDoPlano(visao.estado, comum.assuntos, todosPlanos)
  const planos = new Map(todosPlanos.filter(planoVisivelNoHoje).map((p) => [p.chave, p]))
  const diagnosticos = new Map(planosDeDiagnostico(visao.estado, assuntos).map((p) => [p.chave, p]))
  const aviso = avisoDeTempo(estado, hoje, pontosPorHora(prioridades))
  return { fila, pular, adiar, desfazerAdiar, adiadas, semDisp, linhas, fase, ritmos, prioridades, assuntos, planos, diagnosticos, aviso, reta: retaFinalDe(estado, hoje) }
}

/** Mínimo, ideal e máximo da semana de um item de inéditas da fila (núcleo ou cauda da matéria). */
export function faixaDoItem(x: ItemFila, linhas: LinhaGiro[]): FaixaMinutos | null {
  if (x.frente !== 'nucleo' && x.frente !== 'cauda') return null
  const l = linhas.find((y) => y.materia.id === x.materiaId)
  return l ? faixaDaParte(l, x.frente) : null
}

function TemposDoItem({ x, linhas, pequeno, className }: { x: ItemFila; linhas: LinhaGiro[]; pequeno?: boolean; className?: string }) {
  const f = faixaDoItem(x, linhas)
  if (!f) return null
  return <TresTempos className={className} rotulo={pequeno ? undefined : 'semana'} faixa={f} destaque={metaEmDestaque(f.feito, f)} pequeno={pequeno} />
}

export const TEXTO_FASE = {
  ideal: 'Todos os mínimos batidos: rumo ao ideal, matérias mais difíceis primeiro, alternando com caderno de erros e revisão.',
  maximo: 'Todos os ideais batidos: rumo ao máximo, matérias mais difíceis primeiro, alternando com caderno de erros e revisão.',
} as const

/** Card "Próximo estudo": o que fazer agora, com Iniciar (modo foco) em um toque, e a fila do dia. */
export function ProximoEstudo({ depois = 3 }: { depois?: number }) {
  const { estado } = useEstado()
  const { fila, pular, adiar, desfazerAdiar, adiadas, semDisp, linhas, fase, ritmos, prioridades, assuntos, planos, diagnosticos, aviso, reta } = useFilaDoDia()
  const { iniciar, abrir, focoPreset } = useRegistrarSessao()
  const { atualizar } = useEstado()
  const [tenho, setTenho] = useState<number | null>(null)
  const [porQueAberto, setPorQueAberto] = useState(false)
  const [objetivoAberto, setObjetivoAberto] = useState(false)
  const [ligando, setLigando] = useState(false)
  const [trocas, setTrocas] = useState(0)
  // "Outra opção" troca o item da frente; "Tenho X min" corta a fila no tempo que a pessoa tem agora.
  const ordenada = comAlternativa(fila, trocas)
  const [baixa, setBaixa] = useState(() => lerBaixaEnergia())
  const alternarBaixa = () =>
    setBaixa((v) => {
      gravarBaixaEnergia(!v)
      return !v
    })
  const planoBaixa = baixa ? filaDeBaixaEnergia(ordenada, tenho ?? totalDaSessao(ordenada)) : null
  const sessao = planoBaixa ? planoBaixa.itens : tenho !== null ? sessaoNoTempo(ordenada, tenho) : ordenada
  const [x, ...resto] = sessao
  const mostrarDepois = tenho ? resto.length : depois
  const painelTenho = <TenhoAgora tenho={tenho} escolher={setTenho} total={tenho ? totalDaSessao(sessao) : 0} baixa={baixa} alternarBaixa={alternarBaixa} frasesBaixa={planoBaixa?.frases ?? []} />
  if (semDisp)
    return (
      <section className="proximo descanso" aria-label="Próximo estudo">
        <div className="proximo-principal">
          <div className="proximo-cabeca">
            <span className="proximo-selo">Sem disponibilidade</span>
          </div>
          <h2 className="proximo-titulo">Hoje não há atividade obrigatória</h2>
          <p className="proximo-detalhe">Você marcou o dia como sem tempo para estudar. Nada fica atrasado por causa disso: o Ciclo continua de onde parou, e a rotina da semana não mudou.</p>
          <div className="proximo-acoes">
            <button type="button" className="botao secundario" onClick={() => atualizar((e) => ({ ...e, horasHoje: null }))}>
              Voltar à rotina de hoje
            </button>
            <button type="button" className="botao secundario" onClick={() => abrir()}>
              <IconeSomar /> Registrar mesmo assim
            </button>
          </div>
        </div>
      </section>
    )
  if (!x && tenho !== null)
    return (
      <section className="proximo" aria-label="Próximo estudo">
        <div className="proximo-principal">
          <div className="proximo-cabeca">
            <span className="proximo-selo">Próximo estudo</span>
          </div>
          <h2 className="proximo-titulo">Nada cabe em {tenho} min</h2>
          <p className="proximo-detalhe" role="status">
            {motivoSemSessao(ordenada, tenho)}
          </p>
          {painelTenho}
        </div>
      </section>
    )
  if (!x && adiadas > 0)
    return (
      <section className="proximo descanso" aria-label="Próximo estudo">
        <div className="proximo-principal">
          <div className="proximo-cabeca">
            <span className="proximo-selo">Adiado</span>
          </div>
          <h2 className="proximo-titulo">Você adiou o que sobrava de hoje</h2>
          <p className="proximo-detalhe">Nenhum tempo foi tirado do Ciclo: o que ficou para trás volta na fila de amanhã.</p>
          <div className="proximo-acoes">
            <button type="button" className="botao secundario" onClick={desfazerAdiar}>
              Trazer de volta
            </button>
          </div>
        </div>
      </section>
    )
  if (fase === 'descanso')
    return (
      <section className="proximo descanso" aria-label="Próximo estudo">
        <div className="proximo-principal">
          <div className="proximo-cabeca">
            <span className="proximo-selo">Descanso</span>
          </div>
          <h2 className="proximo-titulo">Tudo no máximo da semana</h2>
          <p className="proximo-detalhe">
            Todas as matérias, o caderno de erros e a revisão bateram o máximo. Hora de descansar: o descanso também faz parte do ciclo. Se quiser estudar mais,
            pode registrar normalmente.
          </p>
          <div className="proximo-acoes">
            <button type="button" className="botao secundario" onClick={() => abrir()}>
              <IconeSomar /> Registrar mesmo assim
            </button>
          </div>
        </div>
      </section>
    )
  if (!x) return null
  const link = linkDoItem(estado, x)
  const parteDoItem = x.frente === 'nucleo' || x.frente === 'cauda' ? x.frente : undefined
  const temCauda = linhas.find((l) => l.materia.id === x.materiaId)?.materia.temCauda
  const assuntoDoItem = parteDoItem ? assuntoSugerido(assuntos.get(x.materiaId ?? ''), temCauda ? parteDoItem : undefined) : null
  const rotuloAssunto = assuntoDoItem ? rotuloDoAssunto([...new Set([...nomesTecDoItem(estado, assuntoDoItem.materiaId, assuntoDoItem.n), ...(assuntoDoItem.tecNomes ?? [])])], assuntoDoItem.n, assuntoDoItem.item) : { principal: '', entreParenteses: null, semTec: false }
  const planoDoItem = assuntoDoItem ? planos.get(chavePlano(assuntoDoItem.materiaId, assuntoDoItem.n)) : undefined
  const topicoPlano = planoDoItem ? topicoDoPlano(estado, planoDoItem) : undefined
  const diagnosticoDoItem = assuntoDoItem ? diagnosticos.get(chavePlano(assuntoDoItem.materiaId, assuntoDoItem.n)) : undefined
  const objetivo = objetivoDaSessao(x, estado.parametros.metaAcerto, assuntoDoItem, segundosPorQuestaoReal(estado, hojeDoApp()))
  const sugerida = fila[0]
  const retomada = retomadaDoItem(estado, x, hojeDoApp())
  const trocada = sugerida && sugerida.chave !== x.chave ? explicarAlternativa(sugerida, x, pontosPorHora(prioridades)) : null
  return (
    <section className="proximo" aria-label="Próximo estudo">
      <div className="proximo-principal">
        <div className="proximo-cabeca">
          <span className="proximo-selo">Próximo estudo</span>
          {fase !== 'minimo' && (
            <span className="proximo-faixa" title={TEXTO_FASE[fase]}>
              {fase === 'ideal' ? 'Rumo ao ideal' : 'Rumo ao máximo'}
            </span>
          )}
          <span className="proximo-min">{x.minutos} min</span>
        </div>
        <h2 className="proximo-titulo">
          {link ? (
            <a href={link} target="_blank" rel="noopener noreferrer" title="Abrir o caderno em outra aba">
              {emojiDoTitulo(x.titulo)} {x.titulo}
              <IconeAbrir />
            </a>
          ) : (
            `${emojiDoTitulo(x.titulo)} ${x.titulo}`
          )}
        </h2>
        <p className="proximo-detalhe">{x.detalhe}</p>
        {assuntoDoItem && (
          <p className="proximo-assunto" title="Assunto do edital com maior ganho de pontos por hora. Veja o porquê em Por que estudar isso agora?">
            Assunto: <b>{rotuloAssunto.principal}</b>
            {rotuloAssunto.entreParenteses && <> ({rotuloAssunto.entreParenteses})</>}
            {rotuloAssunto.semTec && <span className="provisorio"> · nome do edital, nenhum tópico do Tec ligado{assuntoDoItem.situacaoTec === 'provavel' && assuntoDoItem.candidatosTec?.length ? ` (talvez "${assuntoDoItem.candidatosTec[0]}": confirme em Equivalências)` : assuntoDoItem.situacaoTec === 'ausente' ? ': parece não existir no Tec, ligue em Equivalências' : ''}</span>}
            {assuntoDoItem.provisorio && <span className="provisorio"> · provisório</span>}
            {assuntoDoItem.serve && <span className="provisorio"> · serve também a {assuntoDoItem.serve.join(', ')}</span>}
          </p>
        )}
        {assuntoDoItem && assuntoDoItem.dominio.resolvidas === 0 && assuntoDoItem.situacaoTec !== 'ligado' && (
          <p className="proximo-assunto proximo-fora">
            {assuntoDoItem.estudadoFora
              ? `Estudado por fora: ${assuntoDoItem.estudadoFora.minutos} min, último em ${assuntoDoItem.estudadoFora.ultimo.split('-').reverse().join('/')}. Sem questões ainda. ${assuntoDoItem.estudadoFora.proximaRevisao ? `Próxima revisão em ${assuntoDoItem.estudadoFora.proximaRevisao.split('-').reverse().join('/')}. ` : ''}`
              : 'Sem tópico do Tec ligado, o caderno de questões pode não ter este assunto. '}
            <button type="button" className="link-discreto" onClick={() => iniciar({ alvo: assuntoDoItem.materiaId, parte: 'aula', minutos: x.minutos, topico: assuntoDoItem.item, detalhe: assuntoDoItem.item })}>
              Estudar por videoaula ou PDF
            </button>
            {assuntoDoItem.estudadoFora && !assuntoDoItem.estudadoFora.proximaRevisao && (
              <>
                {' · '}
                <button type="button" className="link-discreto" onClick={() => atualizar((e) => agendarAutomatico(e, { materiaId: assuntoDoItem.materiaId, topico: assuntoDoItem.item, estudadoEm: assuntoDoItem.estudadoFora!.ultimo }, hojeDoApp()))}>
                  Lembrar de revisar
                </button>
              </>
            )}
            {' · '}
            <button type="button" className="link-discreto" onClick={() => setLigando(true)}>
              Ligar a um tópico do Tec
            </button>
            {ligando && <LigarTopicoTec materiaId={assuntoDoItem.materiaId} n={assuntoDoItem.n} item={assuntoDoItem.item} fechar={() => setLigando(false)} />}
          </p>
        )}
        <div className="proximo-acoes">
          <button type="button" className="botao proximo-iniciar" onClick={() => iniciar(presetDaFila(x, topicoPlano))}>
            <IconePlay /> {focoPreset && mesmoItemDeFoco(focoPreset, presetDaFila(x, topicoPlano)) ? 'Voltar ao relógio' : 'Iniciar estudo'}
          </button>
          <button type="button" className="botao secundario" onClick={() => abrir(presetDaFila(x, topicoPlano))}>
            <IconeSomar /> Já estudei
          </button>
          {link && (
            <a className="botao secundario" href={link} target="_blank" rel="noopener noreferrer">
              <IconeAbrir /> {rotuloDoLink(estado, x)}
            </a>
          )}
        </div>
        <div className="proximo-ajustes">
          {resto.length > 0 && !tenho && (
            <button type="button" className="proximo-pular" onClick={() => pular(x.chave)} title="Manda para o fim da fila de hoje">
              <IconePular /> Pular
            </button>
          )}
          {fila.length > 1 && !tenho && (
            <button type="button" className="proximo-pular" onClick={() => setTrocas((v) => v + 1)} title="Troca por outra atividade boa da fila de hoje e explica a diferença">
              Outra opção
            </button>
          )}
          <button
            type="button"
            className="proximo-pular"
            onClick={() => {
              setTrocas(0)
              adiar(x.chave)
            }}
            title="Tira esta atividade de hoje sem tirar tempo do Ciclo"
          >
            Adiar
          </button>
        </div>
        {painelTenho}
        {aviso && <AvisoDoTempo aviso={aviso} />}
        <div className="proximo-detalhes">
        {retomada && <p className="proximo-assunto">{textoDaRetomada(retomada)}</p>}
        {(x.frente === 'nucleo' || x.frente === 'cauda') && <EtapaDoItem materiaId={x.materiaId} parte={x.frente} />}
        {planoDoItem && (
          <p className="proximo-assunto" title={planoDoItem.causaTexto}>
            Plano de recuperação:{' '}
            Registre com o tópico <b>{topicoPlano}</b>.
            {planoDoItem.causa === null ? <span className="provisorio"> · causa não informada</span> : planoDoItem.causaProvavel ? <span className="provisorio"> · causa provável</span> : null}{' '}
            <Link to="/recuperacao">ver plano</Link>
            {!planoDoItem.progresso && (
              <span className="proximo-plano-acoes">
                {' '}
                <button type="button" className="link-discreto" onClick={() => atualizar((e) => iniciarRecuperacao(e, planoDoItem, hojeDoApp()))}>
                  Seguir este plano
                </button>
                {' · '}
                <button type="button" className="link-discreto" onClick={() => atualizar((e) => adiarRecuperacao(e, planoDoItem.chave, somarDias(hojeDoApp(), 7)))}>
                  Adiar 7 dias
                </button>
                {' · '}
                <button type="button" className="link-discreto" onClick={() => atualizar((e) => recusarRecuperacao(e, planoDoItem.chave))}>
                  Recusar
                </button>
              </span>
            )}
          </p>
        )}
        {diagnosticoDoItem && !planoDoItem && (
          <p className="proximo-assunto">
            Plano de diagnóstico: questões inéditas para descobrir seu nível neste assunto <Link to="/recuperacao">ver plano</Link>
          </p>
        )}
        {(planoDoItem || diagnosticoDoItem) && (
          <MetodoDoDia plano={planoDoItem ?? null} diagnostico={planoDoItem ? null : (diagnosticoDoItem ?? null)} tempo={tenho ?? minutosDaEtapa(x)} presetBase={presetDaFila(x, topicoPlano)} topico={topicoPlano ?? ''} />
        )}
        {trocada && (
          <div className="proximo-troca" role="status">
            {trocada.map((t) => (
              <p key={t}>{t}</p>
            ))}
            <button type="button" className="link-discreto" onClick={() => setTrocas(0)}>
              Voltar à sugerida
            </button>
          </div>
        )}
        {x.frente !== 'erros' && <ParouEm materiaId={x.materiaId} />}
        <TemposDoItem x={x} linhas={linhas} className="proximo-tempos" />
        <PorQue aberto={porQueAberto} alternar={() => setPorQueAberto((v) => !v)} motivos={resumoDoPorQue(x, linhas, fase, ritmos, prioridades, assuntos, planos, reta)} detalhes={calculoResumido(x, linhas, prioridades, assuntos)} />
        <ObjetivoDaSessaoCaixa aberto={objetivoAberto} alternar={() => setObjetivoAberto((v) => !v)} o={objetivo} />
        </div>
      </div>
      {resto.length > 0 && mostrarDepois > 0 && (
        <div className="proximo-depois">
          <div className="proximo-depois-titulo">{tenho ? `No resto dos ${tenho} min` : 'Depois'}</div>
          <ol>
            {resto.slice(0, mostrarDepois).map((y) => {
              const ly = linkDoItem(estado, y)
              return (
                <li key={y.chave}>
                  <span className="pd-txt">
                    {ly ? (
                      <a className="pd-link" href={ly} target="_blank" rel="noopener noreferrer" title="Abrir o caderno em outra aba">
                        <b>{emojiDoTitulo(y.titulo)} {y.titulo}</b>
                      </a>
                    ) : (
                      <b>{emojiDoTitulo(y.titulo)} {y.titulo}</b>
                    )}
                    <small>{y.detalhe}</small>
                    {y.frente !== 'erros' && <ParouEm materiaId={y.materiaId} soLer className="pequeno" />}
                    <TemposDoItem x={y} linhas={linhas} pequeno />
                  </span>
                  <span className="pd-min">{y.minutos} min</span>
                  {ly && (
                    <a
                      className="pd-abrir"
                      href={ly}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${rotuloDoLink(estado, y)}: ${y.titulo}`}
                      title={rotuloDoLink(estado, y)}
                    >
                      <IconeAbrir />
                    </a>
                  )}
                  <button type="button" className="pd-play" aria-label={`Iniciar ${y.titulo}`} onClick={() => iniciar(presetDaFila(y))}>
                    <IconePlay />
                  </button>
                </li>
              )
            })}
          </ol>
          {resto.length > mostrarDepois && <p className="discreto pd-mais">e mais {resto.length - mostrarDepois} na fila de hoje</p>}
        </div>
      )}
    </section>
  )
}

/** "Por que estudar isso agora?": resumo curto da escolha do Próximo; o cálculo completo fica num segundo toque. */
function PorQue({ aberto, alternar, motivos, detalhes }: { aberto: boolean; alternar: () => void; motivos: string[]; detalhes: string[] }) {
  const [verDetalhes, setVerDetalhes] = useState(false)
  if (!motivos.length) return null
  return (
    <div className="proximo-porque">
      <button type="button" className="link-discreto proximo-porque-botao" aria-expanded={aberto} onClick={alternar}>
        Por que estudar isso agora? {aberto ? '▴' : '▾'}
      </button>
      {aberto && (
        <>
          <ul className="proximo-porque-lista">
            {motivos.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          {detalhes.length > 0 && (
            <button type="button" className="link-discreto proximo-porque-botao" aria-expanded={verDetalhes} onClick={() => setVerDetalhes((v) => !v)}>
              Ver o cálculo {verDetalhes ? '▴' : '▾'}
            </button>
          )}
          {verDetalhes && (
            <ul className="proximo-porque-lista">
              {detalhes.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

/** Atalhos de tempo à vista no Hoje (o prompt do redesign pede 5, 10, 15, 30 e 60 min e um tempo personalizado). */
const ATALHOS_VISIVEIS = [5, 10, 15, 30, 60] as const

const CHAVE_BAIXA = 'buda:baixa-energia'
/** Baixa energia vale só para o dia em que foi ligada, neste aparelho (não muda rotina nem Ciclo). */
function lerBaixaEnergia(): boolean {
  try {
    return localStorage.getItem(CHAVE_BAIXA) === hojeDoApp()
  } catch {
    return false
  }
}
function gravarBaixaEnergia(ligada: boolean) {
  try {
    if (ligada) localStorage.setItem(CHAVE_BAIXA, hojeDoApp())
    else localStorage.removeItem(CHAVE_BAIXA)
  } catch {
    /* sem armazenamento: só não lembra */
  }
}

/** "Tenho X min": monta a sessão do tamanho do tempo livre agora, seguindo a fila do dia. Atalhos sempre à vista; "Outro" abre o campo. */
function TenhoAgora({
  tenho,
  escolher,
  total,
  baixa,
  alternarBaixa,
  frasesBaixa,
}: {
  tenho: number | null
  escolher: (v: number | null) => void
  total: number
  baixa: boolean
  alternarBaixa: () => void
  frasesBaixa: string[]
}) {
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState(false)
  const [outro, setOutro] = useState(false)
  const personalizado = tenho !== null && !(ATALHOS_VISIVEIS as readonly number[]).includes(tenho)
  const usar = (e: React.FormEvent) => {
    e.preventDefault()
    const v = lerTempoDigitado(texto)
    setErro(v === null)
    if (v !== null) escolher(v)
  }
  return (
    <div className="tenho-agora aberto" role="group" aria-labelledby="tenho-rotulo">
      <span className="tenho-rotulo" id="tenho-rotulo">
        Tempo disponível agora
      </span>
      <div className="atalhos">
        {ATALHOS_VISIVEIS.map((v) => (
          <button key={v} type="button" className={tenho === v ? 'ativo' : ''} aria-pressed={tenho === v} onClick={() => escolher(tenho === v ? null : v)}>
            {v} min
          </button>
        ))}
        <button type="button" className={personalizado ? 'ativo' : ''} aria-pressed={personalizado} aria-expanded={outro || personalizado} onClick={() => setOutro((v) => !v)}>
          Outro
        </button>
        {tenho !== null && (
          <button type="button" className="tenho-limpar" onClick={() => escolher(null)}>
            Dia todo
          </button>
        )}
      </div>
      {(outro || personalizado) && (
        <form className="tenho-outro" onSubmit={usar}>
          <label>
            <span>Outro tempo</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder={personalizado ? String(tenho) : 'min'}
              value={texto}
              aria-invalid={erro}
              onChange={(e) => {
                setTexto(e.target.value)
                setErro(false)
              }}
            />
          </label>
          <button type="submit" className={personalizado ? 'ativo' : ''}>
            Usar
          </button>
          {erro && <small role="alert">Digite os minutos, de 1 a 600.</small>}
        </form>
      )}
      <div className="atalhos">
        <button type="button" className={baixa ? 'ativo' : ''} aria-pressed={baixa} onClick={alternarBaixa}>
          Baixa energia hoje
        </button>
      </div>
      {baixa && frasesBaixa.map((f) => <p key={f} className="discreto tenho-nota">{f}</p>)}
      {tenho !== null && total > 0 && total < tenho && <p className="discreto tenho-nota">A fila de hoje cobre {total} min. O resto do tempo está livre.</p>}
    </div>
  )
}

/** Objetivo da sessão e como avaliar o resultado, recolhidos até o toque. */
function ObjetivoDaSessaoCaixa({ aberto, alternar, o }: { aberto: boolean; alternar: () => void; o: ObjetivoDaSessao }) {
  return (
    <div className="proximo-porque">
      <button type="button" className="link-discreto proximo-porque-botao" aria-expanded={aberto} onClick={alternar}>
        Objetivo e como avaliar {aberto ? '▴' : '▾'}
      </button>
      {aberto && (
        <dl className="proximo-objetivo">
          <dt>Objetivo</dt>
          <dd>{o.objetivo}</dd>
          <dt>Como avaliar</dt>
          <dd>{o.criterio}</dd>
        </dl>
      )}
    </div>
  )
}

/** Aviso de que os mínimos do Ciclo não cabem no tempo que resta, com o que fazer. Só dados reais. */
function AvisoDoTempo({ aviso }: { aviso: AvisoDeTempo }) {
  const [aberto, setAberto] = useState(false)
  return (
    <div className="aviso-tempo" role="status">
      <p>{textoDoAviso(aviso)}</p>
      <button type="button" className="link-discreto proximo-porque-botao" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        O que fazer {aberto ? '▴' : '▾'}
      </button>
      {aberto && (
        <ul className="proximo-porque-lista">
          {aviso.recomendacoes.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
