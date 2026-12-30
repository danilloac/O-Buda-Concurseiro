import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { ETAPAS_ORDEM, ROTULO_ETAPA, filtrarTarefas, tarefasDeColeta } from '../dominio/fontes/tarefas'
import { fontesVazias } from '../dominio/fontes/serie'
import { NOME_UNIVERSO, UNIVERSOS, type EtapaDaColeta, type Universo } from '../dominio/planejarFontes'
import type { AbaFontes } from '../dominio/fontes/visaoGeral'
import { CartaoDeTarefa } from './CartaoDeTarefa'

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
  const [recem, setRecem] = useState<Set<string>>(new Set())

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
  // quem acabou de ser concluído aqui continua à vista, com o recibo, até a pessoa sair da aba
  const visiveis = r.tarefas.filter((t) => recem.has(t.item.chave) || filtrarTarefas([t], { universo, etapa }).length > 0)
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
            {visiveis.map((t) => <CartaoDeTarefa key={t.item.chave} t={t} aoMarcar={marcar} aoComecar={() => undefined} aoConcluir={(c) => setRecem((x) => new Set(x).add(c))} />)}
          </ul>
        </>
      )}
    </section>
  )
}
