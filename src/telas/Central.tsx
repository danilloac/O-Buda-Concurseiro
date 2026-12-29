import { useSearchParams } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { EditaisCentral } from '../componentes/central/EditaisCentral'
import { HistoricoCentral } from '../componentes/central/HistoricoCentral'
import { IncidenciaCentral } from '../componentes/central/IncidenciaCentral'
import { ProvasCentral } from '../componentes/central/ProvasCentral'
import { RecalcularTudo } from '../componentes/central/RecalcularTudo'
import { ResumoCentral } from '../componentes/central/ResumoCentral'
import { PrioridadesCentral } from '../componentes/estrategia/PrioridadesCentral'
import { TendenciasCentral } from '../componentes/estrategia/TendenciasCentral'

/** Abas de cima da Estratégia (redesign, etapa 4). */
const GRUPOS = [
  { id: 'prioridades', nome: 'Prioridades' },
  { id: 'tendencias', nome: 'Tendências' },
  { id: 'fontes', nome: 'Provas e editais' },
] as const
type GrupoId = (typeof GRUPOS)[number]['id']

/** Seções de "Provas e editais": as abas antigas da Central, todas mantidas com os mesmos ids em `?aba=`. */
const FONTES = [
  { id: 'resumo', nome: 'Resumo' },
  { id: 'provas', nome: 'Provas' },
  { id: 'editais', nome: 'Editais' },
  { id: 'incidencia', nome: 'Incidência' },
  { id: 'historico', nome: 'Histórico' },
] as const
type FonteId = (typeof FONTES)[number]['id']

/** Lê `?aba=`: os ids novos (prioridades, tendencias, fontes) e os antigos (resumo, provas, editais, incidencia, historico). */
export function abaDaCentral(param: string | null): { grupo: GrupoId; fonte: FonteId } {
  if (param === 'tendencias') return { grupo: 'tendencias', fonte: 'resumo' }
  const fonte = FONTES.find((f) => f.id === param)?.id
  if (fonte) return { grupo: 'fontes', fonte }
  if (param === 'fontes') return { grupo: 'fontes', fonte: 'resumo' }
  return { grupo: 'prioridades', fonte: 'resumo' }
}

/** Estratégia: prioridades (mapa e lista), tendências das provas e, em "Provas e editais", tudo o que fundamenta as recomendações. */
export function Central() {
  const { estado } = useEstado()
  const [params, setParams] = useSearchParams()
  const { grupo, fonte } = abaDaCentral(params.get('aba'))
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
          <b>Prioridades</b> mostra onde investir. <b>Tendências</b> mostra o que subiu ou caiu nas provas. <b>Provas e editais</b> guarda as fontes que fundamentam as
          recomendações: o edital e as retificações, as provas anteriores, a incidência de cada assunto e o histórico do que mudou. Qualquer coisa nova que entrar recalcula as
          prioridades sozinha e mostra o antes e o depois. Uma sessão em andamento não muda.
        </p>
      </IntroTela>
      <RecalcularTudo />
      <div className="segmentado abas-central" role="tablist" aria-label="Central de Inteligência">
        {GRUPOS.map((g) => (
          <button key={g.id} role="tab" aria-selected={grupo === g.id} onClick={() => ir(g.id === 'fontes' ? fonte : g.id)}>
            {g.nome}
          </button>
        ))}
      </div>
      {grupo === 'prioridades' && <PrioridadesCentral />}
      {grupo === 'tendencias' && <TendenciasCentral />}
      {grupo === 'fontes' && (
        <>
          <div className="segmentado abas-central sub" role="tablist" aria-label="Provas e editais" style={{ marginTop: 10 }}>
            {FONTES.map((f) => (
              <button key={f.id} role="tab" aria-selected={fonte === f.id} onClick={() => ir(f.id)}>
                {f.nome}
              </button>
            ))}
          </div>
          {fonte === 'resumo' && <ResumoCentral ir={ir} />}
          {fonte === 'provas' && <ProvasCentral />}
          {fonte === 'editais' && <EditaisCentral />}
          {fonte === 'incidencia' && <IncidenciaCentral />}
          {fonte === 'historico' && <HistoricoCentral />}
        </>
      )}
    </>
  )
}
