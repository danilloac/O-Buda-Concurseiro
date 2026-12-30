import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { ETAPAS_ORDEM, ROTULO_ETAPA, confirmarMesmoFiltro, loteDoFiltro, type TarefaDeColeta } from '../dominio/fontes/tarefas'
import { fontesVazias, novaSerie } from '../dominio/fontes/serie'
import type { EstadoFontes, FiltrosDaSerie } from '../dominio/fontes/tipos'
import { NOME_UNIVERSO, urlHttpSegura, type EtapaDaColeta, type ItemDeColeta } from '../dominio/planejarFontes'
import { AdicionarProva } from './central/AdicionarProva'
import { useCopiar } from './central/useCopiar'
import { ImportarFonteUnica } from './ImportarFonteUnica'

const normaliza = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const slug = (t: string) => normaliza(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)

/** Filtro da tarefa como série do Tec. O rótulo é o nome do filtro: é por ele que o roteiro reconhece que o ano entrou. */
function filtrosDaSerie(f: NonNullable<ItemDeColeta['filtro']>): FiltrosDaSerie {
  return { bancas: f.bancas, orgaos: f.orgaosIncluir, cargos: f.cargosAreas, area: '', escopo: f.escopo === 'completo' ? 'conteudo-completo' : 'restrito', amostragem: 'desconhecida', anuladas: 'incluidas', outros: '' }
}

/** Colar as duas árvores daquele ano ali mesmo: reaproveita a importação única, com série, ano, banca, órgão e cargo vindos da tarefa. */
function PreencherFiltro({ item, aoComecar, aoSalvar }: { item: ItemDeColeta; aoComecar: () => void; aoSalvar: () => void }) {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const f = item.filtro!
  const fontes = estado.fontes ?? fontesVazias()
  const existente = fontes.series.find((s) => normaliza(s.rotulo) === normaliza(f.serie))
  const nova = useMemo(() => novaSerie(f.serie, filtrosDaSerie(f), hoje, `serie-coleta-${slug(f.serie)}`), [f, hoje])
  const serie = existente ?? nova
  const fontesComSerie: EstadoFontes = existente ? fontes : { ...fontes, series: [...fontes.series, nova] }
  // o plano de coleta guardado nunca é perdido por uma gravação feita com uma cópia antiga das fontes
  const gravar = (x: EstadoFontes) => atualizar((e) => ({ ...e, fontes: { ...x, ...(e.fontes?.coleta ? { coleta: e.fontes.coleta } : {}) } }))
  return (
    <ImportarFonteUnica
      compacto fontes={fontesComSerie} gravar={gravar} hoje={hoje} serie={serie}
      rascunhoChave={`${estado.planoId}:fontes.coleta.rascunho.${item.chave}`} anoPadrao={item.ano} aoComecar={aoComecar} aoSalvar={aoSalvar}
    />
  )
}

/**
 * A mesma peça na Lista de coleta do Planejar e na aba Tarefas de coleta: mesmo rascunho, mesmo andamento.
 * O andamento muda sozinho quando a fonte entra; o seletor manual fica em segundo plano.
 */
