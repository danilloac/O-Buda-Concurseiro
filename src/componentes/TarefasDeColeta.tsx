import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { ETAPAS_ORDEM, ROTULO_ETAPA, filtrarTarefas, tarefasDeColeta } from '../dominio/fontes/tarefas'
import { fontesVazias } from '../dominio/fontes/serie'
import { NOME_UNIVERSO, UNIVERSOS, urlHttpSegura, type EtapaDaColeta, type Universo } from '../dominio/planejarFontes'
import type { AbaFontes } from '../dominio/fontes/visaoGeral'
import { useCopiar } from './central/useCopiar'

/**
 * Tarefas de coleta: o roteiro guardado em "Planejar coleta", como lista de trabalho.
 * Marcar uma tarefa só muda o andamento do roteiro; nenhuma estatística muda e nada é ativado.
 */
export function TarefasDeColeta({ ir }: { ir: (aba: AbaFontes, ancora?: string) => void }) {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const r = useMemo(() => tarefasDeColeta(estado, hoje), [estado, hoje])
  const [universo, setUniverso] = useState<Universo | ''>('')
  const [etapa, setEtapa] = useState<EtapaDaColeta | 'abertas' | ''>('abertas')
  const { estado: copiado, copiar } = useCopiar()

  if (!r) {
    return (
      <section className="cartao formulario">
        <h2>Tarefas de coleta</h2>
        <p>Ainda não há roteiro guardado. As tarefas nascem do plano de coleta: gere o pedido, cole a resposta da IA e guarde o plano.</p>
        <p className="discreto">Se você já tem os dados, não precisa de roteiro: importe direto.</p>
        <div className="acoes-form">
          <button type="button" className="botao" onClick={() => ir('planejar')}>Planejar minha coleta</button>
          <button type="button" className="botao secundario" onClick={() => ir('coletar')}>Importar fonte</button>
        </div>
      </section>
    )
  }
  const marcar = (chave: string, e: EtapaDaColeta) =>
    atualizar((s) => {
      const f = s.fontes ?? fontesVazias()
      if (!f.coleta) return s
      return { ...s, fontes: { ...f, coleta: { ...f.coleta, etapas: { ...f.coleta.etapas, [chave]: e } } } }
    })
  const visiveis = filtrarTarefas(r.tarefas, { universo, etapa })
  return (
    <section className="cartao formulario" aria-labelledby="tarefas-titulo">
      <h2 id="tarefas-titulo">Tarefas de coleta</h2>
      {r.erro ? (
        <p className="erro">O roteiro guardado não passou na conferência: {r.erro} Abra “Planejar coleta” e cole a resposta de novo.</p>
      ) : (
        <>
          <p className="discreto">
            {r.faltam} tarefa(s) em aberto de {r.tarefas.length}. Isto mede o trabalho do roteiro, não a qualidade das estatísticas: importar uma fonte ainda não a torna elegível nem ativa.
          </p>
          <div className="grade-campos">
            <label className="campo">
              Mostrar
              <select value={etapa} onChange={(ev) => setEtapa(ev.target.value as typeof etapa)}>
                <option value="abertas">Em aberto</option>
                <option value="">Todas</option>
                {ETAPAS_ORDEM.map((x) => (
                  <option key={x} value={x}>{ROTULO_ETAPA[x]}</option>
                ))}
              </select>
            </label>
            <label className="campo">
              Para qual pergunta
              <select value={universo} onChange={(ev) => setUniverso(ev.target.value as Universo | '')}>
                <option value="">Todas</option>
                {UNIVERSOS.map((u) => (
                  <option key={u} value={u}>{u} — {NOME_UNIVERSO[u]}</option>
                ))}
              </select>
            </label>
          </div>
          {visiveis.length === 0 && <p className="discreto">Nenhuma tarefa neste filtro.</p>}
          <ul className="lista-coleta">
            {visiveis.map((t) => {
              const link = urlHttpSegura(t.item.prova?.urlFonte)
              return (
                <li key={t.item.chave} className="cartao interno">
                  <div>
                    <b>{t.item.titulo}</b> {t.item.universos.map((u) => <span key={u} className="selo">{u}</span>)}{' '}
                    <span className="discreto">{t.item.prioridade === 'essencial' ? 'essencial' : 'ampliada'} · {ROTULO_ETAPA[t.etapa]}{t.derivada ? ' (encontrada na biblioteca)' : ''}</span>
                  </div>
                  {t.motivo && <p className="discreto">Por quê: {t.motivo}</p>}
                  <p>Próximo passo: {t.proximoPasso}</p>
                  {t.semConfirmacao && <p className="aviso">Marcada como importada, mas não encontrei esta fonte na biblioteca. Confira se a importação foi feita.</p>}
                  <div className="linha-acoes">
                    {!t.derivada && (
                      <select aria-label={`Andamento de ${t.item.titulo}`} value={t.etapa} onChange={(ev) => marcar(t.item.chave, ev.target.value as EtapaDaColeta)}>
                        {ETAPAS_ORDEM.map((x) => <option key={x} value={x}>{ROTULO_ETAPA[x]}</option>)}
                      </select>
                    )}
                    {link && <a className="botao secundario pequeno" href={link} target="_blank" rel="noopener noreferrer">Abrir fonte</a>}
                    {t.item.tipo === 'prova' && t.etapa !== 'importado' && <Link className="botao secundario pequeno" to="/importar">Importar prova</Link>}
                    {t.item.tipo === 'filtro' && t.etapa !== 'importado' && <button type="button" className="botao secundario pequeno" onClick={() => ir('coletar')}>Colar árvores</button>}
                    {t.item.receita && <button type="button" className="botao secundario pequeno" onClick={() => copiar(t.item.receita!)}>Copiar receita do filtro</button>}
                  </div>
                  {t.item.receita && <details><summary>Receita para criar no Tec</summary><pre className="receita">{t.item.receita}</pre></details>}
                </li>
              )
            })}
          </ul>
          {copiado === 'copiado' && <p className="aviso-ok" aria-live="polite">Receita copiada.</p>}
          {copiado === 'falhou' && <p className="erro">Não consegui copiar: abra a receita e copie à mão.</p>}
        </>
      )}
    </section>
  )
}
