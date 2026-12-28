import { useSearchParams } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { EditaisCentral } from '../componentes/central/EditaisCentral'
import { HistoricoCentral } from '../componentes/central/HistoricoCentral'
import { IncidenciaCentral } from '../componentes/central/IncidenciaCentral'
import { ProvasCentral } from '../componentes/central/ProvasCentral'
import { ResumoCentral } from '../componentes/central/ResumoCentral'

const ABAS = [
  { id: 'resumo', nome: 'Resumo' },
  { id: 'provas', nome: 'Provas' },
  { id: 'editais', nome: 'Editais' },
  { id: 'incidencia', nome: 'Incidência' },
  { id: 'historico', nome: 'Histórico' },
] as const

/** Central de Inteligência: editais, retificações, provas anteriores e a incidência que as recomendações usam. */
export function Central() {
  const { estado } = useEstado()
  const [params, setParams] = useSearchParams()
  const aba = ABAS.find((a) => a.id === params.get('aba'))?.id ?? 'resumo'
  const ir = (id: string) => setParams({ aba: id }, { replace: true })
  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{estado.parametros.concurso}</div>
          <h1>Central de Inteligência</h1>
        </div>
      </header>
      <IntroTela id="central" titulo="De onde vêm as decisões do app">
        <p>
          Aqui ficam as fontes que fundamentam as recomendações: o edital e as retificações, as provas anteriores, a incidência de cada assunto e o histórico do
          que mudou. Qualquer coisa nova que entrar recalcula as prioridades sozinha e mostra o antes e o depois. Uma sessão em andamento não muda.
        </p>
      </IntroTela>
      <div className="segmentado abas-central" role="tablist" aria-label="Central de Inteligência">
        {ABAS.map((a) => (
          <button key={a.id} role="tab" aria-selected={aba === a.id} onClick={() => ir(a.id)}>
            {a.nome}
          </button>
        ))}
      </div>
      {aba === 'resumo' && <ResumoCentral ir={ir} />}
      {aba === 'provas' && <ProvasCentral />}
      {aba === 'editais' && <EditaisCentral />}
      {aba === 'incidencia' && <IncidenciaCentral />}
      {aba === 'historico' && <HistoricoCentral />}
    </>
  )
}
