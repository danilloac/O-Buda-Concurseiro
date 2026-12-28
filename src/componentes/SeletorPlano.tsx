import { useNavigate } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { planosSemEspera, todosOsPlanos, trocarPlano } from '../dominio/planos'

/** Duas letras do nome do plano (ou o início dele), para o botão compacto. */
export function siglaDoPlano(nome: string): string {
  const palavras = nome.trim().split(/[\s\-–—/]+/).filter((p) => /[\p{L}\p{N}]/u.test(p))
  if (palavras.length === 0) return '?'
  if (palavras.length === 1) return Array.from(palavras[0]).slice(0, 3).join('').toUpperCase()
  return (Array.from(palavras[0])[0] + Array.from(palavras[1])[0]).toUpperCase()
}

/** Troca o plano de estudo ativo. Só aparece com mais de um plano (com um só, leva à tela Planos). */
export function SeletorPlano() {
  const { cofre, atualizarCofre } = useEstado()
  const ir = useNavigate()
  // Planos em espera não aparecem na lista (não podem ser o ativo), mas o seletor continua levando à tela Planos.
  const planos = planosSemEspera(cofre)
  if (todosOsPlanos(cofre).length < 2) return null
  const nomeAtual = cofre.atual.parametros.concurso || 'Sem nome'
  return (
    <label className="seletor-plano" title={`Plano de estudo: ${nomeAtual}`}>
      <span className="seletor-plano-rotulo">Plano de estudo</span>
      {/* Na lateral só de ícones (900 a 1099 px ou recolhida) o seletor vira esta sigla; o select fica por cima, invisível, e abre do mesmo jeito */}
      <span className="seletor-plano-sigla" aria-hidden="true">
        {siglaDoPlano(nomeAtual)}
      </span>
      <select
        aria-label={`Plano de estudo (atual: ${nomeAtual})`}
        value={cofre.atual.planoId}
        onChange={(ev) => {
          if (ev.target.value === '__gerenciar') return ir('/planos')
          atualizarCofre((c) => trocarPlano(c, ev.target.value))
        }}
      >
        {planos.map((p) => (
          <option key={p.planoId} value={p.planoId}>
            {p.parametros.concurso || 'Sem nome'}
          </option>
        ))}
        <option value="__gerenciar">Gerenciar planos…</option>
      </select>
    </label>
  )
}
