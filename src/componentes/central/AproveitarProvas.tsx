import { useMemo, useState } from 'react'
import { useEstado } from '../../dados/Estado'
import { impactoDaAtualizacao, type ImpactoDaAtualizacao } from '../../dominio/central'
import { indiceDoEdital } from '../../dominio/centralProvas'
import { hojeDoApp } from '../../dados/hoje'
import { rotuloDaProva, somaDaProva } from '../../dominio/provasAnteriores'
import { aplicarEmprestimos, aproveitarProvas, contagensReligadas, desfazerEmprestimo, fontesDeProvas, lerLigacoes, promptDeLigacao, religarProva, sugerirEmprestimos, type Escolhas } from '../../dominio/reaproveitarProvas'
import { useCopiar } from './useCopiar'

const NOME = { alta: 'alta', media: 'média', baixa: 'baixa', sem: 'sem assunto parecido' } as const

/** Traz as provas de outro plano (ex.: TRT 8 → TRT 23, mesma banca) religando os assuntos ao edital deste plano. A origem não muda. */
export function AproveitarProvas({ aoTerminar }: { aoTerminar: (resumo: string, impacto: ImpactoDaAtualizacao) => void }) {
  return (
    <>
      <NoMesmoPlano aoTerminar={aoTerminar} />
      <DeOutroPlano aoTerminar={aoTerminar} />
    </>
  )
}

