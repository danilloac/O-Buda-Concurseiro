import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { dataCurta, hojeISO } from '../dominio/datas'
import { encerrarRecuperacao, iniciarRecuperacao, planosDeRecuperacao, type PlanoRecuperacao, type Prioridade } from '../dominio/recuperacao'
import { adicionarNaRevisao, estaNaRevisao } from '../dominio/revisao'

const PRIORIDADE: Record<Prioridade, { texto: string; classe: string }> = {
  alta: { texto: 'Prioridade alta', classe: 'alerta' },
  media: { texto: 'Prioridade média', classe: 'atencao' },
  baixa: { texto: 'Prioridade baixa', classe: 'neutro' },
}
const pct = (v: number) => `${Math.round(v * 100)}%`
const num = (v: number) => v.toFixed(2).replace('.', ',')

function CartaoPlano({ p, materia }: { p: PlanoRecuperacao; materia: string }) {
  const { estado, atualizar } = useEstado()
  const hoje = hojeISO()
  const pr = PRIORIDADE[p.prioridade]
  const g = p.progresso
  const naRevisao = estaNaRevisao(estado.revisao, materia, p.item)
  return (
    <article className="cartao plano-rec">
      <div className="secao-titulo">
        <h2>{p.item}</h2>
        <span className="atalhos-selos">
          <span className={`selo ${pr.classe}`}>{pr.texto}</span>
          {p.provisorio && <span className="chip" title="Poucas questões ou poucos erros com causa marcada: o plano pode mudar.">provisório</span>}
        </span>
      </div>
      <p className="discreto">{materia}</p>
      <dl className="plano-dados">
        <dt>Problema</dt>
        <dd>{p.problema}</dd>
        <dt>Causa provável</dt>
        <dd>{p.causaTexto}</dd>
        <dt>Atividades · {p.minutos} min</dt>
        <dd>
          <ol className="plano-ativ">
            {p.atividades.map((a) => (
              <li key={a.titulo}>
                <b>{a.titulo}</b> <span className="discreto">({a.minutos} min)</span>
                <br />
                <span className="discreto">{a.como}</span>
              </li>
            ))}
          </ol>
        </dd>
        <dt>Meta</dt>
        <dd>
          Acerto de {p.metaDe === null ? 'sem dado' : pct(p.metaDe)} para {pct(p.metaPara)}. Ganho estimado de {num(p.ganho)} ponto na nota, cerca de {num(p.porHora)} por hora (estimativa, não garantia).
        </dd>
        <dt>Reavaliação</dt>
        <dd>{p.reavaliacao}</dd>
        <dt>Prazo sugerido</dt>
        <dd>{dataCurta(p.prazo)}</dd>
      </dl>
      {g && (
        <p className={`plano-progresso ${g.situacao}`} role="status">
          {g.situacao === 'atingida' && `Meta atingida: ${pct(g.acerto ?? 0)} em ${g.feitas} questões novas desde ${dataCurta(g.desde)}.`}
          {g.situacao === 'nao-atingida' && `Meta não atingida: ${pct(g.acerto ?? 0)} em ${g.feitas} questões novas. Reveja a causa dos erros e a intervenção.`}
          {g.situacao === 'vencido' && `Prazo de ${dataCurta(g.prazo)} passou com ${g.feitas} de ${p.questoesReavaliacao} questões novas.`}
          {g.situacao === 'andamento' && `Em andamento desde ${dataCurta(g.desde)}: ${g.feitas} de ${p.questoesReavaliacao} questões novas para reavaliar.`}
        </p>
      )}
      <div className="acoes-form">
        {!g ? (
          <button type="button" className="botao" onClick={() => atualizar((e) => iniciarRecuperacao(e, p, hoje))}>
            Seguir este plano
          </button>
        ) : (
          <button type="button" className="botao secundario" onClick={() => atualizar((e) => encerrarRecuperacao(e, p.chave))}>
            {g.situacao === 'andamento' ? 'Parar de seguir' : 'Encerrar plano'}
          </button>
        )}
        {p.causa === 'esquecimento' &&
          (naRevisao ? (
            <span className="chip">Na revisão</span>
          ) : (
            <button type="button" className="botao secundario" onClick={() => atualizar((e) => adicionarNaRevisao(e, { materia, topico: p.item, acumulado: p.metaDe, incidencia: '' }, hoje))}>
              + Revisão
            </button>
          ))}
      </div>
    </article>
  )
}

/** Planos de recuperação dos assuntos fracos que mais rendem pontos, ligados ao motor do Próximo. */
export function Recuperacao() {
  const { estado } = useEstado()
  const hoje = hojeISO()
  const planos = useMemo(() => planosDeRecuperacao(estado, hoje), [estado, hoje])
  const nomes = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const semCausa = planos.filter((p) => p.causa === null).length
  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{estado.parametros.concurso}</div>
          <h1>Planos de recuperação</h1>
        </div>
      </header>
      <IntroTela id="recuperacao" titulo="Um plano para cada ponto fraco">
        <p>
          Os planos saem dos assuntos <b>críticos ou fracos</b> que mais rendem pontos por hora, os mesmos da <Link to="/matriz-assuntos">Matriz de assuntos</Link>. A intervenção
          depende da causa que você marcou nos erros (<Link to="/erros">Erros</Link> ou ao lançar questões). Sem causa marcada, o plano diz isso e começa por um diagnóstico. O assunto do
          plano aparece no Próximo, dentro do tempo que ele já reservou: o plano não cria tempo extra. Os números são estimativas.
        </p>
      </IntroTela>
      {planos.length === 0 ? (
        <section className="cartao vazio-grande">
          <h2>Nenhum ponto fraco com plano</h2>
          <p className="discreto">
            Um plano aparece quando um assunto do edital fica crítico ou fraco com questões suficientes e ainda rende pontos na nota. Importe o edital, ligue os tópicos do Tec
            em <Link to="/equivalencias">Tec × edital</Link> e lance questões.
          </p>
        </section>
      ) : (
        <>
          {semCausa > 0 && (
            <p className="discreto" style={{ marginBottom: 12 }}>
              {semCausa} de {planos.length} planos sem causa informada. Marque a causa dos erros em <Link to="/erros">Erros</Link> para a intervenção ficar mais certeira.
            </p>
          )}
          <div className="grade duas">
            {planos.map((p) => (
              <CartaoPlano key={p.chave} p={p} materia={nomes.get(p.materiaId) ?? p.materiaId} />
            ))}
          </div>
        </>
      )}
    </>
  )
}
