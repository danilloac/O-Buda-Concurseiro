import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { revisoesPendentes } from '../dominio/blocosDoDia'
import { qualidadeDosDados } from '../dominio/qualidadeDados'
import { materiasEmAtencao, ritmoDasMaterias } from '../dominio/ritmoMaterias'
import { IconeAjuda, IconeAlvo, IconeErros, IconeRevisao } from './Icones'
import { useFilaDoDia } from './ProximoEstudo'

interface Linha {
  id: string
  icone: ReactNode
  texto: string
  detalhe?: string
  numero: number | string
  rota: string
  /** Pede ação já (atrasada, bloqueia uma decisão). */
  critica?: boolean
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/**
 * Pendências do dia, agrupadas, cada uma com a tela que resolve. Só lê o que o motor já calcula (mesmas fontes do Próximo estudo):
 * não decide nada e não compete com a ação principal. Se não há nada pendente, diz isso.
 */
export function Pendencias() {
  const { estado } = useEstado()
  const hoje = hojeDoApp()
  const { linhas, planos, diagnosticos } = useFilaDoDia()
  const dados = useMemo(() => {
    const rev = revisoesPendentes(estado, hoje)
    const agendadas = rev.filter((r) => r.origem === 'agendada')
    return {
      agendadas: agendadas.length,
      atrasadas: agendadas.filter((r) => r.atrasada).length,
      fila: rev.length - agendadas.length,
      atencao: materiasEmAtencao(ritmoDasMaterias(estado, linhas, hoje)).length,
      qualidade: qualidadeDosDados(estado, hoje),
    }
  }, [estado, hoje, linhas])

  const itens: Linha[] = []
  if (dados.agendadas > 0)
    itens.push({
      id: 'revisoes',
      icone: <IconeRevisao />,
      texto: 'Revisões de hoje',
      detalhe: dados.atrasadas > 0 ? `${plural(dados.atrasadas, 'atrasada', 'atrasadas')}` : undefined,
      numero: dados.agendadas,
      rota: '/revisao?aba=agendadas',
      critica: dados.atrasadas > 0,
    })
  else if (dados.fila > 0)
    itens.push({ id: 'fila', icone: <IconeRevisao />, texto: 'Fila de revisão', detalhe: 'tópicos da teoria para rever', numero: dados.fila, rota: '/revisao' })
  if (diagnosticos.size > 0)
    itens.push({ id: 'diagnostico', icone: <IconeAlvo />, texto: 'Assuntos a diagnosticar', detalhe: 'questões inéditas para descobrir o nível', numero: diagnosticos.size, rota: '/recuperacao' })
  if (planos.size > 0)
    itens.push({ id: 'recuperacao', icone: <IconeErros />, texto: 'Planos de recuperação', detalhe: 'pontos fracos com plano', numero: planos.size, rota: '/recuperacao' })
  if (dados.atencao > 0)
    itens.push({ id: 'atencao', icone: <IconeErros />, texto: dados.atencao === 1 ? 'Matéria pedindo atenção' : 'Matérias pedindo atenção', numero: dados.atencao, rota: '/atencao', critica: true })
  const q = dados.qualidade
  if ((q.confianca === 'baixa' || q.confianca === 'sem base') && q.pendencias[0])
    itens.push({ id: 'dados', icone: <IconeAjuda />, texto: 'Dados limitam as recomendações', detalhe: q.pendencias[0].acao.texto, numero: '1', rota: q.pendencias[0].acao.rota, critica: true })

  return (
    <section className="cartao pendencias" aria-label="Pendências">
      <div className="secao-titulo">
        <h2>Pendências</h2>
      </div>
      {itens.length === 0 ? (
        <p className="discreto pendencias-vazio">Nada pendente por aqui. Siga o próximo estudo.</p>
      ) : (
        <ul className="pendencias-lista">
          {itens.map((i) => (
            <li key={i.id}>
              <Link to={i.rota} className={`pendencia${i.critica ? ' critica' : ''}`}>
                <span className="pendencia-icone">{i.icone}</span>
                <span className="pendencia-texto">
                  <b>{i.texto}</b>
                  {i.detalhe && <small>{i.detalhe}</small>}
                </span>
                <span className="pendencia-numero" aria-label={`${i.numero}`}>
                  {i.numero}
                </span>
                <span className="pendencia-seta" aria-hidden="true">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
