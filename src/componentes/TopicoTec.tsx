import { useMemo } from 'react'
import { acertoDoEdital } from '../dominio/materias'
import { useEstado } from '../dados/Estado'
import { resolvedorDeEquivalencias, type Resolvedor } from '../dominio/equivalencia'

/** Equivalência Tec → edital do plano ativo (calculada uma vez por mudança no edital). */
export function useEquivalencia(): Resolvedor {
  const { estado } = useEstado()
  return useMemo(
    () => resolvedorDeEquivalencias({ editalItens: estado.editalItens, equivalencias: estado.equivalencias, materias: estado.materias }),
    [estado.editalItens, estado.equivalencias, estado.materias],
  )
}

/** Acerto de cada item do edital pelo Log e os itens que já têm questões (status Questões automático). */
export function useAcertoDoEdital() {
  const { estado } = useEstado()
  return useMemo(() => {
    const porItem = acertoDoEdital(estado)
    const comQuestoes = new Set([...porItem].filter(([, x]) => x.resolvidas > 0).map(([n]) => n))
    return { porItem, comQuestoes }
  }, [estado.editalItens, estado.equivalencias, estado.materias, estado.log]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** Só a linha menor: "Edital 42 · Texto do item" (nada se o tópico não tem item). */
export function ItemEquivalente({ materiaId, topico, className = '' }: { materiaId: string; topico: string; className?: string }) {
  const eq = useEquivalencia()(materiaId, topico)
  if (!eq.item) return null
  return (
    <small className={`topico-edital ${className}`} title={eq.origem === 'auto' ? 'Equivalência sugerida pelo nome' : 'Equivalência confirmada'}>
      <span className="te-n">Edital {eq.item.n}</span> · {eq.item.item}
    </small>
  )
}

/**
 * Nome do tópico como aparece em todo o app: o nome da árvore do Tec em destaque e, embaixo,
 * menor, o item equivalente do edital com o número.
 */
export function TopicoTec({ materiaId, topico, vazio = 'Sem tópico', className = '' }: { materiaId: string; topico: string; vazio?: string; className?: string }) {
  return (
    <span className={`topico-tec ${className}`}>
      <span className="tt-nome">{topico || vazio}</span>
      {topico && <ItemEquivalente materiaId={materiaId} topico={topico} />}
    </span>
  )
}