/** Concursos do mesmo plano: o item que só cai no concurso novo usa a incidência do item parecido, sem contar prova nenhuma de novo. */
function NoMesmoPlano({ aoTerminar }: { aoTerminar: (resumo: string, impacto: ImpactoDaAtualizacao) => void }) {
  const { estado, lerEstado, atualizar } = useEstado()
  const linhas = useMemo(() => sugerirEmprestimos(estado), [estado])
  const [escolhas, setEscolhas] = useState<Escolhas>({})
  const emprestados = Object.entries(estado.incidenciaEmprestada ?? {})
  const itens = estado.editalItens
  if (!linhas.length && !emprestados.length) return null
  const nomeDe = (n: number) => itens.find((i) => i.n === n)?.item ?? ''
  const trazer = () => {
    const antes = lerEstado()
    const hoje = hojeDoApp()
    const r = aplicarEmprestimos(antes, linhas, escolhas, { hoje })
    if (!r.ligados) return
    atualizar(() => r.estado)
    setEscolhas({})
    aoTerminar(`${r.ligados} ${r.ligados === 1 ? 'assunto do concurso novo usa' : 'assuntos do concurso novo usam'} a incidência de assuntos parecidos${r.semLugar ? `; ${r.semLugar} ficaram sem incidência` : ''}. Nenhuma prova foi somada de novo.`, impactoDaAtualizacao(antes, r.estado, hoje))
  }
  return (
    <section className="cartao formulario central-adicionar">
      <h2>Aproveitar as provas já importadas neste plano</h2>
      <p className="discreto">
        As provas deste plano foram classificadas nos assuntos do primeiro edital. Os assuntos que só caem no concurso novo ficam sem incidência até serem ligados a um assunto parecido: eles passam a usar a incidência dele. Nenhuma prova é copiada nem contada duas vezes. Confira as ligações; o que ficar “sem lugar” continua sem incidência.
      </p>
      {linhas.length > 0 && (
        <ul className="lista-ligacoes">
          {linhas.map((l) => {
            const manual = Object.prototype.hasOwnProperty.call(escolhas, l.n)
            const atual = manual ? escolhas[l.n] : l.automatica ? l.de : null
            const sugestao = !manual && !l.automatica && l.de !== null
            return (
              <li key={l.n}>
                <span>
                  <b>{l.concurso}</b> · {l.materia ? `${l.materia}: ` : ''}
                  {l.texto}{' '}
                  <small className="discreto">{l.de === null ? 'sem assunto parecido' : l.versaoDiferente ? 'versão diferente: confira' : `ligação ${NOME[l.nivel]}${l.de !== null ? ` (${l.questoes} questões em “${l.deConcurso}”)` : ''}`}</small>
                  {sugestao && <small className="ligacao-sugestao">Sugestão do app, não aplicada: {l.deTexto}</small>}
                </span>
                <select
                  className="ligacao-select"
                  aria-label="Assunto de onde usar a incidência"
                  value={atual === null || atual === undefined ? '-' : String(atual)}
                  onChange={(e) => setEscolhas((x) => ({ ...x, [l.n]: e.target.value === '-' ? null : Number(e.target.value) }))}
                >
                  <option value="-">Sem incidência (deixar de fora)</option>
                  {itens.filter((i) => i.n !== l.n && (i.edital || '').toLowerCase().indexOf(l.concurso.toLowerCase()) < 0).map((i) => (
                    <option key={i.n} value={i.n}>{i.item.slice(0, 90)}</option>
                  ))}
                </select>
              </li>
            )
          })}
        </ul>
      )}
      {linhas.length > 0 && <button className="botao" onClick={trazer}>Usar estas ligações</button>}
      {emprestados.length > 0 && (
        <details>
          <summary>{emprestados.length} {emprestados.length === 1 ? 'ligação feita' : 'ligações feitas'}</summary>
          <ul className="lista-ligacoes">
            {emprestados.map(([n, x]) => (
              <li key={n}>
                <span>{nomeDe(Number(n))} ← {nomeDe(x.de)}</span>
                <button className="botao secundario pequeno" onClick={() => atualizar((e) => desfazerEmprestimo(e, Number(n), hojeDoApp()))}>Desfazer</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function DeOutroPlano({ aoTerminar }: { aoTerminar: (resumo: string, impacto: ImpactoDaAtualizacao) => void }) {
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

  const previas = useMemo(() => (fonte ? fonte.provas.map((p) => ({ p, previa: religarProva(destino, fonte.plano, p, hojeDoApp(), indice) })) : []), [fonte, destino, indice])
  const selecionadas = previas.filter(({ p, previa }) => marcadas[p.id] ?? !previa.repetida)
  const pendentes = selecionadas.flatMap(({ p, previa }) =>
    contagensReligadas(previa.linhas, escolhas[p.id] ?? {}).semLugar.map((l) => ({ ...l, prova: p.id })),
  )

  if (!fontes.length)
    return (
      <section className="cartao formulario central-adicionar">
        <h2>Aproveitar provas de outro plano</h2>
        <p className="discreto">
          Não há outro plano com provas guardadas. Se o concurso novo for um plano separado (por exemplo o TRT 23 depois do TRT 8), volte aqui depois de criá-lo para trazer as provas da mesma banca sem importar tudo de novo.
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
    const hoje = hojeDoApp()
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
      <label className="campo">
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
        const baixas = previa.linhas.filter((l) => l.automatica && (l.nivel === 'baixa' || l.versaoDiferente) && !Object.prototype.hasOwnProperty.call(esc, l.id)).length
        return (
          <div key={p.id} className="central-passo">
            <label className="check-simples">
              <input type="checkbox" checked={marcada} disabled={!!previa.repetida} onChange={(e) => setMarcadas((m) => ({ ...m, [p.id]: e.target.checked }))} />{' '}
              <b>{rotuloDaProva(p)}</b> · {Math.round(somaDaProva(p))} questões
            </label>
            {previa.repetida && <p className="discreto">Já está neste plano ({previa.repetida.rotulo}): não entra de novo.</p>}
            {!previa.repetida && previa.sobrepostas.length > 0 && <p className="aviso">Parece outro caderno de “{previa.sobrepostas[0].rotulo}”, que já está aqui: entra desativada para não contar as mesmas questões duas vezes.</p>}
            {marcada && !previa.repetida && (
              <>
                <p className="discreto">
                  {previa.linhas.length - semLugar.length} de {previa.linhas.length} assuntos ligados{baixas ? `; ${baixas} com ligação fraca, confira` : ''}
                  {semLugar.length ? `; ${semLugar.length} sem assunto (${semLugar.reduce((t, l) => t + l.questoes, 0)} questões, entram como “sem classificação”)` : ''}.
                </p>
                <ul className="lista-ligacoes">
                  {previa.linhas
                    .filter((l) => !l.automatica || l.nivel === 'baixa' || l.versaoDiferente || Object.prototype.hasOwnProperty.call(esc, l.id))
                    .map((l) => {
                      const manual = Object.prototype.hasOwnProperty.call(esc, l.id)
                      const atual = manual ? esc[l.id] : l.automatica ? l.n : null
                      const sugerido = !manual && !l.automatica && l.n !== null ? itensDestino.find((x) => x.item.n === l.n) : undefined
                      return (
                        <li key={l.id}>
                          <span>
                            {l.materia ? `${l.materia}: ` : ''}
                            {l.texto} <b>({l.questoes})</b>{' '}
                            <small className="discreto">{l.n === null ? 'sem assunto parecido' : l.versaoDiferente ? 'versão diferente' : `ligação ${NOME[l.nivel]}`}</small>
                            {sugerido && <small className="ligacao-sugestao">Sugestão do app, não aplicada: {sugerido.materia}: {sugerido.item.item}</small>}
                          </span>
                          <select className="ligacao-select" aria-label="Item do edital deste plano" value={atual === null || atual === undefined ? '-' : String(atual)} onChange={(e) => mudar(p.id, l.id, e.target.value)}>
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
