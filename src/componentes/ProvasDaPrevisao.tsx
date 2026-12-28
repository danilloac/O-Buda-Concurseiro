import { useState } from 'react'
import { FichaDaProva } from './FichaDaProva'
import {
  criterioPadrao,
  filtroAtivo,
  normalizarData,
  norm,
  rotuloDaProva,
  semDadosDaProva,
  valoresDe,
  chaveDaProva,
  identificada,
  type CriterioProvas,
  type FichaProva,
  type IncidenciaDasProvas,
  type ProvaAnterior,
} from '../dominio/provasAnteriores'
import type { ResultadoDoBacktest } from '../dominio/tendencia'
import { ResumoDoBacktest } from './Tendencia'

const casas = (v: number) => v.toFixed(2).replace('.', ',')

function Filtro({ titulo, valores, marcados, mudar }: { titulo: string; valores: string[]; marcados: string[]; mudar: (v: string[]) => void }) {
  if (!valores.length) return null
  const ligado = (v: string) => marcados.map(norm).includes(norm(v))
  return (
    <div className="filtro-provas">
      <span className="discreto">{titulo}</span>
      <div className="filtro-chips" role="group" aria-label={titulo}>
        {valores.map((v) => (
          <button key={v} type="button" className="filtro-chip" aria-pressed={ligado(v)} onClick={() => mudar(ligado(v) ? marcados.filter((x) => norm(x) !== norm(v)) : [...marcados, v])}>
            {v}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Campo de data (AAAA-MM-DD, AAAA-MM ou AAAA) que só vale quando dá para ler. */
function CampoPeriodo({ rotulo, valor, mudar }: { rotulo: string; valor: string; mudar: (v: string) => void }) {
  const [texto, setTexto] = useState(valor)
  const [ruim, setRuim] = useState(false)
  return (
    <label className="campo">
      <span>{rotulo}</span>
      <input
        value={texto}
        inputMode="numeric"
        placeholder="2020 ou 2020-06"
        onChange={(e) => {
          setTexto(e.target.value)
          setRuim(false)
        }}
        onBlur={() => {
          const n = texto.trim() ? normalizarData(texto) : ''
          if (texto.trim() && !n) setRuim(true)
          else {
            setTexto(n)
            mudar(n)
          }
        }}
      />
      {ruim && <small className="erro">Não entendi. Use 2020, 2020-06 ou 2020-06-15.</small>}
    </label>
  )
}

/**
 * Provas usadas na incidência e na previsão: filtros por banca, cargo, órgão e período, peso por recência e
 * semelhança com o concurso-alvo, tamanho da amostra e a origem de cada prova. Mexer aqui só muda esta tela;
 * o plano só usa o critério quando a pessoa toca em "Usar no plano".
 */
export function ProvasDaPrevisao(p: {
  provas: ProvaAnterior[]
  criterio: CriterioProvas
  setCriterio: (c: CriterioProvas) => void
  salvo: CriterioProvas
  igualAoSalvo: boolean
  uso: IncidenciaDasProvas
  usar: () => void
  corrigir: (id: string, m: Partial<FichaProva>) => void
  tirar: (id: string) => void
  /** Backtest temporal do critério em edição (null = sem base) e por que não há. */
  backtest?: ResultadoDoBacktest | null
  semBase?: string
}) {
  const { provas, criterio, setCriterio, uso } = p
  const [aberta, setAberta] = useState<string | null>(null)
  const [tirando, setTirando] = useState<string | null>(null)
  const f = criterio.filtro
  const mudaFiltro = (m: Partial<CriterioProvas['filtro']>) => setCriterio({ ...criterio, filtro: { ...f, ...m } })
  const usoDe = new Map(uso.usadas.map((u) => [u.prova.id, u]))
  const foraDe = new Map(uso.fora.map((x) => [x.prova.id, x.motivo]))
  const vistas = new Set<string>()
  const pequena = uso.amostra.provas < 3 || uso.amostra.questoes < 60

  return (
    <section className="cartao formulario provas-previsao">
      <h2>Provas usadas na previsão</h2>
      <p className="discreto">
        A incidência é a soma das questões que cada prova anterior cobrou em cada tópico. Filtre por banca, cargo, órgão e período, ou dê mais peso às provas
        recentes e às parecidas com o seu concurso. <b>Mudar o filtro aqui só muda esta tela</b>: o Próximo, as Prioridades da Central e a Nota simulada só usam o
        critério quando você tocar em “Usar no plano”.
      </p>

      <div className={`amostra ${pequena ? 'pequena' : ''}`} role="status">
        <b>
          {uso.amostra.provas} {uso.amostra.provas === 1 ? 'prova' : 'provas'}
        </b>
        <span>{uso.amostra.questoes} questões contadas</span>
        {uso.amostra.semDados > 0 && <span>{uso.amostra.semDados} sem dados da prova</span>}
        {uso.fora.length > 0 && <span>{uso.fora.length} fora do filtro</span>}
        {pequena && <span className="aviso-ia">Amostra pequena: trate a previsão como provisória.</span>}
      </div>

      <Filtro titulo="Banca" valores={valoresDe(provas, 'banca')} marcados={f.bancas} mudar={(bancas) => mudaFiltro({ bancas })} />
      <Filtro titulo="Cargo" valores={valoresDe(provas, 'cargo')} marcados={f.cargos} mudar={(cargos) => mudaFiltro({ cargos })} />
      <Filtro titulo="Órgão" valores={valoresDe(provas, 'orgao')} marcados={f.orgaos} mudar={(orgaos) => mudaFiltro({ orgaos })} />
      <div className="grade-campos">
        <CampoPeriodo rotulo="Provas a partir de" valor={f.de} mudar={(de) => mudaFiltro({ de })} />
        <CampoPeriodo rotulo="Provas até" valor={f.ate} mudar={(ate) => mudaFiltro({ ate })} />
      </div>
      <label className="marcar">
        <input type="checkbox" checked={f.semDados} onChange={(e) => mudaFiltro({ semDados: e.target.checked })} />
        <span>Incluir as provas sem dados da prova (peso neutro)</span>
      </label>

      <h3>Peso de cada prova</h3>
      <label className="marcar">
        <input type="checkbox" checked={criterio.recencia} onChange={(e) => setCriterio({ ...criterio, recencia: e.target.checked })} />
        <span>
          Dar mais peso às provas recentes: o peso cai pela metade a cada{' '}
          <input
            className="mini-numero"
            type="number"
            min={0.5}
            max={20}
            step={0.5}
            value={criterio.meiaVidaAnos}
            disabled={!criterio.recencia}
            onChange={(e) => setCriterio({ ...criterio, meiaVidaAnos: Math.min(20, Math.max(0.5, Number(e.target.value) || 3)) })}
            aria-label="Anos para o peso cair pela metade"
          />{' '}
          ano(s). Sem data, a prova fica com peso neutro. A prova entra como taxa por oportunidade (questões ÷ total da prova), então provas de tamanhos diferentes são comparáveis.
        </span>
      </label>
      <label className="campo">
        <span>Ajuste de tendência (alta ou queda recente do assunto)</span>
        <select value={criterio.tendencia ?? 'auto'} onChange={(e) => setCriterio({ ...criterio, tendencia: e.target.value as 'auto' | 'ligado' | 'desligado' })}>
          <option value="auto">Automático: só se o backtest mostrar que melhora</option>
          <option value="ligado">Sempre ligado (até ±25% na previsão)</option>
          <option value="desligado">Desligado: só o peso da recência</option>
        </select>
      </label>
      <ResumoDoBacktest b={p.backtest ?? null} base={p.semBase ?? 'poucas provas datadas'} />
      <label className="marcar">
        <input type="checkbox" checked={criterio.semelhanca} onChange={(e) => setCriterio({ ...criterio, semelhanca: e.target.checked })} />
        <span>
          Dar mais peso às provas parecidas com o meu concurso. Peso = 0,25 + 0,75 × (pontos de semelhança ÷ pontos possíveis): banca vale 50%, cargo 30% e
          órgão 20%. Cargo só parecido (outra área ou especialidade) vale metade dos 30%. Campo que a prova não tem não conta contra ela.
        </span>
      </label>
      {criterio.semelhanca && (
        <div className="grade-campos">
          {(['banca', 'cargo', 'orgao'] as const).map((c) => (
            <label key={c} className="campo">
              <span>{c === 'banca' ? 'Banca do concurso-alvo' : c === 'cargo' ? 'Cargo do concurso-alvo' : 'Órgão do concurso-alvo'}</span>
              <input value={criterio.alvo[c]} onChange={(e) => setCriterio({ ...criterio, alvo: { ...criterio.alvo, [c]: e.target.value } })} />
            </label>
          ))}
        </div>
      )}
      <p className="discreto">
        Questão anulada conta como as outras (a banca a cobrou). Se uma prova tem mais questões contadas do que o total dela, alguma questão foi ligada a mais de um assunto: a prova vale no
        máximo o total, com todas as contagens reduzidas na mesma proporção. Prova repetida (mesma identificação) é contada uma vez só.
      </p>

      <div className="acoes-form">
        <button type="button" className="botao" disabled={p.igualAoSalvo || !uso.usadas.length} onClick={p.usar}>
          Usar no plano
        </button>
        <button type="button" className="botao secundario" disabled={p.igualAoSalvo} onClick={() => setCriterio(p.salvo)}>
          Voltar ao critério do plano
        </button>
        {(filtroAtivo(f) || criterio.recencia || criterio.semelhanca) && (
          <button type="button" className="botao secundario" onClick={() => setCriterio(criterioPadrao(criterio.alvo.banca))}>
            Limpar filtros e pesos
          </button>
        )}
      </div>
      {!uso.usadas.length && provas.length > 0 && <p className="erro">Nenhuma prova passa neste filtro: a previsão fica sem incidência. Afrouxe o filtro.</p>}
      {!p.igualAoSalvo && uso.usadas.length > 0 && (
        <p className="discreto">Este critério ainda não está no plano. Ao usar, a incidência dos itens é recalculada e o Próximo pode mudar.</p>
      )}

      <h3>As provas e de onde vem cada número</h3>
      <ul className="lista-provas">
        {provas.map((pv) => {
          const u = usoDe.get(pv.id)
          const motivo = foraDe.get(pv.id)
          const chave = chaveDaProva(pv)
          const repetida = identificada(pv) && !pv.semDados && vistas.has(chave)
          vistas.add(chave)
          const soma = Math.round(Object.values(pv.contagens).reduce((s, v) => s + v, 0))
          return (
            <li key={pv.id} className={motivo ? 'fora' : ''}>
              <div className="prova-linha">
                <div>
                  <b>{rotuloDaProva(pv)}</b>
                  <div className="discreto">
                    {[pv.orgao, pv.data && `prova em ${pv.data}`, pv.total ? `${pv.total} questões${pv.anuladas ? `, ${pv.anuladas} anulada(s)` : ''}` : '', pv.fonte && `fonte: ${pv.fonte}`]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
                <div className="prova-numeros">
                  <span>{soma} q.</span>
                  {u ? <span className="chip primaria">peso {casas(u.peso.peso)}</span> : <span className="chip">fora: {motivo}</span>}
                </div>
              </div>
              {u && u.peso.notas.length > 0 && <div className="discreto">{u.peso.notas.join(' · ')}</div>}
              {u && u.escala < 1 && <div className="aviso-ia discreto">Questões ligadas a mais de um assunto: contagens reduzidas a {Math.round(u.escala * 100)}% para caber no total da prova.</div>}
              {semDadosDaProva(pv) && <div className="discreto">Sem dados da prova: banca, cargo e data desconhecidos. Corrija para os filtros e os pesos valerem.</div>}
              {repetida && <div className="erro">Mesma identificação de outra prova da lista: pode ser a mesma prova somada duas vezes. Confira e tire uma.</div>}
              <div className="acoes-form">
                <button type="button" className="botao secundario pequeno" aria-expanded={aberta === pv.id} onClick={() => setAberta(aberta === pv.id ? null : pv.id)}>
                  {aberta === pv.id ? 'Fechar' : 'Corrigir dados'}
                </button>
              </div>
              {aberta === pv.id && (
                <>
                  <FichaDaProva prova={pv} onMudar={(m) => p.corrigir(pv.id, m)} onTirar={() => setTirando(pv.id)} />
                  <p className="discreto">Corrigir os dados de uma prova já grava no plano: vale o critério que está nele.</p>
                </>
              )}
              {tirando === pv.id && (
                <div className="acoes-form">
                  <span>Tirar esta prova do plano? As {soma} questões dela saem da incidência.</span>
                  <button type="button" className="botao pequeno" onClick={() => (setTirando(null), setAberta(null), p.tirar(pv.id))}>
                    Tirar
                  </button>
                  <button type="button" className="botao secundario pequeno" onClick={() => setTirando(null)}>
                    Manter
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
