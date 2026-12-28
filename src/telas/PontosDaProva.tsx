import { useMemo, useState } from 'react'
import { ExemploVazio } from '../componentes/ExemploVazio'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { MapaDePontos, type OrigensDosTopicos } from '../componentes/MapaDePontos'
import { ProvasDaPrevisao } from '../componentes/ProvasDaPrevisao'
import { aplicarCriterioDasProvas, provasBancaDe, provasDoEstado } from '../dominio/importacao'
import { hojeISO } from '../dominio/datas'
import { mapaDoEstado } from '../dominio/mapaPontos'
import { chaveItem, criterioPadrao, criteriosIguais, incidenciaDasProvas, origemDoItem, type CriterioProvas, type FichaProva } from '../dominio/provasAnteriores'

/** Onde estão os pontos da prova (matérias e tópicos) e quantas questões cada tópico deve ter. */
export function PontosDaProva() {
  const { estado, atualizar } = useEstado()
  const provas = useMemo(() => provasDoEstado(estado), [estado])
  const salvo = useMemo(() => estado.criterioProvas ?? criterioPadrao(provasBancaDe(estado)), [estado])
  // O critério da tela só vale aqui; o do plano só muda em "Usar no plano".
  const [criterio, setCriterio] = useState<CriterioProvas>(salvo)
  const igualAoSalvo = criteriosIguais(criterio, salvo)
  const uso = useMemo(() => incidenciaDasProvas(provas, criterio, hojeISO()), [provas, criterio])
  const visto = useMemo(
    () =>
      igualAoSalvo || !provas.length
        ? estado
        : { ...estado, editalItens: estado.editalItens.map((i) => ((uso.porItem.get(i.n) ?? 0) === 0 && i.incid === undefined ? i : { ...i, incid: uso.porItem.get(i.n) ?? 0 })) },
    [estado, igualAoSalvo, provas.length, uso],
  )
  const mapa = useMemo(() => mapaDoEstado(visto), [visto])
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
    atualizar((e) => aplicarCriterioDasProvas({ ...e, provasAnteriores: f(provasDoEstado(e)) }, e.criterioProvas ?? criterioPadrao(provasBancaDe(e))))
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

      {provas.length > 0 && (
        <ProvasDaPrevisao
          provas={provas}
          criterio={criterio}
          setCriterio={setCriterio}
          salvo={salvo}
          igualAoSalvo={igualAoSalvo}
          uso={uso}
          usar={() => atualizar((e) => aplicarCriterioDasProvas(e, criterio))}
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
          <Link className="botao" to="/importar">
            Importar o edital
          </Link>
        </section>
      ) : (
        <section className="cartao">
          <MapaDePontos mapa={mapa} origens={origens} />
          <h3>O que cada número quer dizer</h3>
          <ul className="discreto">
            <li><b>Incidência observada</b>: questões que as provas anteriores cobraram em cada tópico (as provas e filtros acima).</li>
            <li><b>Previsão</b>: a incidência repartida nas questões do quadro de provas. É estimativa, não garantia.</li>
            <li><b>Peso do edital</b>: questões da matéria no quadro de provas vezes o peso dela.</li>
            <li><b>Questões que você praticou</b>: o seu Log; aparece na Matriz de assuntos e no Edital, nunca entra na incidência.</li>
          </ul>
        </section>
      )}
    </>
  )
}
