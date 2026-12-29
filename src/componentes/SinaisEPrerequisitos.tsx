import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { sinalDeEstagnacao, sinalDeMemorizacao } from '../dominio/aprendizagem'
import { hojeDoApp } from '../dados/hoje'
import { assuntosDoEstado } from '../dominio/dominioAssunto'
import { beneficiosIndiretos, lerRelacoes, promptDePrerequisitos } from '../dominio/prerequisitos'

/** Sinais de aprendizagem por matéria (memorização e estagnação) e mapa de pré-requisitos, na tela de recuperação. */
export function SinaisEPrerequisitos() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const [colado, setColado] = useState('')
  const [msg, setMsg] = useState<string[]>([])
  const [copiado, setCopiado] = useState(false)
  const porMateria = useMemo(() => assuntosDoEstado(estado, hoje), [estado, hoje])

  const sinais = useMemo(() => {
    return estado.materias
      .map((m) => {
        const linhas = estado.log.filter((l) => l.materiaId === m.id)
        const minutos = (estado.sessoes ?? []).filter((s) => s.materiaId === m.id).reduce((a, s) => a + s.minutos, 0)
        const mem = sinalDeMemorizacao(linhas)
        const est = sinalDeEstagnacao(linhas, minutos > 0 ? minutos : null)
        return { nome: m.nome, mem, est }
      })
      .filter((x) => x.mem.estado === 'possivel' || x.est.estado === 'estagnado')
  }, [estado.materias, estado.log, estado.sessoes])

  const assuntos = useMemo(() => [...porMateria.values()].flatMap((d) => d.assuntos).filter((a) => a.faixa !== 'fora'), [porMateria])
  const nomes = useMemo(() => new Map(assuntos.map((a) => [String(a.n), a.item])), [assuntos])
  const relacoes = estado.prerequisitos ?? []
  const beneficios = useMemo(
    () => beneficiosIndiretos(relacoes, assuntos.map((a) => ({ id: String(a.n), ganho: a.ganho, dominio: a.dominio.provisorio ? null : a.dominio.estimado }))),
    [relacoes, assuntos],
  )

  const copiar = async () => {
    const top = [...assuntos].sort((a, b) => b.ganho - a.ganho).slice(0, 80)
    try {
      await navigator.clipboard.writeText(promptDePrerequisitos(top.map((a) => ({ id: String(a.n), nome: a.item })), estado.parametros.concurso))
      setCopiado(true)
    } catch {
      setMsg(['Não consegui copiar sozinho. Tente de novo.'])
    }
  }
  const aplicar = () => {
    const r = lerRelacoes(colado, new Set(nomes.keys()))
    if (!r.ok) return setMsg([r.erro])
    atualizar((e) => ({ ...e, prerequisitos: r.relacoes.length ? r.relacoes : undefined }))
    setMsg([`${r.relacoes.length} relação(ões) salvas.`, ...r.avisos])
    setColado('')
  }

  return (
    <section className="cartao" id="sinais-aprendizagem">
      <h2>Sinais de aprendizagem</h2>
      {sinais.length === 0 ? (
        <p className="discreto">Nenhum sinal por enquanto. Eles só aparecem com amostra suficiente (refeitas e inéditas separadas, ao menos 4 avaliações e 120 min).</p>
      ) : (
        <ul className="saude-detalhes">
          {sinais.map((s) => (
            <li key={s.nome}>
              <b>{s.nome}:</b> {s.mem.estado === 'possivel' && s.mem.frase} {s.est.estado === 'estagnado' && s.est.frase}
            </li>
          ))}
        </ul>
      )}
      <h2>Pré-requisitos</h2>
      {beneficios.length > 0 ? (
        <ul className="saude-detalhes">
          {beneficios.slice(0, 5).map((b) => (
            <li key={b.fundamento}>
              <b>{nomes.get(b.fundamento) ?? b.fundamento}:</b> {b.frase}
            </li>
          ))}
        </ul>
      ) : (
        <p className="discreto">{relacoes.length ? 'Nenhum fundamento fraco trava assunto de alto ganho agora.' : 'Nenhuma relação informada. Peça à sua IA e cole a resposta abaixo; o app valida e recusa ciclos.'}</p>
      )}
      <details>
        <summary>Importar pré-requisitos por prompt</summary>
        <button type="button" className="botao secundario pequeno" onClick={copiar}>
          {copiado ? 'Prompt copiado' : 'Copiar prompt'}
        </button>
        <textarea rows={4} value={colado} onChange={(e) => setColado(e.target.value)} placeholder="Cole aqui a resposta em JSON" aria-label="Resposta da IA com os pré-requisitos" />
        <button type="button" className="botao pequeno" disabled={!colado.trim()} onClick={aplicar}>
          Validar e salvar
        </button>
        {msg.map((m) => (
          <p key={m} className="discreto" role="status">{m}</p>
        ))}
      </details>
    </section>
  )
}
