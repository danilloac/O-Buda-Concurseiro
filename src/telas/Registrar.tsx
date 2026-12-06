import { BotaoTec } from '../componentes/BotaoTec'
import { useMemo, useState } from 'react'
import { IntroTela } from '../componentes/Ajuda'
import { useEstado } from '../dados/Estado'
import { dataCurta, hojeISO } from '../dominio/datas'
import { daSemana, doDia, faixaAcerto, fmtPct, porDia, totais } from '../dominio/log'
import { ListaQuestoes } from '../componentes/ListaSessoes'
import { useRegistrarSessao } from '../componentes/RegistrarSessao'
import { IconeSomar } from '../componentes/Icones'

const DIAS_POR_PAGINA = 5

/** Log de questões: conferir e corrigir. Lançar é pela folha Registrar (o mesmo formulário do app todo). */
export function Registrar() {
  const { estado } = useEstado()
  const { abrir } = useRegistrarSessao()
  const hoje = hojeISO()
  const meta = estado.parametros.metaAcerto
  const [filtro, setFiltro] = useState('')
  const [paginas, setPaginas] = useState(1)
  const materiasComLog = useMemo(() => estado.materias.filter((m) => estado.log.some((l) => l.materiaId === m.id)), [estado.materias, estado.log])

  const tHoje = totais(doDia(estado.log, hoje))
  const tSemana = totais(daSemana(estado.log, hoje))
  const tTotal = totais(estado.log)

  const filtrado = filtro ? estado.log.filter((l) => l.materiaId === filtro) : estado.log
  const dias = porDia(filtrado)
  const visiveis = dias.slice(0, paginas * DIAS_POR_PAGINA)

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Log de questões</div>
          <h1>Questões</h1>
        </div>
        <span className="topo-chips">
          <BotaoTec />
          <button type="button" className="botao" onClick={() => abrir({ comQuestoes: true, alvo: filtro || undefined })}>
            <IconeSomar /> Lançar questões
          </button>
        </span>
      </header>
      <IntroTela id="registrar" titulo="Questões resolvidas (Log)">
        <p>
          Cada bloco de questões: matéria, tópico do Tec, quantas resolveu e quantas acertou. É daqui que saem o Painel, os tópicos por acerto e a fila de
          revisão. A leitura e a planilha do Tec lançam sozinhas; o que fez fora delas, lance pelo botão <b>Lançar questões</b> (o mesmo do Registrar).
          Toque num registro para corrigir ou apagar.
        </p>
      </IntroTela>

      <section className="kpis" aria-label="Resumo do Log">
        {[
          { rotulo: 'Hoje', t: tHoje },
          { rotulo: 'Esta semana', t: tSemana },
          { rotulo: 'Total', t: tTotal },
        ].map(({ rotulo, t }) => (
          <div key={rotulo} className="kpi">
            <span className="kpi-rotulo">{rotulo}</span>
            <b>{t.resolvidas}</b>
            <span className={`pct ${t.pct === null ? '' : faixaAcerto(t.pct, meta)}`}>{fmtPct(t.pct)} de acerto</span>
          </div>
        ))}
      </section>

      <section className="cartao">
        <div className="secao-titulo">
          <h2>Já lançadas</h2>
          <select
            id="log-filtro"
            className="filtro"
            value={filtro}
            onChange={(e) => {
              setFiltro(e.target.value)
              setPaginas(1)
            }}
            aria-label="Filtrar por matéria"
          >
            <option value="">Todas as matérias</option>
            {materiasComLog.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </select>
        </div>

        {visiveis.length === 0 && <p className="vazio">Nenhuma questão lançada ainda. Use Lançar questões ou importe a planilha do Tec.</p>}
        <div className="dias">
          {visiveis.map((d) => (
            <div key={d.data} className="dia">
              <div className="dia-cabeca">
                <strong>{d.data === hoje ? 'Hoje' : dataCurta(d.data)}</strong>
                <span className="discreto">
                  {d.totais.resolvidas} questões · <span className={`pct ${faixaAcerto(d.totais.pct ?? 0, meta)}`}>{fmtPct(d.totais.pct)}</span>
                </span>
              </div>
              <ListaQuestoes linhas={d.linhas} />
            </div>
          ))}
        </div>
        {dias.length > visiveis.length && (
          <button className="botao secundario largo" onClick={() => setPaginas((p) => p + 1)}>
            Mostrar dias anteriores ({dias.length - visiveis.length})
          </button>
        )}
      </section>
    </>
  )
}
