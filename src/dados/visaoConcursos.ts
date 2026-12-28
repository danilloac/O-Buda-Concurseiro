import { useMemo } from 'react'
import { hojeISO } from '../dominio/datas'
import { visaoDosConcursos, type VisaoConcursos } from '../dominio/multiConcurso'
import { useEstado } from './Estado'

/** O plano ativo visto junto com os outros concursos em foco (igual ao plano ativo quando só um está em foco). */
export function useVisaoConcursos(): VisaoConcursos {
  const { cofre } = useEstado()
  const hoje = hojeISO()
  return useMemo(() => visaoDosConcursos(cofre, hoje), [cofre, hoje])
}
