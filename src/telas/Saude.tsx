import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { hojeDoApp } from '../dados/hoje'
import { qualidadeDosDados } from '../dominio/qualidadeDados'
import { fmtMin, tempoAteProva, tempoConjunto } from '../dominio/tempoAteProva'
import { simularCargas } from '../dominio/simulacaoCarga'
import { saudeDaPreparacao, type Indicador, type SituacaoSaude } from '../dominio/saude'

const SELO: Record<SituacaoSaude, { texto: string; classe: string }> = {
  problema: { texto: 'Problema', classe: 'alerta' },
  atencao: { texto: 'Atenção', classe: 'atencao' },
  parcial: { texto: 'Parcial', classe: 'neutro' },
  'sem-dados': { texto: 'Sem dados', classe: 'neutro' },
  ok: { texto: 'Em dia', classe: 'bem' },
}

function CartaoIndicador({ i }: { i: Indicador }) {
  const s = SELO[i.situacao]
  return (
    <article className={`cartao saude-card saude-${i.situacao}`}>
      <div className="secao-titulo">
        <h2>{i.nome}</h2>
        <span className={`selo ${s.classe}`}>{s.texto}</span>
      </div>
      <p className="saude-resumo">{i.resumo}</p>
      {i.detalhes.length > 0 && (
        <ul className="saude-detalhes discreto">
          {i.detalhes.map((d, k) => (
            <li key={`${k}-${d}`}>{d}</li>
          ))}
        </ul>
      )}
      {i.acao && (
        <Link to={i.acao.rota} className={`botao ${i.situacao === 'problema' ? '' : 'secundario'}`}>
          {i.acao.texto} →
        </Link>
      )}
    </article>
  )
}

