import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../../dados/Estado'
import { centralDe } from '../../dominio/central'
import { versaoEmVigor, versoesDoEstado } from '../../dominio/centralEdital'
import { hojeISO } from '../../dominio/datas'
import { provasDoEstado } from '../../dominio/importacao'
import { analiseDaIncidencia } from '../../dominio/incidencia'
import { pendenciasDoTec } from '../../dominio/pendenciasTec'
import { motivoDeFora, semDadosDaProva } from '../../dominio/provasAnteriores'
import { criterioDoPlano } from '../../dominio/incidencia'
import { VERSAO_PRIORIDADE } from '../../dominio/prioridade'
import { VERSAO_TENDENCIA } from '../../dominio/tendencia'

const pc = (v: number) => `${Math.round(v * 100)}%`

interface Pendencia {
  texto: string
  acao: string
  para: string
}

/** O que a Central sabe, de onde vem e o que mais falta para as recomendações deixarem de ser provisórias. */
export function ResumoCentral({ ir }: { ir: (aba: string) => void }) {
  const { estado } = useEstado()
  const provas = useMemo(() => provasDoEstado(estado), [estado])
  const analise = useMemo(() => analiseDaIncidencia(estado, hojeISO()), [estado])
  const criterio = criterioDoPlano(estado)
  const ativas = provas.filter((p) => !motivoDeFora(p, criterio.filtro))
  const eventos = centralDe(estado).eventos
  const vigor = versaoEmVigor(estado)
  const { registrada } = versoesDoEstado(estado)
  const tec = useMemo(() => pendenciasDoTec(estado, hojeISO()), [estado])
  const regras = estado.notaSimulada

  const pendencias: Pendencia[] = []
  if (!estado.editalItens.length) pendencias.push({ texto: 'Nenhum edital no plano.', acao: 'Importar o edital', para: '/importar' })
  else if (!ativas.length) pendencias.push({ texto: 'Sem provas anteriores na conta: toda recomendação por incidência é provisória.', acao: 'Adicionar provas', para: 'provas' })
  else if (analise.cobertura < 0.6) pendencias.push({ texto: `Só ${pc(analise.cobertura)} dos assuntos têm incidência medida: o resto é dividido por igual.`, acao: 'Adicionar mais provas', para: 'provas' })
  const semDados = ativas.filter((p) => semDadosDaProva(p)).length
  if (semDados) pendencias.push({ texto: `${semDados} ${semDados === 1 ? 'prova sem' : 'provas sem'} dados da prova (banca, cargo, data): sem eles os pesos não funcionam.`, acao: 'Completar a ficha', para: 'provas' })
  if (estado.editalItens.length && !registrada) pendencias.push({ texto: 'A versão do edital ainda não está registrada: sem ela, uma retificação não tem com o que ser comparada.', acao: 'Registrar a versão', para: 'editais' })
  if (!estado.provas.some((p) => p.data)) pendencias.push({ texto: 'O concurso ainda não tem data de prova.', acao: 'Informar a data', para: '/configuracao' })
  if (!regras) pendencias.push({ texto: 'Sem regras de pontuação do edital: a Nota simulada usa o padrão.', acao: 'Informar as regras', para: '/nota-simulada' })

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
        <h2>O que mais limita as recomendações</h2>
        {pendencias.length === 0 ? (
          <p className="aviso-ok">Edital, provas e regras estão em dia. As recomendações usam dados medidos.</p>
        ) : (
          <ul className="pendencias">
            {pendencias.map((p) => (
              <li key={p.texto}>
                <span>{p.texto}</span>
                {vai(p.para, p.acao)}
              </li>
            ))}
          </ul>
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
