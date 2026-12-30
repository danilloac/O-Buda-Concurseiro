import { useMemo, useState } from 'react'
import { ExemploVazio } from '../componentes/ExemploVazio'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { MapaDePontos, type OrigensDosTopicos, type TendenciasDosTopicos } from '../componentes/MapaDePontos'
import { AvisoTendenciaPadrao } from '../componentes/Tendencia'
import { criterioDoPlano } from '../dominio/incidencia'
import { backtestComCache, incidenciaPrevista } from '../dominio/tendencia'
import { tendenciaDoPlano } from '../dominio/tendenciaPlano'
import { impactoDaTendencia } from '../dominio/tendenciaImpacto'
import { itensNovos, materiaDosItens } from '../dominio/itensNovos'
import { ProvasDaPrevisao } from '../componentes/ProvasDaPrevisao'
import { aplicarCriterioDasProvas, provasBancaDe, provasDoEstado } from '../dominio/importacao'
import { hojeDoApp } from '../dados/hoje'
import { concursosDoPlano } from '../dominio/quadroConcurso'
import { mapaDoEstado } from '../dominio/mapaPontos'
import { chaveItem, criterioPadrao, criteriosIguais, origemDoItem, type CriterioProvas, type FichaProva } from '../dominio/provasAnteriores'

