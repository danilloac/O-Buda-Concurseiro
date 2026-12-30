import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { useVisaoConcursos } from '../dados/visaoConcursos'
import { IntroTela } from '../componentes/Ajuda'
import { hojeDoApp } from '../dados/hoje'
import {
  FATOR_PRIORIDADE,
  NOME_PRIORIDADE,
  configVazia,
  corrigirLigacao,
  decidirLigacao,
  descreverPlano,
  esquecerDecisao,
  ligacoesDosPlanos,
  rankingDosConcursos,
  tempoDosConcursos,
  type LigacaoDoPar,
  type PontaResolvida,
} from '../dominio/multiConcurso'
import { planosEmEspera, planosSemEspera, trocarPlano } from '../dominio/planos'
import { EstadoDominio, type DadosDoDominio } from '../componentes/EstadoDominio'
import type { ConfigConcursos, EstadoApp, PrioridadeConcurso } from '../dominio/tipos'

const num = (v: number, casas = 2) => v.toFixed(casas).replace('.', ',')
const pct = (v: number) => `${Math.round(v * 100)}%`
const MOSTRAR = 10

/** Estudo para vários concursos: quais estudar juntos, que assuntos se repetem entre os editais e onde estudar primeiro. */
export function Concursos() {
  const { cofre, atualizarCofre } = useEstado()
  const visao = useVisaoConcursos()
  const hoje = hojeDoApp()
  const ir = useNavigate()
  const k = cofre.concursos
  const planos = planosSemEspera(cofre)
  const emEspera = planosEmEspera(cofre)
  const ativoId = cofre.atual.planoId ?? 'principal'
  const emFoco = new Set(k?.emFoco ?? [])
  const mudar = (f: (c: ConfigConcursos) => ConfigConcursos) => atualizarCofre((c) => ({ ...c, concursos: f(c.concursos ?? configVazia()) }))

  const descritos = planos.map((e) => descreverPlano(e, k, hoje))
  const marcados = descritos.filter((p) => emFoco.has(p.id))
  // Mesmo fora do modo "vários" (plano ativo não marcado), as ligações dos marcados aparecem para conferir.
  const paraLigar = useMemo(() => marcados.map((p) => p.estado), [marcados])
  const ligacoes = useMemo(() => (visao.multi ? visao.ligacoes : ligacoesDosPlanos(paraLigar, k)), [visao, paraLigar, k])
  const ranking = useMemo(() => rankingDosConcursos(visao, hoje), [visao, hoje])
  const [tudo, setTudo] = useState(false)

  const alternar = (id: string) =>
    mudar((c) => ({ ...c, emFoco: c.emFoco.includes(id) ? c.emFoco.filter((x) => x !== id) : [...c.emFoco, id] }))
  const prioridade = (id: string, v: PrioridadeConcurso) => mudar((c) => ({ ...c, prioridade: { ...c.prioridade, [id]: v } }))

  const pendentes = ligacoes.filter((l) => l.situacao === 'pendente')
  const valem = ligacoes.filter((l) => l.situacao === 'automatica' || l.situacao === 'confirmada')
  const desfeitas = ligacoes.filter((l) => l.situacao === 'desfeita')
  const itensDe = (e: EstadoApp | undefined, materiaId: string): PontaResolvida[] =>
    e
      ? e.editalItens
          .filter((i) => i.materiaId === materiaId)
          .map((i) => ({ planoId: e.planoId ?? 'principal', nomePlano: e.parametros.concurso, n: i.n, item: i.item, materiaId: i.materiaId, materia: '' }))
      : []

  const confirmar = (l: LigacaoDoPar) => mudar((c) => decidirLigacao(c, l, 'confirmada'))
  const desfazer = (l: LigacaoDoPar) => mudar((c) => decidirLigacao(c, l, 'desfeita'))
  const refazer = (l: LigacaoDoPar) => mudar((c) => esquecerDecisao(c, l.chave))

  const Linha = ({ l }: { l: LigacaoDoPar }) => {
    const eb = planos.find((e) => (e.planoId ?? 'principal') === l.b.planoId)
    const opcoes = itensDe(eb, l.b.materiaId)
    return (
      <li className="conc-ligacao">
        <div className="conc-par">
          <span>
            <small className="discreto">{l.a.nomePlano}</small>
            <b>{l.a.item}</b>
          </span>
          <span aria-hidden="true">↔</span>
          <span>
            <small className="discreto">{l.b.nomePlano}</small>
            <b>{l.b.item}</b>
          </span>
        </div>
        <span className="discreto">
          {l.a.materia}
          {l.situacao === 'automatica' && ' · mesmo texto nos dois editais'}
          {l.situacao === 'pendente' && ` · parecidos pelo nome (${pct(l.nota)}), ainda não contam`}
          {l.situacao === 'confirmada' && (l.origem === 'manual' ? ' · ligado por você' : ' · confirmado por você')}
          {l.situacao === 'desfeita' && ' · desfeita por você'}
        </span>
        <div className="conc-acoes">
          {l.situacao === 'pendente' && (
            <>
              <button type="button" className="botao pequeno" onClick={() => confirmar(l)}>
                É o mesmo assunto
              </button>
              <label className="eg-select">
                <span className="discreto">Outro item:</span>
                <select
                  value=""
                  aria-label={`Trocar o item de ${l.b.nomePlano} ligado a ${l.a.item}`}
                  onChange={(ev) => {
                    const alvo = opcoes.find((o) => String(o.n) === ev.target.value)
                    if (alvo) mudar((c) => corrigirLigacao(c, l, alvo))
                  }}
                >
                  <option value="">escolher…</option>
                  {opcoes.map((o) => (
                    <option key={o.n} value={o.n}>
                      {o.item}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="botao secundario pequeno" onClick={() => desfazer(l)}>
                Não é o mesmo
              </button>
            </>
          )}
          {(l.situacao === 'automatica' || l.situacao === 'confirmada') && (
            <button type="button" className="botao secundario pequeno" onClick={() => desfazer(l)}>
              Desfazer ligação
            </button>
          )}
          {l.situacao === 'desfeita' && (
            <button type="button" className="botao secundario pequeno" onClick={() => refazer(l)}>
              Voltar ao que o app sugere
            </button>
          )}
        </div>
      </li>
    )
  }

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Vários concursos ao mesmo tempo</div>
          <h1>Concursos</h1>
        </div>
      </header>
      <IntroTela id="concursos" titulo="Estudando para mais de um concurso?">
        <p>
          Marque os planos que quer estudar juntos. Assuntos que se repetem entre os editais passam a ser lidos nos dois: o que você já estudou em um conta no outro, sem copiar registro nenhum, e a
          escolha do dia considera o ganho de pontos de todos os concursos marcados. Com um concurso só, tudo funciona como antes. Ligação só pelo nome parecido espera a sua confirmação.
        </p>
      </IntroTela>

      <section className="cartao">
        <div className="secao-titulo">
          <h2>Concursos em foco</h2>
        </div>
        <ul className="conc-lista">
          {descritos.map((p) => {
            const marcado = emFoco.has(p.id)
            return (
              <li key={p.id} className={`conc-item${marcado ? ' marcado' : ''}`}>
                <button type="button" className={`check${marcado ? ' feito' : ''}`} aria-pressed={marcado} onClick={() => alternar(p.id)}>
                  <span className="caixa">{marcado ? '✓' : ''}</span> <b>{p.nome}</b>
                  {p.id === ativoId && <span className="chip primaria">ativo</span>}
                </button>
                <span className="discreto">
                  {p.encerrado ? 'Prova já passou: fica de fora da conta' : p.dias === null ? 'Sem prova marcada' : `Prova em ${p.dias} ${p.dias === 1 ? 'dia' : 'dias'}`}
                  {marcado && !p.encerrado && ` · peso ${num(p.fator, 2)}`}
                </span>
                <label className="eg-select">
                  <span className="discreto">Prioridade:</span>
                  <select value={p.prioridade} onChange={(ev) => prioridade(p.id, ev.target.value as PrioridadeConcurso)} aria-label={`Prioridade de ${p.nome}`}>
                    {(Object.keys(NOME_PRIORIDADE) as PrioridadeConcurso[]).map((v) => (
                      <option key={v} value={v}>
                        {NOME_PRIORIDADE[v]} (×{num(FATOR_PRIORIDADE[v], 1)})
                      </option>
                    ))}
                  </select>
                </label>
              </li>
            )
          })}
        </ul>
        {emEspera.length > 0 && (
          <p className="discreto">
            Em espera, fora desta conta: {emEspera.map((e) => e.parametros.concurso || 'Sem nome').join(', ')}. Retome na tela{' '}
            <Link to="/planos">Planos</Link> para marcar.
          </p>
        )}
        <p className="discreto">
          {visao.multi
            ? `Estudando ${visao.planos.length} concursos juntos. O Hoje continua sendo do plano ativo, com o ganho dos outros somado nos assuntos em comum.`
            : marcados.length >= 2 && !emFoco.has(ativoId)
              ? 'O plano ativo não está entre os marcados: marque-o ou troque de plano para os concursos valerem juntos.'
              : 'Marque pelo menos dois planos (incluindo o ativo) para estudar juntos. Peso = prioridade × urgência da prova (quanto mais perto, mais pesa).'}
        </p>
      </section>

      {marcados.length >= 2 && (
        <section className="cartao">
          <div className="secao-titulo">
            <h2>Como o tempo é contado</h2>
          </div>
          <p className="discreto">
            O tempo estudado fica só no plano em que foi registrado: nenhum minuto é copiado para o outro concurso. Num assunto em comum, o outro plano aproveita o <b>domínio</b> (acertos e erros), não o tempo
            do Ciclo, então nada conta duas vezes. {valem.length > 0 ? `Hoje há ${valem.length} ${valem.length === 1 ? 'assunto ligado' : 'assuntos ligados'} entre os concursos.` : 'Ainda não há assuntos ligados.'}
          </p>
          <ul className="conc-lista">
            {tempoDosConcursos(marcados).map((t) => (
              <li key={t.id} className="conc-item">
                <b>{t.nome}</b>
                <span className="discreto">
                  {t.noCiclo} min no Ciclo deste plano, de {t.idealDoCiclo} min ideais
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {marcados.length >= 2 && (
        <section className="cartao">
          <div className="secao-titulo">
            <h2>Assuntos em comum</h2>
            <span className="chip">{valem.length} ligados</span>
          </div>
          {ligacoes.length === 0 && <p className="vazio">Nenhum assunto parecido encontrado entre os editais marcados. Se as matérias têm nomes diferentes nos editais, ajuste o nome em Matérias.</p>}
          {pendentes.length > 0 && (
            <>
              <h3>Esperando a sua confirmação ({pendentes.length})</h3>
              <ul className="conc-ligacoes">{pendentes.slice(0, tudo ? undefined : MOSTRAR).map((l) => <Linha key={l.chave} l={l} />)}</ul>
            </>
          )}
          {valem.length > 0 && (
            <>
              <h3>Valendo na conta ({valem.length})</h3>
              <ul className="conc-ligacoes">{valem.slice(0, tudo ? undefined : MOSTRAR).map((l) => <Linha key={l.chave} l={l} />)}</ul>
            </>
          )}
          {desfeitas.length > 0 && (
            <>
              <h3>Desfeitas ({desfeitas.length})</h3>
              <ul className="conc-ligacoes">{desfeitas.slice(0, tudo ? undefined : MOSTRAR).map((l) => <Linha key={l.chave} l={l} />)}</ul>
            </>
          )}
          {ligacoes.length > MOSTRAR && (
            <button type="button" className="botao secundario pequeno" onClick={() => setTudo((v) => !v)}>
              {tudo ? 'Mostrar menos' : `Ver todas as ${ligacoes.length}`}
            </button>
          )}
        </section>
      )}

      {visao.multi && (
        <section className="cartao">
          <div className="secao-titulo">
            <h2>Onde estudar primeiro</h2>
          </div>
          <p className="discreto">
            Ganho estimado de nota por hora, somando os concursos em que o assunto cai (cada um pelo seu peso) e contando o esforço uma vez só. São estimativas, não garantias.
          </p>
          {ranking.length === 0 ? (
            <p className="vazio">Sem assuntos com ganho calculado ainda. Importe o edital e as provas anteriores de cada plano.</p>
          ) : (
            <ol className="ma-lista">
              {ranking.slice(0, 12).map((r) => {
                const noAtivo = r.em.some((x) => x.planoId === ativoId)
                const outro = r.em[0]
                return (
                  <li key={`${r.em[0].planoId}-${r.em[0].n}`} className="ma-linha">
                    <div className="ma-cab">
                      <b className="ma-nome">{r.item}</b>
                      {r.compartilhado && <span className="chip primaria">{r.em.length} concursos</span>}
                      {r.provisorio && <span className="chip">provisório</span>}
                    </div>
                    <span className="discreto ma-detalhe">
                      {r.materia} · {num(r.porHora)} ponto/h
                    </span>
                    <span className="ma-detalhe ma-estados">
                      {r.em.map((x) => (
                        <span key={x.planoId} className="ma-estado-plano">
                          <span className="discreto">{x.nome}:</span> <EstadoDominio d={{ estado: x.estado as DadosDoDominio['estado'], estimado: x.estimado, resolvidas: x.resolvidas }} forma="chip" />
                        </span>
                      ))}
                    </span>
                    {!noAtivo && (
                      <button
                        type="button"
                        className="botao secundario pequeno"
                        onClick={() => (atualizarCofre((c) => trocarPlano(c, outro.planoId)), ir('/'))}
                      >
                        Trocar para {outro.nome}
                      </button>
                    )}
                  </li>
                )
              })}
            </ol>
          )}
        </section>
      )}
    </>
  )
}
