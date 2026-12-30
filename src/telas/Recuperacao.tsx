import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { dataCurta } from '../dominio/datas'
import { hojeDoApp } from '../dados/hoje'
import { somarDias } from '../dominio/evolucao'
import { SinaisEPrerequisitos } from '../componentes/SinaisEPrerequisitos'
import { adiarRecuperacao, encerrarRecuperacao, iniciarRecuperacao, recusarRecuperacao, planosDeDiagnostico, planosDeRecuperacao, type PlanoDiagnostico, type PlanoRecuperacao, type Prioridade } from '../dominio/recuperacao'
import { assuntosDoEstado } from '../dominio/dominioAssunto'
import { adicionarNaRevisao, estaNaRevisao } from '../dominio/revisao'
import { infoDaCausa, tagsDe } from '../dominio/causasErros'
import { protocoloPorId } from '../dominio/aprendizado/protocolos'
import { encerrarAgora } from '../dominio/aprendizado/intervencoes'

const PRIORIDADE: Record<Prioridade, { texto: string; classe: string }> = {
  alta: { texto: 'Prioridade alta', classe: 'alerta' },
  media: { texto: 'Prioridade média', classe: 'atencao' },
  baixa: { texto: 'Prioridade baixa', classe: 'neutro' },
}
const pct = (v: number) => `${Math.round(v * 100)}%`
const num = (v: number, casas = 2) => v.toFixed(casas).replace('.', ',')
/** Retorno por hora costuma ser pequeno: três casas para não virar 0,00 nem 0,04 por arredondamento. */
const numH = (v: number) => num(v, v > 0 && v < 0.1 ? 3 : 2)