export function CartaoDeTarefa({ t, aoMarcar, aoComecar, aoConcluir }: { t: TarefaDeColeta; aoMarcar: (chave: string, e: EtapaDaColeta) => void; aoComecar: () => void; aoConcluir?: (chave: string) => void }) {
  const { estado, atualizar } = useEstado()
  const [marcou, setMarcou] = useState(false)
  const { estado: copiado, copiar } = useCopiar()
  const [concluiu, setConcluiu] = useState<string | null>(null)
  const i = t.item
  const link = urlHttpSegura(i.prova?.urlFonte)
  const falta = t.incompleta
  const preencher = (t.etapa !== 'importado' && t.etapa !== 'descartado') || concluiu !== null
  const lote = loteDoFiltro(estado, i)
  const terminou = (resumo: string) => { setConcluiu(resumo); aoConcluir?.(i.chave) }
  return (
    <li className="cartao interno tarefa-coleta">
      <div>
        <b>{i.titulo}</b>{' '}
        {i.universos.map((u) => <span key={u} className="selo" title={NOME_UNIVERSO[u]}>{NOME_UNIVERSO[u].split(' (')[0]}</span>)}{' '}
        <span className="discreto">{i.prioridade === 'essencial' ? 'essencial' : 'ampliada'} · {ROTULO_ETAPA[t.etapa]}{t.derivada ? ' (encontrada na biblioteca)' : ''}</span>
      </div>
      {t.motivo && <p className="discreto">Por quê: {t.motivo}</p>}
      <p>Próximo passo: {t.proximoPasso}</p>
      {t.semConfirmacao && <p className="aviso">Marcada como importada, mas não encontrei esta fonte na biblioteca. Confira se a importação foi feita.</p>}
      {falta && <p className="aviso">Entrou incompleto: falta {falta}. Cole o que falta em “Preencher aqui” e salve de novo.</p>}
      {lote?.status === 'nao-confirmado' && (
        <div className="confirmar-filtro">
          <label className="check-simples"><input type="checkbox" checked={marcou} onChange={(ev) => setMarcou(ev.target.checked)} /> As duas árvores são do mesmo filtro, período e seleção</label>
          <div className="linha-acoes"><button type="button" className="botao secundario pequeno" disabled={!marcou} onClick={() => { atualizar((e) => ({ ...e, fontes: confirmarMesmoFiltro(e.fontes ?? fontesVazias(), lote, hojeDoApp()) })); setMarcou(false) }}>Confirmar</button></div>
        </div>
      )}
      <div className="linha-acoes">
        {link && <a className="botao secundario pequeno" href={link} target="_blank" rel="noopener noreferrer">Abrir fonte</a>}
        {i.receita && <button type="button" className="botao secundario pequeno" onClick={() => copiar(i.receita!)}>Copiar receita do filtro</button>}
        {copiado === 'copiado' && <span className="aviso-ok" aria-live="polite">Receita copiada.</span>}
        {copiado === 'falhou' && <span className="erro">Não consegui copiar: abra a receita e copie à mão.</span>}
      </div>
      {i.receita && <details><summary>Receita para criar no Tec</summary><pre className="receita">{i.receita}</pre></details>}
      {(preencher || falta) && (i.filtro || i.prova) && (
        <details className="preencher-tarefa" open={falta ? true : undefined}>
          <summary>Preencher aqui</summary>
          <p className="discreto">Pode parar e continuar depois, nesta lista ou na aba Tarefas de coleta: o que você colar fica guardado e o plano é guardado sozinho. Nada é ativado.</p>
          {i.filtro && <PreencherFiltro item={i} aoComecar={aoComecar} aoSalvar={() => terminou('filtro')} />}
          {i.prova && !i.filtro && (
            <>
              <AdicionarProva
                compacto aoComecar={aoComecar}
                rascunhoChave={`${estado.planoId}:fontes.coleta.rascunho.${i.chave}`}
                fichaInicial={{ concurso: i.prova.concurso, orgao: i.prova.orgao, banca: i.prova.banca, cargo: i.prova.cargo, data: i.prova.dataAplicacao ?? '' }}
                aoTerminar={(resumo) => terminou(resumo)}
              />
              {concluiu && concluiu !== 'filtro' && <p className="aviso-ok" role="status">{concluiu}</p>}
            </>
          )}
        </details>
      )}
      {!t.derivada && (
        <details className="andamento-manual">
          <summary>Ajustar o andamento à mão</summary>
          <p className="discreto">O andamento muda sozinho quando a fonte entra. Use isto só para anotar, por exemplo, que você já baixou o arquivo ou vai dispensar o item.</p>
          <label className="campo">
            Andamento de {i.titulo}
            <select value={t.etapa} onChange={(ev) => aoMarcar(i.chave, ev.target.value as EtapaDaColeta)}>
              {ETAPAS_ORDEM.map((x) => <option key={x} value={x}>{ROTULO_ETAPA[x]}</option>)}
            </select>
          </label>
        </details>
      )}
    </li>
  )
}
