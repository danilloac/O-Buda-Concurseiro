import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../../dados/Estado'
import { somarDias } from '../../dominio/evolucao'
import { adiarSolicitacao, IMPACTO_DO_NIVEL, marcarIndisponivel, reabrirSolicitacao, solicitacoesDeDados } from '../../dominio/filaDeDados'
import { centralDe } from '../../dominio/central'
import { versaoEmVigor, versoesDoEstado } from '../../dominio/centralEdital'
import { hojeDoApp } from '../../dados/hoje'
import { provasDoEstado } from '../../dominio/importacao'
import { analiseDaIncidencia } from '../../dominio/incidencia'
import { pendenciasDoTec } from '../../dominio/pendenciasTec'
import { motivoDeFora } from '../../dominio/provasAnteriores'
import { criterioDoPlano } from '../../dominio/incidencia'
import { VERSAO_PRIORIDADE } from '../../dominio/prioridade'
import { VERSAO_TENDENCIA } from '../../dominio/tendencia'

const pc = (v: number) => `${Math.round(v * 100)}%`

/** O que a Central sabe, de onde vem e o que mais falta para as recomendações deixarem de ser provisórias. */
export function ResumoCentral({ ir }: { ir: (aba: string) => void }) {
  const { estado, atualizar } = useEstado()
  const provas = useMemo(() => provasDoEstado(estado), [estado])
  const analise = useMemo(() => analiseDaIncidencia(estado, hojeDoApp()), [estado])
  const criterio = criterioDoPlano(estado, '', hojeDoApp())
  const ativas = provas.filter((p) => !motivoDeFora(p, criterio.filtro, hojeDoApp()))
  const eventos = centralDe(estado).eventos
  const vigor = versaoEmVigor(estado)
  const { registrada } = versoesDoEstado(estado)
  const tec = useMemo(() => pendenciasDoTec(estado, hojeDoApp()), [estado])
  const regras = estado.notaSimulada

  const hoje = hojeDoApp()
  const fila = useMemo(() => solicitacoesDeDados(estado, hoje), [estado, hoje])
  const pendentes = fila.filter((x) => x.status === 'pendente')
  const guardadas = fila.filter((x) => x.status !== 'pendente')

  const vai = (para: string, acao: string) =>
    para.startsWith('/') ? (
      <Link className="botao secundario pequeno" to={para}>
        {acao}
      </Link>
    ) : (
      <button className="botao secundario pequeno" onClick={() => ir(para)}>
        {acao}
      </button>
    )

  return (
    <>
      <section className="cartao">
        <h2>O que o app sabe sobre {estado.parametros.concurso}</h2>
        <div className="central-cartoes">
          <div>
            <b>Edital</b>
            <span>{vigor ? vigor.rotulo : 'nenhum'}</span>
            <span className="discreto">{vigor ? `${vigor.itens.length} itens${registrada ? '' : ' (sem registro de versão)'}` : ''}</span>
            {vai('editais', 'Versões e retificações')}
          </div>
          <div>
            <b>Provas anteriores</b>
            <span>
              {ativas.length} na conta{provas.length !== ativas.length ? ` de ${provas.length}` : ''}
            </span>
            <span className="discreto">{analise.rastro.questoesAnalisadas} questões analisadas</span>
            {vai('provas', 'Gerenciar provas')}
          </div>
          <div>
            <b>Incidência</b>
            <span>{analise.temProvas ? `${pc(analise.cobertura)} dos assuntos medidos` : 'provisória'}</span>
            <span className="discreto">{analise.rastro.bancas.length ? analise.rastro.bancas.join(', ') : 'sem banca informada'}</span>
            {vai('incidencia', 'Ver o rastro')}
          </div>
          <div>
            <b>Cálculo em vigor</b>
            <span>
              {VERSAO_PRIORIDADE} · {VERSAO_TENDENCIA}
            </span>
            <span className="discreto">
              {criterio.recencia ? `recência: meia-vida de ${String(criterio.meiaVidaAnos).replace('.', ',')} anos` : 'sem recência'}
              {criterio.semelhanca ? ', com semelhança' : ''}; tendência {criterio.tendencia === 'ligado' ? 'ligada' : criterio.tendencia === 'desligado' ? 'desligada' : 'automática (só com backtest que valide)'}; {ativas.length} de {provas.length} provas ativas
            </span>
            {vai('incidencia', 'Ver o rastro')}
          </div>
          <div>
            <b>Regras de pontuação</b>
            <span>{regras ? (regras.formula === 'blocos' ? 'Nota por blocos' : 'Soma de acertos') : 'padrão do app'}</span>
            <span className="discreto">{regras?.notaMinima ? `nota mínima ${String(regras.notaMinima).replace('.', ',')}` : 'sem nota mínima informada'}</span>
            {vai('/nota-simulada', 'Abrir Nota simulada')}
          </div>
          <div>
            <b>Distribuição de questões</b>
            <span>quadro de provas e previsão por tópico</span>
            {vai('/pontos-da-prova', 'Abrir Pontos da prova')}
          </div>
          <div>
            <b>Equivalências</b>
            <span>
              {tec.totalQuestoes - tec.foraDoEscopo > 0 ? `${tec.vinculadas} de ${tec.totalQuestoes - tec.foraDoEscopo} questões no escopo em tópicos ligados` : 'nenhuma questão do Log em matéria com edital ainda'}
            </span>
            <span className="discreto">{tec.confirmadas} em tópicos confirmados, {tec.sugeridas} só sugeridos (mesma conta de Saúde e Tec × edital)</span>
            {vai('/equivalencias', 'Abrir Tec × edital')}
          </div>
        </div>
      </section>

      <section className="cartao">
        <h2>O que o Buda precisa saber</h2>
        <p className="discreto">Em ordem de impacto na decisão. Você pode começar a estudar enquanto isso é resolvido.</p>
        {pendentes.length === 0 ? (
          <p className="aviso-ok">Edital, provas e regras estão em dia. As recomendações usam dados medidos.</p>
        ) : (
          <ul className="pendencias">
            {pendentes.map((p) => (
              <li key={p.id}>
                <span>
                  <b>{p.texto}</b> <span className="chip">{IMPACTO_DO_NIVEL[p.nivel]}</span>
                  <span className="discreto"> {p.porque} Fonte: {p.fonte}.</span>
                </span>
                {vai(p.para, p.acao)}
                <button type="button" className="botao secundario pequeno" onClick={() => atualizar((x) => adiarSolicitacao(x, p.id, somarDias(hoje, 7)))}>
                  Adiar 7 dias
                </button>
                <button type="button" className="botao secundario pequeno" onClick={() => atualizar((x) => marcarIndisponivel(x, p.id))}>
                  Não tenho
                </button>
              </li>
            ))}
          </ul>
        )}
        {guardadas.length > 0 && (
          <details>
            <summary>{guardadas.length} adiada(s) ou indisponível(is)</summary>
            <ul className="pendencias">
              {guardadas.map((p) => (
                <li key={p.id}>
                  <span>
                    {p.texto} <span className="discreto">{p.status === 'adiada' ? `Adiada até ${p.ate?.slice(8)}/${p.ate?.slice(5, 7)}.` : 'Marcada como indisponível.'}</span>
                  </span>
                  <button type="button" className="botao secundario pequeno" onClick={() => atualizar((x) => reabrirSolicitacao(x, p.id))}>
                    Reabrir
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="cartao">
        <h2>Última atualização</h2>
        {eventos[0] ? (
          <p>
            <b>{eventos[0].titulo}</b>
            <span className="discreto"> · {new Date(eventos[0].em).toLocaleDateString('pt-BR')}</span>
          </p>
        ) : (
          <p className="vazio-texto">Nenhuma ainda.</p>
        )}
        <button className="botao secundario pequeno" onClick={() => ir('historico')}>
          Ver todo o histórico
        </button>
      </section>
    </>
  )
}
