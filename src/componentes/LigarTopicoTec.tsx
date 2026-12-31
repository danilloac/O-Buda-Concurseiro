import { useMemo, useRef, useState } from 'react'
import { useAoAbrir } from './useAoAbrir'
import { useEstado } from '../dados/Estado'
import { definirEquivalencia, topicosDoTec } from '../dominio/equivalencia'
import { nomesDaArvoreTec } from '../dominio/dominioAssunto'

/**
 * Janela "Ligar a um tópico do Tec" aberta no próprio cartão do Hoje: a matéria vem escolhida (a do assunto) e o segundo campo lista
 * os tópicos do Tec dessa matéria (Log, caderno de erros e a árvore importada). Trocar a matéria troca os tópicos.
 */
export function LigarTopicoTec({ materiaId, n, item, fechar }: { materiaId: string; n: number; item: string; fechar: () => void }) {
  const { estado, atualizar } = useEstado()
  const caixa = useRef<HTMLDivElement>(null)
  useAoAbrir(caixa, fechar)
  const [materia, setMateria] = useState(materiaId)
  const [topico, setTopico] = useState('')
  const itemEdital = estado.editalItens.find((i) => i.materiaId === materiaId && i.n === n)
  const topicos = useMemo(() => {
    const dados = topicosDoTec(estado)
      .filter((t) => t.materiaId === materia)
      .sort((a, b) => b.resolvidas - a.resolvidas || a.topico.localeCompare(b.topico, 'pt-BR'))
    const vistos = new Set(dados.map((t) => t.topico.toLowerCase()))
    const arvore = nomesDaArvoreTec(estado)
      .filter((nome) => !vistos.has(nome.toLowerCase()))
      .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    return { dados, arvore }
  }, [estado, materia])
  const outraMateria = materia !== materiaId
  const ligar = () => {
    if (!topico || !itemEdital) return
    atualizar((e) => definirEquivalencia(e, materia, topico, itemEdital))
    fechar()
  }
  return (
    <div className="folha-fundo centro" onClick={fechar}>
      <div className="folha" role="dialog" aria-modal="true" aria-labelledby="ligar-tec-titulo" tabIndex={-1} ref={caixa} onClick={(e) => e.stopPropagation()}>
        <div className="folha-cabeca">
          <h2 id="ligar-tec-titulo">Ligar a um tópico do Tec</h2>
          <button type="button" className="fechar" aria-label="Fechar" onClick={fechar}>
            ×
          </button>
        </div>
        <p className="discreto">
          Assunto do edital: <b>{item}</b>. Depois de ligado, ele passa a ser medido pelas questões do tópico escolhido, inclusive as já registradas.
        </p>
        <label className="campo">
          <span>Matéria</span>
          <select
            value={materia}
            onChange={(ev) => {
              setMateria(ev.target.value)
              setTopico('')
            }}
          >
            {estado.materias.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          <span>Tópico do Tec</span>
          <select value={topico} onChange={(ev) => setTopico(ev.target.value)} disabled={!topicos.dados.length && !topicos.arvore.length}>
            <option value="">{topicos.dados.length || topicos.arvore.length ? 'Escolha o tópico…' : 'Nenhum tópico do Tec conhecido nesta matéria'}</option>
            {topicos.dados.length > 0 && (
              <optgroup label="Seus tópicos (questões ou caderno de erros)">
                {topicos.dados.map((t) => (
                  <option key={t.topico} value={t.topico}>
                    {t.topico} {t.resolvidas ? `(${t.resolvidas} q)` : ''}
                  </option>
                ))}
              </optgroup>
            )}
            {topicos.arvore.length > 0 && (
              <optgroup label="Árvore do Tec importada">
                {topicos.arvore.map((nome) => (
                  <option key={nome} value={nome}>
                    {nome}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        {outraMateria && <p className="discreto">O tópico é de outra matéria: as questões dele contam neste assunto, e a matéria de origem continua medindo as dela.</p>}
        <div className="acoes-form">
          <button type="button" className="botao" disabled={!topico} onClick={ligar}>
            Ligar
          </button>
          <button type="button" className="botao secundario" onClick={fechar}>
            Cancelar
          </button>
        </div>
      </div>
    </div>
  )
}