/** Visão única da preparação: cada indicador, o que está errado e a tela que resolve. */
export function Saude() {
  const { estado, cofre } = useEstado()
  const hoje = hojeDoApp()
  const saude = useMemo(() => saudeDaPreparacao(estado, hoje), [estado, hoje])
  const c = saude.contagem
  const pedem = c.problema + c.atencao
  const [todas, setTodas] = useState(false)
  const qualidade = useMemo(() => qualidadeDosDados(estado, hoje), [estado, hoje])
  const tempo = useMemo(() => tempoAteProva(estado, hoje), [estado, hoje])
  const cargas = useMemo(() => simularCargas(estado, hoje), [estado, hoje])
  const conjunto = useMemo(() => tempoConjunto(cofre, hoje), [cofre, hoje])
  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{estado.parametros.concurso}</div>
          <h1>Saúde da preparação</h1>
        </div>
      </header>
      <IntroTela id="saude" titulo="Onde a preparação precisa de ajuda">
        <p>
          Dez verificações com os mesmos cálculos das outras telas, dos pontos que mais pedem ação para os que estão em dia. Cada problema traz o atalho para a tela que resolve. Quando
          faltam dados, o indicador diz isso em vez de apontar um problema. Os números são estimativas, não garantias.
        </p>
      </IntroTela>

      <section className="cartao saude-resumo-geral" aria-live="polite">
        <b>{pedem === 0 ? 'Nenhum ponto pedindo ação agora.' : `${pedem} ${pedem === 1 ? 'ponto pede' : 'pontos pedem'} ação.`}</b>
        <span className="discreto">
          {c.problema} {c.problema === 1 ? 'problema' : 'problemas'} · {c.atencao} {c.atencao === 1 ? 'atenção' : 'atenções'} · {c.parcial} {c.parcial === 1 ? 'parcial' : 'parciais'} · {c['sem-dados']} sem dados · {c.ok} em dia
          {saude.diasProva !== null && ` · prova em ${saude.diasProva} ${saude.diasProva === 1 ? 'dia' : 'dias'}`}
        </span>
      </section>


      {conjunto && (
        <section className="cartao" id="tempo-conjunto">
          <div className="secao-titulo">
            <h2>Tempo até as provas em foco</h2>
            <span className="chip">{conjunto.linhas.length} concursos</span>
          </div>
          {conjunto.frases.map((f) => (
            <p key={f} className="discreto">{f}</p>
          ))}
          <ul className="lista-simples">
            {conjunto.linhas.map((l) => (
              <li key={l.id}>
                <strong>{l.nome}</strong> · prova em {l.dias} {l.dias === 1 ? 'dia' : 'dias'}: pede {fmtMin(l.necessario)} (com as anteriores, {fmtMin(l.acumulado)}) e há {fmtMin(l.disponivelAte)} livres.{' '}
                <span className="discreto">{l.cabe ? `Sobra ${fmtMin(l.folga)}.` : `Falta ${fmtMin(-l.folga)}.`}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tempo && (
        <section className="cartao" id="tempo">
          <div className="secao-titulo">
            <h2>Tempo até a prova</h2>
            <span className="chip">{tempo.dias} {tempo.dias === 1 ? 'dia' : 'dias'}</span>
          </div>
          {tempo.frases.map((f) => (
            <p key={f} className="discreto">{f}</p>
          ))}
          {tempo.emRisco.length > 0 && <p className="discreto">Blocos abaixo da nota mínima na Nota simulada: {tempo.emRisco.join(', ')}. Os mínimos dessas matérias vêm primeiro.</p>}
          {tempo.demandas.length === 0 ? (
            <p className="vazio">Nenhuma pendência medida: os mínimos do Ciclo estão feitos e não há plano de recuperação.</p>
          ) : (
            <ol className="ma-lista">
              {(todas ? tempo.demandas : tempo.demandas.slice(0, 8)).map((d) => (
                <li key={d.ordem} className="ma-linha">
                  <div className="ma-cab">
                    <b className="ma-nome">{d.titulo}</b>
                    <span className={`chip${d.minutos !== null && d.cabe < d.minutos ? '' : ' primaria'}`}>
                      {d.minutos === null ? 'sem estimativa' : d.cabe >= d.minutos ? 'cabe' : d.cabe > 0 ? 'cabe em parte' : 'sem tempo'}
                    </span>
                  </div>
                  <span className="discreto ma-detalhe">
                    {d.minutos === null ? 'Sem simulado registrado não há duração para estimar. Registre um em Simulados.' : `${fmtMin(d.minutos)}${d.cabe < d.minutos && d.cabe > 0 ? `, ${fmtMin(d.cabe)} cabem` : ''}`}
                  </span>
                </li>
              ))}
            </ol>
          )}
          {tempo.demandas.length > 8 && (
            <button type="button" className="botao secundario pequeno" onClick={() => setTodas((v) => !v)}>
              {todas ? 'Mostrar menos' : `Ver as ${tempo.demandas.length} pendências`}
            </button>
          )}
          {cargas && (
            <details>
              <summary>E se eu estudasse mais por dia?</summary>
              <ul className="saude-detalhes discreto">
                {cargas.map((c) => (
                  <li key={c.minutosPorDia}>
                    <b>{fmtMin(c.minutosPorDia)} por dia:</b> {fmtMin(c.disponivel)} livres para {fmtMin(c.necessario)} pedidos.{' '}
                    {c.cabe ? `Cabe${c.incompleto ? ', mas o esforço total ainda é desconhecido' : ''}.` : `Falta ${fmtMin(c.falta)}${c.semTempo.length ? `; sem tempo: ${c.semTempo.slice(0, 2).join('; ')}` : ''}.`}
                  </li>
                ))}
              </ul>
              <p className="discreto">Simulação: hipótese de quanto estudar nos dias com estudo. Nada disso muda o seu plano.</p>
            </details>
          )}
          <p className="discreto">Conta feita só com a rotina e os registros reais, sem simular horas que você não tem. Estimativa, não garantia.</p>
        </section>
      )}

      <section className="cartao" id="qualidade">
        <div className="secao-titulo">
          <h2>Qualidade dos dados</h2>
          <span className="chip" title="Mede quanto da base de dados existe. Não é a chance de aprovação.">Completude dos dados: {qualidade.confianca}{qualidade.indice !== null ? ` (${Math.round(qualidade.indice * 100)}%)` : ''}</span>
        </div>
        <ul className="saude-detalhes discreto">
          {qualidade.medidas.map((m) => (
            <li key={m.id}>
              <b>{m.nome}{m.valor !== null ? `: ${Math.round(m.valor * 100)}%` : ''}.</b> {m.texto}
            </li>
          ))}
        </ul>
        {qualidade.pendencias.length > 0 ? (
          <>
            <h3>O que mais limita as recomendações</h3>
            <ol className="ma-lista">
              {qualidade.pendencias.map((p) => (
                <li key={p.id} className="ma-linha">
                  <span className="ma-detalhe">{p.texto}</span>
                  <Link to={p.acao.rota} className="botao secundario pequeno">
                    {p.acao.texto} →
                  </Link>
                </li>
              ))}
            </ol>
            <p className="discreto">Ordenado pelo quanto cada ponto melhora a confiança do planejamento (peso da medida × o que falta para 100%).</p>
          </>
        ) : (
          <p className="vazio">Nenhuma pendência de dados relevante agora.</p>
        )}
      </section>

      <div className="grade duas saude-grade">
        {saude.indicadores.map((i) => (
          <CartaoIndicador key={i.id} i={i} />
        ))}
      </div>
    </>
  )
}