/** Onde estão os pontos da prova (matérias e tópicos) e quantas questões cada tópico deve ter. */
export function PontosDaProva() {
  const { estado, atualizar } = useEstado()
  const provas = useMemo(() => provasDoEstado(estado), [estado])
  const hoje = hojeDoApp()
  const salvo = useMemo(() => criterioDoPlano(estado, provasBancaDe(estado), hoje), [estado, hoje])
  const plano = useMemo(() => tendenciaDoPlano(estado, hoje), [estado, hoje])
  const [filtroTendencia, setFiltroTendencia] = useState('')
  // O critério da tela só vale aqui; o do plano só muda em "Usar no plano".
  const [criterio, setCriterio] = useState<CriterioProvas>(salvo)
  const igualAoSalvo = criteriosIguais(criterio, salvo)
  const uso = useMemo(() => incidenciaPrevista(provas, criterio, hoje, { novos: itensNovos(estado), itensDaMateria: materiaDosItens(estado) }), [provas, criterio, hoje, estado])
  const backtest = useMemo(() => (plano.base.suficiente ? backtestComCache(provas, criterio, estado.editalItens.map((i) => i.n), hoje) : null), [plano.base.suficiente, provas, criterio, estado.editalItens, hoje])
  const impacto = useMemo(() => (plano.efetivo.origem === 'padrao-tendencia' && !estado.tendencia?.avisoVisto ? impactoDaTendencia(estado, hoje) : null), [plano.efetivo.origem, estado, hoje])
  const tendencias = useMemo(() => {
    const out: TendenciasDosTopicos = {}
    for (const i of estado.editalItens) {
      const t = plano.porItem.get(i.n)
      const materia = estado.materias.find((m) => m.id === i.materiaId)
      if (t && materia) out[chaveItem(materia.nome, i.item)] = t
    }
    return out
  }, [estado.editalItens, estado.materias, plano])
  const visto = useMemo(
    () =>
      igualAoSalvo || !provas.length
        ? estado
        : { ...estado, editalItens: estado.editalItens.map((i) => ((uso.porItem.get(i.n) ?? 0) === 0 && i.incid === undefined ? i : { ...i, incid: uso.porItem.get(i.n) ?? 0 })) },
    [estado, igualAoSalvo, provas.length, uso],
  )
  const mapa = useMemo(() => mapaDoEstado(visto, hoje), [visto])
  const origens = useMemo(() => {
    const out: OrigensDosTopicos = {}
    for (const i of estado.editalItens) {
      const o = origemDoItem(uso, i.n)
      const materia = estado.materias.find((m) => m.id === i.materiaId)
      if (!o.length || !materia) continue
      const nome = (x: (typeof o)[number]) => {
        const base = x.prova.concurso || x.prova.banca || 'sem dados da prova'
        const ano = x.prova.data.slice(0, 4)
        const q = (Math.round(x.questoes * 10) / 10).toString().replace('.', ',')
        return `${ano && !base.includes(ano) ? `${base} ${ano}` : base} (${q})`
      }
      out[chaveItem(materia.nome, i.item)] = `Veio de: ${o.slice(0, 3).map(nome).join(', ')}${o.length > 3 ? ` e mais ${o.length - 3}` : ''}`
    }
    return out
  }, [estado.editalItens, estado.materias, uso])

  const gravar = (f: (lista: ReturnType<typeof provasDoEstado>) => ReturnType<typeof provasDoEstado>) =>
    atualizar((e) => aplicarCriterioDasProvas({ ...e, provasAnteriores: f(provasDoEstado(e)) }, criterioDoPlano(e, provasBancaDe(e), hojeDoApp()), hojeDoApp()))
  const corrigir = (id: string, m: Partial<FichaProva>) => gravar((l) => l.map((p) => (p.id === id ? { ...p, ...m, semDados: false } : p)))
  const tirar = (id: string) => gravar((l) => l.filter((p) => p.id !== id))

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{estado.parametros.concurso}</div>
          <h1>Pontos da prova</h1>
        </div>
        <div className="acoes-form">
          <Link className="botao secundario pequeno" to="/central?aba=provas">
            Gerenciar provas na Central
          </Link>
          <Link className="botao secundario pequeno" to="/importar">
            Subir provas ou edital
          </Link>
        </div>
      </header>
      <IntroTela id="pontos-da-prova" titulo="Onde a nota se decide">
        <p>
          Cada matéria vale as questões dela no quadro de provas vezes o peso. A <b>Zona de pontos</b> reúne as matérias e os tópicos que, juntos, valem
          metade da nota. A previsão reparte as questões de cada matéria pelos tópicos que mais caíram nas provas anteriores. Para cruzar com o seu acerto,
          veja <Link to="/nota-simulada">Onde ganho mais pontos</Link> na Nota simulada.
        </p>
      </IntroTela>

      {impacto !== null && provas.length > 0 && (
        <AvisoTendenciaPadrao
          impacto={impacto}
          provas={plano.base.datadas}
          aoEntender={() => atualizar((e) => ({ ...e, tendencia: { ...e.tendencia, avisoVisto: hojeDoApp() } }))}
          aoVoltar={() =>
            atualizar((e) => aplicarCriterioDasProvas({ ...e, tendencia: { ...e.tendencia, avisoVisto: hojeDoApp() } }, { ...criterioPadrao(provasBancaDe(e)), origem: 'usuario' }, hojeDoApp()))
          }
        />
      )}

      {provas.length > 0 && (
        <ProvasDaPrevisao
          provas={provas}
          criterio={criterio}
          setCriterio={setCriterio}
          salvo={salvo}
          igualAoSalvo={igualAoSalvo}
          uso={uso}
          usar={() => atualizar((e) => aplicarCriterioDasProvas(e, { ...criterio, origem: 'usuario' }, hojeDoApp()))}
          backtest={backtest}
          semBase={plano.base.motivo}
          corrigir={corrigir}
          tirar={tirar}
        />
      )}

      {mapa.materias.length === 0 ? (
        <section className="cartao vazio-grande">
          <h2>Sem edital para analisar</h2>
          <p className="discreto">Importe o edital e as provas anteriores da banca para ver onde estão os pontos e a previsão por tópico.</p>
          <ExemploVazio
            linhas={[
              { nome: 'Princípios constitucionais', detalhe: '8 de 40 questões previstas', valor: '20%', barra: 0.2 },
              { nome: 'Atos administrativos', detalhe: '6 de 40 questões previstas', valor: '15%', barra: 0.15 },
              { nome: 'Licitações e contratos', detalhe: '4 de 40 questões previstas', valor: '10%', barra: 0.1 },
            ]}
          />
          <Link className="botao" to="/importar?ia=1">
            Montar o edital com uma IA
          </Link>
        </section>
      ) : (
        <section className="cartao">
          {plano.porItem.size > 0 && (
            <label className="campo" style={{ maxWidth: 260 }}>
              <span>Filtrar tópicos por tendência</span>
              <select value={filtroTendencia} onChange={(e) => setFiltroTendencia(e.target.value)}>
                <option value="">Todos</option>
                <option value="alta">Em alta</option>
                <option value="queda">Em queda</option>
                <option value="estavel">Estáveis</option>
                <option value="sem">Inconclusivos ou sem prova</option>
              </select>
            </label>
          )}
          <MapaDePontos mapa={mapa} origens={origens} tendencias={tendencias} filtroTendencia={filtroTendencia} agregado={concursosDoPlano(estado).length >= 2} />
          <h2 className="h-menor">O que cada número quer dizer</h2>
          <ul className="discreto">
            <li><b>Incidência observada</b>: questões que as provas anteriores cobraram em cada tópico (as provas e filtros acima).</li>
            <li><b>Tendência</b>: se o assunto ganhou ou perdeu espaço nas provas recentes (taxa = questões ÷ total da prova). Falta de prova recente não é queda; sem provas datadas suficientes, fica inconclusiva. O detalhe com o gráfico está em Central de Inteligência, aba Tendências.</li>
            <li><b>Previsão</b>: a incidência repartida nas questões do quadro de provas. É estimativa, não garantia.</li>
            <li><b>Peso do edital</b>: questões da matéria no quadro de provas vezes o peso dela.</li>
            <li><b>Questões que você praticou</b>: o seu Log; aparece em Central de Inteligência, aba Prioridades, e no Edital, nunca entra na incidência.</li>
          </ul>
        </section>
      )}
    </>
  )
}
