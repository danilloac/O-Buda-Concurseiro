import { useMemo, useState } from 'react'
import { useEstado } from '../../dados/Estado'
import { impactoDaAtualizacao, type ImpactoDaAtualizacao } from '../../dominio/central'
import { indiceDoEdital } from '../../dominio/centralProvas'
import { hojeISO } from '../../dominio/datas'
import { rotuloDaProva, somaDaProva } from '../../dominio/provasAnteriores'
import { aproveitarProvas, contagensReligadas, fontesDeProvas, lerLigacoes, promptDeLigacao, religarProva, type Escolhas } from '../../dominio/reaproveitarProvas'
import { useCopiar } from './useCopiar'

const NOME = { alta: 'alta', media: 'média', baixa: 'baixa', sem: 'sem lugar' } as const

/** Traz as provas de outro plano (ex.: TRT 8 → TRT 23, mesma banca) religando os assuntos ao edital deste plano. A origem não muda. */
export function AproveitarProvas({ aoTerminar }: { aoTerminar: (resumo: string, impacto: ImpactoDaAtualizacao) => void }) {
  const { cofre, lerEstado, atualizar } = useEstado()
  const fontes = useMemo(() => fontesDeProvas(cofre), [cofre])
  const [fonteId, setFonteId] = useState<string>(fontes[0]?.plano.planoId ?? '')
  const [marcadas, setMarcadas] = useState<Record<string, boolean>>({})
  const [escolhas, setEscolhas] = useState<Record<string, Escolhas>>({})
  const [resposta, setResposta] = useState('')
  const [aviso, setAviso] = useState('')
  const { copiar, estado: copia } = useCopiar()
  const destino = cofre.atual
  const fonte = fontes.find((f) => f.plano.planoId === fonteId)
  const indice = useMemo(() => indiceDoEdital(destino), [destino])

  const previas = useMemo(() => (fonte ? fonte.provas.map((p) => ({ p, previa: religarProva(destino, fonte.plano, p, indice) })) : []), [fonte, destino, indice])
  const selecionadas = previas.filter(({ p, previa }) => marcadas[p.id] ?? !previa.repetida)
  const pendentes = selecionadas.flatMap(({ p, previa }) =>
    contagensReligadas(previa.linhas, escolhas[p.id] ?? {}).semLugar.map((l) => ({ ...l, prova: p.id })),
  )

  if (!fontes.length)
    return (
      <section className="cartao formulario central-adicionar">
        <h2>Aproveitar provas de outro plano</h2>
        <p className="discreto">
          Não há outro plano com provas guardadas. Quando você criar o plano do próximo concurso (por exemplo o TRT 23 depois do TRT 8), volte aqui para trazer as provas da mesma banca sem importar tudo de novo.
        </p>
      </section>
    )

  const itensDestino = indice.itens
  const mudar = (prova: string, id: number, v: string) =>
    setEscolhas((e) => {
      const da = { ...(e[prova] ?? {}) }
      if (v === '') delete da[id]
      else da[id] = v === '-' ? null : Number(v)
      return { ...e, [prova]: da }
    })

  const aplicarResposta = () => {
    const { escolhas: lidas, invalidos } = lerLigacoes(destino, resposta)
    // as linhas do prompt são numeradas por prova na ordem das pendentes: L<posição>
    setEscolhas((atuais) => {
      const novo = { ...atuais }
      pendentes.forEach((l, k) => {
        if (!Object.prototype.hasOwnProperty.call(lidas, k)) return
        novo[l.prova] = { ...(novo[l.prova] ?? {}), [l.id]: lidas[k] }
      })
      return novo
    })
    setAviso(`${Object.keys(lidas).length} ligações lidas da resposta${invalidos.length ? `; ignorei códigos que não existem neste edital (${invalidos.join(', ')})` : ''}. Confira abaixo antes de trazer.`)
    setResposta('')
  }

  const trazer = () => {
    if (!fonte) return
    const antes = lerEstado()
    const hoje = hojeISO()
    const r = aproveitarProvas(antes, fonte.plano, selecionadas.map(({ p }) => ({ id: p.id, escolhas: escolhas[p.id] })), { hoje })
    if (!r.entraram) {
      setAviso(r.ignoradas.length ? `Nada foi trazido: ${r.ignoradas.map((x) => `${x.rotulo} (${x.motivo})`).join('; ')}.` : 'Nenhuma prova selecionada.')
      return
    }
    atualizar(() => r.estado)
    const impacto = impactoDaAtualizacao(antes, r.estado, hoje)
    const extra = r.ignoradas.length ? ` Não entraram: ${r.ignoradas.map((x) => `${x.rotulo} (${x.motivo})`).join('; ')}.` : ''
    aoTerminar(
      `${r.entraram} ${r.entraram === 1 ? 'prova aproveitada' : 'provas aproveitadas'} de “${fonte.nome}”${r.questoesSemLugar ? `; ${r.questoesSemLugar} questões ficaram sem assunto (aparecem como sem classificação)` : ''}. O plano de origem não mudou.${extra}`,
      impacto,
    )
  }

  const prompt = promptDeLigacao(destino, pendentes.map((l, k) => ({ id: k, materia: l.materia, texto: l.texto })))

  return (
    <section className="cartao formulario central-adicionar">
      <h2>Aproveitar provas de outro plano</h2>
      <p className="discreto">
        As provas continuam no plano de origem, que não muda. Aqui elas são copiadas para este plano e cada assunto é religado ao item mais parecido do edital deste plano. O que o app não conseguir ligar fica listado para você escolher ou deixar de fora (vira “sem classificação”, nunca zero de assunto). Uma prova que já está aqui não entra de novo.
      </p>
      <label>
        Trazer de
        <select value={fonteId} onChange={(e) => { setFonteId(e.target.value); setMarcadas({}); setEscolhas({}) }}>
          {fontes.map((f) => (
            <option key={f.plano.planoId} value={f.plano.planoId}>
              {f.nome} ({f.provas.length} {f.provas.length === 1 ? 'prova' : 'provas'}){f.mesmaBanca ? ' · mesma banca' : ''}
            </option>
          ))}
        </select>
      </label>
      {!itensDestino.length && <p className="aviso">Este plano ainda não tem edital: importe o edital antes, para as provas terem onde se apoiar.</p>}

      {previas.map(({ p, previa }) => {
        const esc = escolhas[p.id] ?? {}
        const { semLugar } = contagensReligadas(previa.linhas, esc)
        const marcada = marcadas[p.id] ?? !previa.repetida
        const baixas = previa.linhas.filter((l) => l.n !== null && (l.nivel === 'baixa' || l.versaoDiferente) && !Object.prototype.hasOwnProperty.call(esc, l.id)).length
        return (
          <div key={p.id} className="central-passo">
            <label className="linha">
              <input type="checkbox" checked={marcada} disabled={!!previa.repetida} onChange={(e) => setMarcadas((m) => ({ ...m, [p.id]: e.target.checked }))} />{' '}
              <b>{rotuloDaProva(p)}</b> · {Math.round(somaDaProva(p))} questões
            </label>
            {previa.repetida && <p className="discreto">Já está neste plano ({previa.repetida.rotulo}): não entra de novo.</p>}
            {!previa.repetida && previa.sobrepostas.length > 0 && <p className="aviso">Parece outro caderno de “{previa.sobrepostas[0].rotulo}”, que já está aqui: entra desativada para não contar as mesmas questões duas vezes.</p>}
            {marcada && !previa.repetida && (
              <>
                <p className="discreto">
                  {previa.linhas.length - semLugar.length} de {previa.linhas.length} assuntos ligados{baixas ? `; ${baixas} com ligação fraca ou versão diferente, confira` : ''}
                  {semLugar.length ? `; ${semLugar.length} sem lugar (${semLugar.reduce((t, l) => t + l.questoes, 0)} questões)` : ''}.
                </p>
                <ul className="lista-ligacoes">
                  {previa.linhas
                    .filter((l) => l.n === null || l.nivel === 'baixa' || l.versaoDiferente || Object.prototype.hasOwnProperty.call(esc, l.id))
                    .map((l) => {
                      const atual = Object.prototype.hasOwnProperty.call(esc, l.id) ? esc[l.id] : l.n
                      return (
                        <li key={l.id}>
                          <span>
                            {l.materia ? `${l.materia}: ` : ''}
                            {l.texto} <b>({l.questoes})</b>{' '}
                            <small className="discreto">{l.versaoDiferente ? 'versão diferente' : `ligação ${NOME[l.nivel]}`}</small>
                          </span>
                          <select aria-label="Item do edital deste plano" value={atual === null ? '-' : atual === undefined ? '' : String(atual)} onChange={(e) => mudar(p.id, l.id, e.target.value)}>
                            {l.n === null && <option value="">Escolher…</option>}
                            <option value="-">Deixar de fora</option>
                            {itensDestino.map((x) => (
                              <option key={x.item.n} value={x.item.n}>
                                {x.materia}: {x.item.item.slice(0, 90)}
                              </option>
                            ))}
                          </select>
                        </li>
                      )
                    })}
                </ul>
              </>
            )}
          </div>
        )
      })}

      {pendentes.length > 0 && (
        <details>
          <summary>Ligar o que sobrou com uma IA (opcional)</summary>
          <p className="discreto">O app não chama IA. Copie o prompt, cole numa IA de sua preferência e cole a resposta aqui.</p>
          <button className="botao secundario pequeno" onClick={() => copiar(prompt)}>{copia === 'copiado' ? 'Copiado' : 'Copiar prompt'}</button>
          <textarea rows={4} value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder="L0: 1.3&#10;L1: -" aria-label="Resposta da IA" />
          <button className="botao pequeno" disabled={!resposta.trim()} onClick={aplicarResposta}>Aplicar resposta</button>
        </details>
      )}
      {pendentes.length > 0 && <p className="discreto">{pendentes.length} {pendentes.length === 1 ? 'assunto sem lugar' : 'assuntos sem lugar'}: se você não escolher, as questões entram como “sem classificação”.</p>}
      {aviso && <p role="status">{aviso}</p>}
      <button className="botao" disabled={!selecionadas.length || !itensDestino.length} onClick={trazer}>
        Trazer {selecionadas.filter(({ previa }) => !previa.repetida).length} {selecionadas.length === 1 ? 'prova' : 'provas'}
      </button>
    </section>
  )
}
