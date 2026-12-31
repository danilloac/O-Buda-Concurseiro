import { useMemo } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { PreencherAlvo } from './PreencherAlvo'
import { SeletorDeContexto } from './SeletorDeContexto'
import { contextoDaColeta } from '../dominio/fontes/contexto'

/** Só aparece com mais de um plano: diz de qual concurso são as fontes e que nada é misturado entre planos. */
export function ContextoDaColeta() {
  const { cofre } = useEstado()
  const hoje = hojeDoApp()
  const ctx = useMemo(() => contextoDaColeta(cofre, hoje), [cofre, hoje])
  if (ctx.escopo === 'unico') return <SeletorDeContexto />
  const outros = ctx.planos.filter((p) => !p.ativo)
  const desc = (p: (typeof ctx.planos)[number]) => [p.banca ? `banca ${p.banca}` : 'banca desconhecida', p.orgao ? `órgão ${p.orgao}` : 'órgão desconhecido', p.cargo ? `cargo ${p.cargo}` : 'cargo desconhecido'].join(', ')
  return (
    <section className="cartao interno contexto-coleta" aria-labelledby="contexto-coleta-titulo">
      <h3 id="contexto-coleta-titulo">Para qual concurso você está coletando</h3>
      <p><b>{ctx.ativo.nome}</b> (plano ativo): {desc(ctx.ativo)}.</p>
      <p className="discreto">Fontes, plano de coleta e cálculo desta Central valem só para este plano. Cada plano tem as suas fontes, e banca, órgão e cargo de um nunca são usados em outro. Para coletar para outro concurso, troque o plano ativo.</p>
      <SeletorDeContexto />
      <PreencherAlvo />
      <details>
        <summary>Outros planos ({outros.length})</summary>
        <ul>{outros.map((p) => <li key={p.id}><b>{p.nome}</b>{p.emEspera ? ' (em espera)' : ''}{p.emFoco ? ' (estudado junto)' : ''}: {desc(p)}.</li>)}</ul>
      </details>
    </section>
  )
}