function CartaoPlano({ p, materia }: { p: PlanoRecuperacao; materia: string }) {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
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
        <dt>Atividades · {p.minutos} min no total</dt>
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
          Acerto de {p.metaDe === null ? 'sem dado' : pct(p.metaDe)} para {pct(p.metaPara)}.
        </dd>
        <dt>Retorno do plano</dt>
        <dd>
          Ganho potencial de {num(p.ganho)} ponto na nota se chegar à meta; provável ao reavaliar, cerca de {num(p.ganhoProvavel.valor)} (faixa de {num(p.ganhoProvavel.min)} a {num(p.ganhoProvavel.max)}). Dividido pelas {num(p.minutos / 60, 1)} h do plano, com a reavaliação de {p.minutosReavaliacao} min incluída, dá cerca de {numH(p.porHora)} ponto por hora do plano. Estimativa, não garantia.
          <br />
          <span className="discreto">Para comparar: o assunto, numa intervenção genérica (uma sessão de teoria e as inéditas), rende cerca de {numH(p.porHoraOportunidade)} por hora. É outra conta, e a fila usa a do plano quando há plano.</span>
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
          {g.situacao === 'a-confirmar' && `Meta batida (${pct(g.acerto ?? 0)} em ${g.feitas} questões novas), mas só em um dia. O plano só termina quando a meta se repetir em outro dia: melhora de uma sessão só não prova que o assunto firmou.`}
          {g.situacao === 'andamento' && `Em andamento desde ${dataCurta(g.desde)}: ${g.feitas} de ${p.questoesReavaliacao} questões novas para reavaliar.`}
        </p>
      )}
      {g && g.brutas > 0 && (
        <p className="discreto">
          Acerto bruto desde {dataCurta(g.desde)}: {pct(g.acertosBrutos / g.brutas)} em {g.brutas} questões
          {g.refeitas > 0 ? `, das quais ${g.refeitas} refeitas (prática repetida, que não prova aprendizagem nova)` : ''}. Só as inéditas contam para a meta do plano: {g.feitas} de {p.questoesReavaliacao}
          {g.acerto !== null ? `, com ${pct(g.acerto)} de acerto` : ''}. Questões que você não marcou como refeitas entram como inéditas: informe as refeitas ao registrar.
        </p>
      )}
      <div className="acoes-form">
        {!g ? (
          <>
            <button type="button" className="botao" onClick={() => atualizar((e) => iniciarRecuperacao(e, p, hoje))}>
              Seguir este plano
            </button>
            {!p.recusado && (
              <>
                <button type="button" className="botao secundario" onClick={() => atualizar((e) => adiarRecuperacao(e, p.chave, somarDias(hoje, 7)))}>
                  Adiar 7 dias
                </button>
                <button type="button" className="botao secundario" onClick={() => atualizar((e) => recusarRecuperacao(e, p.chave))}>
                  Recusar
                </button>
              </>
            )}
            {p.recusado && <span className="chip">Recusado: não volta sozinho</span>}
            {p.adiadoAte && <span className="chip">Adiado até {dataCurta(p.adiadoAte)}</span>}
          </>
        ) : (
          <button type="button" className="botao secundario" onClick={() => atualizar((e) => encerrarRecuperacao(e, p.chave))}>
            {g.situacao === 'andamento' || g.situacao === 'a-confirmar' ? 'Parar de seguir' : 'Encerrar plano'}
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

function CartaoDiagnostico({ p, materia }: { p: PlanoDiagnostico; materia: string }) {
  const pr = PRIORIDADE[p.prioridade]
  return (
    <article className="cartao plano-rec plano-diag">
      <div className="secao-titulo">
        <h2>{p.item}</h2>
        <span className="atalhos-selos">
          <span className={`selo ${pr.classe}`}>{pr.texto}</span>
          <span className="chip" title="Sem questões suficientes: o plano é para descobrir o nível, não para recuperar.">sem diagnóstico</span>
        </span>
      </div>
      <p className="discreto">{materia}</p>
      <dl className="plano-dados">
        <dt>Problema</dt>
        <dd>
          Ainda não dá para saber seu nível neste assunto ({p.resolvidas} {p.resolvidas === 1 ? 'questão registrada' : 'questões registradas'}). Ele cai na prova: {p.incidencia}.
        </dd>
        <dt>Atividade · {p.minutos} min</dt>
        <dd>
          <b>Resolver {p.questoes} questões inéditas do assunto</b> e registrar o resultado (e a causa dos erros, se houver). Cabe na passada que o dia já reserva a esta matéria: não cria tempo extra.
        </dd>
        <dt>Critério</dt>
        <dd>{p.criterio}</dd>
        <dt>Retorno</dt>
        <dd>
          Se o acerto estiver abaixo da meta, o ganho potencial é de {num(p.ganho)} ponto na nota. Uma intervenção completa no assunto rende cerca de {numH(p.porHoraOportunidade)} ponto por hora (oportunidade do assunto, não o retorno deste diagnóstico: o plano concreto sai depois do diagnóstico). Estimativa, não garantia.
        </dd>
      </dl>
    </article>
  )
}

/** Planos de recuperação dos assuntos fracos que mais rendem pontos, ligados ao motor do Próximo. */
export function Recuperacao() {
  const { estado } = useEstado()
  const hoje = hojeDoApp()
  const planos = useMemo(() => planosDeRecuperacao(estado, hoje), [estado, hoje])
  const diagnosticos = useMemo(() => planosDeDiagnostico(estado, assuntosDoEstado(estado, hoje)), [estado, hoje])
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
          Os planos saem dos assuntos <b>críticos ou fracos</b> que mais rendem pontos por hora, os mesmos da <Link to="/central?aba=prioridades">Prioridades da Central de Inteligência</Link>. A intervenção
          depende da causa que você marcou nos erros (<Link to="/erros">Erros</Link> ou ao lançar questões). Sem causa marcada, o plano diz isso e começa por um diagnóstico. O assunto do
          plano aparece no Próximo, dentro do tempo que ele já reservou: o plano não cria tempo extra. Os números são estimativas.
        </p>
        <p>
          <b>Como dar o plano por feito:</b> não há botão de concluir. Primeiro toque em <b>Seguir este plano</b> no cartão: só as questões <b>inéditas</b> feitas depois disso contam. O plano fecha sozinho
          quando chega ao número de questões da reavaliação e a meta de acerto se repete em dois dias diferentes. O resultado vai para <b>Resultados dos planos</b>, no fim da tela. Se desistir, use <b>Parar de seguir</b>.
        </p>
        <ul>
          <li>
            <b>Questões:</b> pode lançar à mão em <Link to="/registrar">Registrar</Link>, com o <b>tópico do assunto</b>. Quando o app ler o Tec, ele reconhece o que você já lançou e não conta de novo.
            Se fez as questões fora do Tec, marque <b>Feito fora do Tec</b> no lançamento. Marque como <b>refeitas</b> as que já tinha feito.
          </li>
          <li>
            <b>Dois dias diferentes:</b> as questões lidas do Tec entram com a data da leitura, não a do dia em que você as fez. Lançadas à mão, valem na data que você escolher.
          </li>
        </ul>
      </IntroTela>
      {diagnosticos.length > 0 && (
        <>
          <h2 className="plano-sec">Descobrir o nível</h2>
          <p className="discreto" style={{ marginBottom: 12 }}>
            Assuntos que caem na prova e ainda não têm questões para saber seu nível. No máximo um por matéria e cinco no total, cada um dentro da passada de 15 a 60 min do dia.
          </p>
          <div className="grade duas" style={{ marginBottom: 20 }}>
            {diagnosticos.map((p) => (
              <CartaoDiagnostico key={p.chave} p={p} materia={nomes.get(p.materiaId) ?? p.materiaId} />
            ))}
          </div>
        </>
      )}
      {planos.length > 0 && diagnosticos.length > 0 && <h2 className="plano-sec">Recuperar pontos fracos</h2>}
      {planos.length === 0 && diagnosticos.length > 0 ? null : planos.length === 0 ? (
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
      <Resultados />
      <TentativasDeMetodo />
      <SinaisEPrerequisitos />
    </>
  )
}

/** Planos que chegaram ao fim: ficam guardados mesmo depois de o assunto sair dos pontos fracos. */
function Resultados() {
  const { estado } = useEstado()
  const lista = [...(estado.resultadosRecuperacao ?? [])].sort((a, b) => b.fechadoEm.localeCompare(a.fechadoEm))
  if (!lista.length) return null
  const nomes = new Map(estado.materias.map((m) => [m.id, m.nome]))
  return (
    <section className="cartao" style={{ marginTop: 20 }}>
      <h2>Resultados dos planos</h2>
      <ul className="agendadas">
        {lista.slice(0, 20).map((r) => (
          <li key={`${r.chave}-${r.fechadoEm}`}>
            <b>{r.item}</b> <span className="discreto">({nomes.get(r.materiaId) ?? r.materiaId})</span>
            <br />
            <span className="discreto">
              {r.situacao === 'atingida'
                ? `Meta atingida: ${pct(r.acerto ?? 0)} em ${r.feitas} questões novas (meta ${pct(r.meta)}), de ${dataCurta(r.desde)} a ${dataCurta(r.fechadoEm)}. Revisões aos 7 e 30 dias agendadas para consolidar.`
                : r.situacao === 'nao-atingida'
                  ? `Meta não atingida: ${pct(r.acerto ?? 0)} em ${r.feitas} questões novas (meta ${pct(r.meta)}). O plano foi refeito com a causa de agora e uma revisão do assunto entra em 3 dias; o novo plano começa quando você registrar questões dele.`
                  : `Prazo passou com ${r.feitas} questões novas.`}
              {r.minutos !== undefined && ` Executado: ${r.minutos} min de estudo do assunto.`}
              {r.causa && ` Causa predominante: ${infoDaCausa(r.causa, tagsDe(estado)).nome.toLowerCase()}.`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const ROTULO_ESTADO: Record<string, string> = {
  pendente: 'em andamento', abortado: 'interrompida', inconclusivo: 'inconclusiva', 'sem-melhora': 'sem melhora',
  melhorou: 'melhorou', piorou: 'piorou', 'pendente-retencao': 'melhorou, retenção a medir', 'meta-atingida': 'meta atingida',
}
const pp = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 10) / 10} pp`
const taxaTxt = (r?: { ineditas: number; acertos: number }) => (r && r.ineditas ? `${r.acertos}/${r.ineditas} (${Math.round((100 * r.acertos) / r.ineditas)}%)` : 'sem dados')

/** Histórico das tentativas de método: o que foi feito, quanto tempo e o que mudou (em pontos percentuais de acerto, não pontos de nota). */
function TentativasDeMetodo() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const lista = [...(estado.intervencoes ?? [])].sort((a, b) => b.inicio.localeCompare(a.inicio))
  if (!lista.length) return null
  const nomes = new Map(estado.materias.map((m) => [m.id, m.nome]))
  return (
    <section className="cartao" style={{ marginTop: 20 }}>
      <h2>Tentativas de método</h2>
      <p className="discreto">Cada tentativa mostra o método executado, o tempo e a variação do acerto em pontos percentuais (pp). Uma tentativa sem melhora não condena o método.</p>
      <ul className="agendadas">
        {lista.slice(0, 20).map((iv) => {
          const r = iv.resultado
          const nome = (id: string | null) => (id ? (protocoloPorId(id)?.nome ?? id) : 'não definido')
          return (
            <li key={iv.id}>
              <b>{nome(iv.protocoloExecutadoId)}</b> <span className="discreto">({nomes.get(iv.materiaId) ?? iv.materiaId} · tentativa {iv.tentativa} · {dataCurta(iv.inicio)})</span>
              <br />
              <span className="discreto">
                {r ? ROTULO_ESTADO[r.estado] ?? r.estado : 'em andamento'}. Tempo: {iv.minutos} min.
                {r && ` Antes ${taxaTxt(r.baseline)}, depois ${taxaTxt(r.pos)}${r.deltaPp !== null ? ` (${pp(r.deltaPp)})` : ''}${r.retencao ? `, retenção ${taxaTxt(r.retencao)}` : ''}.`}
                {iv.original && ` Trocado de ${nome(iv.original.protocoloId)}: ${iv.original.justificativa}`}
                {r?.razao && ` ${r.razao}`}
                {iv.retencaoEm && !r?.retencao && ` Retenção prevista em ${dataCurta(iv.retencaoEm)}.`}
              </span>
              {(iv.status === 'em-andamento' || iv.status === 'planejada') && (
                <>
                  {' '}
                  <button type="button" className="link-discreto" onClick={() => atualizar((e) => encerrarAgora(e, iv.id, hoje))}>
                    Encerrar tentativa
                  </button>
                  <span className="discreto"> (as questões inéditas depois do último dia de estudo medem o resultado)</span>
                </>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
