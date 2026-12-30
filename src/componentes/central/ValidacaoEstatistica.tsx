import { useMemo } from 'react'
import { useEstado } from '../../dados/Estado'
import { hojeDoApp } from '../../dados/hoje'
import { provasDoEstado } from '../../dominio/importacao'
import { estruturaDaProva } from '../../dominio/notaSimulada'
import { backtestDeTopicos, backtestDoRetorno, type SituacaoValidacao } from '../../dominio/validacaoEstatistica'

const n2 = (v: number) => (Math.round(v * 100) / 100).toString().replace('.', ',')

function Selo({ s }: { s: SituacaoValidacao }) {
  return <span className={s === 'validada' ? 'selo-validacao ok' : 'selo-validacao'}>{s === 'validada' ? 'Validada em dados passados' : 'Estimativa não validada'}</span>
}

/** Mostra se a previsão por tópico e o retorno em pontos por hora passaram num teste com dados que o app ainda não tinha visto. */
export function ValidacaoEstatistica() {
  const { estado } = useEstado()
  const hoje = hojeDoApp()
  const topicos = useMemo(() => backtestDeTopicos(provasDoEstado(estado), estado.editalItens), [estado])
  const retorno = useMemo(() => {
    const est = estruturaDaProva(estado, hoje)
    const q = new Map<string, number>()
    est.materias.forEach((m, id) => q.set(id, m.questoes))
    return backtestDoRetorno(estado, q)
  }, [estado, hoje])

  return (
    <section className="cartao">
      <h2>Estas estimativas já acertaram antes?</h2>
      <p className="discreto">
        O app esconde cada previsão de si mesmo e tenta acertá-la só com o que existia antes. Se não vence uma regra simples, ou se faltam dados, ele diz que a
        estimativa <b>não está validada</b>: o número continua aparecendo, mas não como certeza.
      </p>
      <h3>Previsão por tópico dentro da matéria <Selo s={topicos.situacao} /></h3>
      <p>{topicos.motivo}</p>
      {topicos.modelos.length > 0 && (
        <table className="tabela-validacao">
          <caption className="sr-only">Erro médio da previsão por tópico, em pontos percentuais da matéria</caption>
          <thead><tr><th scope="col">Modelo</th><th scope="col">Erro médio (p.p.)</th></tr></thead>
          <tbody>{topicos.modelos.map((m) => <tr key={m.nome}><th scope="row">{m.nome}</th><td>{n2(m.maePontos)}</td></tr>)}</tbody>
        </table>
      )}
      <h3>Retorno em pontos por hora <Selo s={retorno.situacao} /></h3>
      <p>{retorno.motivo}</p>
      {retorno.modelos.length > 0 && (
        <table className="tabela-validacao">
          <caption className="sr-only">Correlação de postos entre o ranking previsto e o ganho que aconteceu</caption>
          <thead><tr><th scope="col">Modelo</th><th scope="col">Correlação (Spearman)</th></tr></thead>
          <tbody>{retorno.modelos.map((m) => <tr key={m.nome}><th scope="row">{m.nome}</th><td>{n2(m.spearman)}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  )
}
