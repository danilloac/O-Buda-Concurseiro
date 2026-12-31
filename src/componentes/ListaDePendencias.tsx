import { useEffect, useMemo, useRef, useState } from 'react'
import type { EstadoApp } from '../dominio/tipos'
import { agruparPendencias, confirmarSugestoes, decidirNos, marcarForaDoEdital, pendenciasComSugestaoSegura, pendenciasSemSugestao, type FiltroDePendencias, type PendenciaDoNo } from '../dominio/fontes/pendencias'
import type { EstadoFontes } from '../dominio/fontes/tipos'

const CHAVE = 'buda-fontes-pendencias-filtro'
const POR_PAGINA = 8

/**
 * Pendências por matéria, com contador de progresso, filtro (com sugestão / sem sugestão), confirmação em lote só das sugestões do app
 * (desfazível) e carga progressiva: nenhum seletor do edital é montado até a pessoa pedir "Outro item…".
 */
export function ListaDePendencias({ estado, fontes, lista, aplicar }: { estado: Pick<EstadoApp, 'editalItens'>; fontes: EstadoFontes; lista: PendenciaDoNo[]; aplicar: (f: EstadoFontes) => void }) {
  const [filtro, setFiltro] = useState<FiltroDePendencias>(() => (sessionStorage.getItem(CHAVE) as FiltroDePendencias | null) ?? 'todas')
  const [mostrar, setMostrar] = useState<Record<string, number>>({})
  const [escolhendo, setEscolhendo] = useState<string | null>(null)
  const inicial = useRef(lista.length)
  useEffect(() => { if (lista.length > inicial.current) inicial.current = lista.length }, [lista.length])
  useEffect(() => { sessionStorage.setItem(CHAVE, filtro) }, [filtro])
  const grupos = useMemo(() => agruparPendencias(lista, filtro), [lista, filtro])
  const seguras = useMemo(() => pendenciasComSugestaoSegura(lista), [lista])
  const semSugestao = useMemo(() => pendenciasSemSugestao(lista), [lista])
  const [confirmandoFora, setConfirmandoFora] = useState(false)
  const feitas = Math.max(0, inicial.current - lista.length)
  return (
    <div className="lista-pendencias">
      <p role="status" className="discreto"><b>{lista.length}</b> a decidir{feitas > 0 ? ` · ${feitas} decidida(s) nesta visita (${Math.round((feitas / inicial.current) * 100)}%)` : ''}.</p>
      <div className="acoes-form">
        <label>Mostrar
          <select value={filtro} onChange={(ev) => setFiltro(ev.target.value as FiltroDePendencias)}>
            <option value="todas">Todas ({lista.length})</option>
            <option value="com-sugestao">Com sugestão do app ({seguras.length})</option>
            <option value="sem-sugestao">Sem sugestão, precisam de você ({lista.length - seguras.length})</option>
          </select>
        </label>
        {seguras.length > 0 && (
          <button type="button" className="botao" onClick={() => aplicar(confirmarSugestoes(fontes, seguras))}>
            Confirmar as {seguras.length} sugestões do app
          </button>
        )}
      </div>
      {semSugestao.length > 0 && (
        <div className="acoes-form">
          {confirmandoFora ? (
            <>
              <span className="discreto">
                Marcar {semSugestao.length} assunto(s) do Tec sem sugestão como fora do edital? O app não os sugere e eles saem da estratégia. Dá para desfazer logo depois, ou religar um a um.
              </span>
              <button type="button" className="botao" onClick={() => (aplicar(marcarForaDoEdital(fontes, semSugestao)), setConfirmandoFora(false))}>
                Sim, marcar como fora
              </button>
              <button type="button" className="botao secundario" onClick={() => setConfirmandoFora(false)}>
                Cancelar
              </button>
            </>
          ) : (
            <button type="button" className="botao secundario" onClick={() => setConfirmandoFora(true)}>
              Marcar as {semSugestao.length} sem sugestão como fora do edital
            </button>
          )}
        </div>
      )}
      {seguras.length > 0 && <p className="discreto">O lote só usa sugestões que o próprio app calculou; as sem sugestão continuam com você. Dá para desfazer logo depois.</p>}
      {grupos.map((g, gi) => {
        const qtd = mostrar[g.materia] ?? POR_PAGINA
        return (
          <details key={g.materia} open={gi === 0 || grupos.length === 1}>
            <summary><b>{g.materia}</b> · {g.itens.length} assunto(s), {g.questoes} q{g.comSugestao ? ` · ${g.comSugestao} com sugestão` : ''}</summary>
            <ul className="eq-lista">
              {g.itens.slice(0, qtd).map((p) => (
                <li key={p.noId}>
                  <b>{p.nome}</b> <small className="discreto">{p.caminho.slice(0, -1).join(' › ')} · {p.contagem} q</small>
                  <div className="acoes-form">
                    {p.sugestao && <button type="button" className="botao secundario" onClick={() => aplicar(decidirNos(fontes, [p.noId], { destino: 'item', n: p.sugestao!.n, item: p.sugestao!.item }))}>Ligar a “{p.sugestao.item.slice(0, 50)}”</button>}
                    {escolhendo === p.noId ? (
                      <select aria-label={`Ligar ${p.nome} a um item`} value="" autoFocus onChange={(ev) => { const it = estado.editalItens.find((i) => String(i.n) === ev.target.value); if (it) { aplicar(decidirNos(fontes, [p.noId], { destino: 'item', n: it.n, item: it.item })); setEscolhendo(null) } }}>
                        <option value="">Escolha o item…</option>
                        {estado.editalItens.filter((i) => !p.materiaPlanoId || i.materiaId === p.materiaPlanoId).map((i) => <option key={i.n} value={i.n}>{i.item.slice(0, 70)}</option>)}
                      </select>
                    ) : <button type="button" className="botao secundario" onClick={() => setEscolhendo(p.noId)}>Outro item…</button>}
                    <button type="button" className="botao secundario" onClick={() => aplicar(decidirNos(fontes, [p.noId], { destino: 'fora' }))}>Fora do edital</button>
                  </div>
                </li>
              ))}
            </ul>
            {g.itens.length > qtd && <button type="button" className="botao secundario" onClick={() => setMostrar({ ...mostrar, [g.materia]: qtd + POR_PAGINA * 2 })}>Mostrar mais ({g.itens.length - qtd} restantes)</button>}
          </details>
        )
      })}
      {!grupos.length && <p className="discreto">Nada neste filtro.</p>}
    </div>
  )
}
