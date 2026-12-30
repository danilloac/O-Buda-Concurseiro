import { useMemo, useState } from 'react'
import { useEstado } from '../../dados/Estado'
import { lerArquivoComoAbas } from '../../dados/arquivoPlanilha'
import { comEvento, type ImpactoDaAtualizacao } from '../../dominio/central'
import {
  contagensDasLinhas,
  incorporarProva,
  marcarRepetidasNoLote,
  indiceDoEdital,
  nivelDaConfianca,
  previaDaProva,
  promptDeProvas,
  provaDaPrevia,
  provasDaPlanilha,
  provasDoTexto,
  assinaturaDeContagens,
  substituirProva,
  type PreviaDaProva,
} from '../../dominio/centralProvas'
import { hojeDoApp } from '../../dados/hoje'
import { impactoDaAtualizacao } from '../../dominio/central'
import { fichaVazia, normalizarData, type FichaProva } from '../../dominio/provasAnteriores'
import { provasDoEstado } from '../../dominio/importacao'
import type { EstadoApp } from '../../dominio/tipos'
import { promptsDeComplemento } from '../../dominio/promptComplemento'
import { useCopiar } from './useCopiar'
import { useLembrado } from '../lembrarDaTela'

type Entrada = 'colar' | 'planilha' | 'ia'
const NOME_CONFIANCA = { alta: 'alta', media: 'média', baixa: 'baixa', sem: 'sem assunto' } as const

/** Adiciona uma ou várias provas a qualquer momento: entrada, prévia para validar e só então grava. */
export function AdicionarProva({ aoTerminar, fichaInicial, rascunhoChave, compacto, aoComecar }: {
  aoTerminar: (resumo: string, impacto: ImpactoDaAtualizacao) => void
  /** Dados já conhecidos (de uma tarefa de coleta): concurso, órgão, banca, cargo e data. */
  fichaInicial?: Partial<FichaProva>
  /** Onde guardar o texto colado; a mesma chave em dois lugares mostra o mesmo rascunho nos dois. */
  rascunhoChave?: string
  compacto?: boolean
  aoComecar?: () => void
}) {
  const { estado, lerEstado, atualizar } = useEstado()
  const [entrada, setEntrada] = useState<Entrada>('colar')
  const [textoLocal, setTextoLocal] = useState('')
  const [textoGuardado, setTextoGuardado] = useLembrado<string>(rascunhoChave ?? 'fontes:adicionar-prova:sem-uso', '', undefined, true)
  const texto = rascunhoChave ? textoGuardado : textoLocal
  const setTexto = (t: string) => { (rascunhoChave ? setTextoGuardado : setTextoLocal)(t); if (t.trim()) aoComecar?.() }
  const [base, setBase] = useState<FichaProva>({ ...fichaVazia(), ...fichaInicial })
  const [fonte, setFonte] = useState('')
  const [escolhas, setEscolhas] = useState<Record<string, number | null>>({})
  const [avisoPlanilha, setAvisoPlanilha] = useState('')
  const [dataRuim, setDataRuim] = useState(false)
  const [somar, setSomar] = useState<Record<number, boolean>>({})
  const [substituir, setSubstituir] = useState<Record<number, boolean>>({})
  const { estado: copiado, copiar } = useCopiar()

  const indice = useMemo(() => indiceDoEdital(estado), [estado])
  const blocos = useMemo(() => (texto.trim() ? provasDoTexto(texto, base) : []), [texto, base])
  const [deFora, setDeFora] = useState<Record<number, boolean>>({})
  const previas = useMemo(
    () =>
      marcarRepetidasNoLote(
        blocos.map((b, k) => previaDaProva(estado, b.ficha, b.texto, fonte, escolhasDoBloco(escolhas, k), b.erros)),
        blocos.map((_, k) => escolhasDoBloco(escolhas, k)),
      ),
    [blocos, estado, fonte, escolhas],
  )

  const mudar = (m: Partial<FichaProva>) => setBase((b) => ({ ...b, ...m }))
  const lerPlanilha = async (f: File | undefined) => {
    if (!f) return
    setAvisoPlanilha('')
    try {
      const abas = await lerArquivoComoAbas(f)
      for (const aba of abas) {
        const r = provasDaPlanilha(aba.linhas)
        if (r) {
          setTexto(r.texto)
          setFonte((x) => x || f.name)
          setEscolhas({})
          setAvisoPlanilha(`Li ${r.linhasLidas} linhas e ${r.provas} ${r.provas === 1 ? 'prova' : 'provas'} na aba “${aba.nome}”${r.ignoradas ? ` (${r.ignoradas} sem quantidade, ignoradas)` : ''}. Colunas reconhecidas: ${r.colunas.join(', ')}.`)
          return
        }
      }
      setAvisoPlanilha('Não achei colunas de assunto e de quantidade de questões. A primeira linha precisa ter, por exemplo, “Assunto” e “Questões” (e, se quiser, Prova, Banca, Ano, Cargo).')
    } catch (e) {
      setAvisoPlanilha(e instanceof Error ? e.message : 'Não consegui abrir este arquivo.')
    }
  }

  const incorporar = () => {
    let atual: EstadoApp = lerEstado()
    const antes = atual
    const hoje = hojeDoApp()
    let n = 0
    let questoes = 0
    previas.forEach((p, k) => {
      if (deFora[k] || p.erros.length || (p.repetida?.motivo === 'lote')) return
      const prova = provaDaPrevia(atual, p, escolhasDoBloco(escolhas, k), hoje)
      if (!prova) return
      if (substituir[k] && p.repetida) {
        const r = substituirProva(atual, p.repetida.id, prova, hoje)
        if (r.erro || r.impacto.semMudanca) return
        atual = r.estado
        n++
        questoes += Math.round(Object.values(prova.contagens).reduce((s, v) => s + v, 0))
        return
      }
      const r = incorporarProva(atual, prova, { hoje, somarMesmoAssim: !!somar[k] })
      if (r.repetida || r.erro) return
      atual = r.estado
      n++
      questoes += Math.round(Object.values(prova.contagens).reduce((s, v) => s + v, 0))
    })
    if (!n) return
    const impacto = impactoDaAtualizacao(antes, atual, hoje)
    // o evento de cada prova já guarda o seu impacto; o resumo do conjunto vai no último
    atual = n > 1 ? comEvento(atual, { tipo: 'prova', titulo: `${n} provas adicionadas de uma vez`, detalhe: `${questoes} questões`, fonte, impacto: impacto.linhas }) : atual
    atualizar(() => atual)
    const resumo = `${n} ${n === 1 ? 'prova adicionada' : 'provas adicionadas'} (${questoes} questões). Prioridades recalculadas; seus registros ficaram como estavam.`
    setTexto('')
    setEscolhas({})
    setDeFora({})
    setSomar({})
    setSubstituir({})
    setBase({ ...fichaVazia(), ...fichaInicial })
    setFonte('')
    aoTerminar(resumo, impacto)
  }

  // Entra quem não está repetido (ou foi liberado à mão) e não foi deixado de fora; qualquer um deles com erro trava o botão até ser corrigido.
  const entram = previas.map((p, k) => !deFora[k] && p.repetida?.motivo !== 'lote' && (!p.repetida || (somar[k] && p.repetida.motivo === 'contagens') || (substituir[k] && (p.repetida.motivo === 'identificacao' || p.repetida.motivo === 'questoes'))))
  const comErro = previas.filter((p, k) => entram[k] && p.erros.length > 0).length
  const podeIncorporar = comErro === 0 && previas.some((p, k) => entram[k] && Object.keys(contagensDasLinhas(p.linhas, escolhasDoBloco(escolhas, k)).contagens).length > 0)

  return (
    <section className={compacto ? 'central-adicionar importar-tarefa' : 'cartao formulario central-adicionar'}>
      {compacto ? <h4>Adicionar esta prova</h4> : <h2>Adicionar prova</h2>}
      <p className="discreto">
        O app não lê PDF nem foto sozinho e não usa IA por conta própria: você leva o arquivo a uma IA (ChatGPT, Claude, Gemini) com o prompt abaixo e cola a
        resposta aqui. Texto colado e planilha .csv ou .xlsx eu leio direto. Vale uma prova ou várias de uma vez.
      </p>
      <div className="segmentado" role="tablist" aria-label="Como entregar a prova">
        {([['colar', 'Colar texto'], ['planilha', 'Planilha'], ['ia', 'PDF, foto ou link (pela IA)']] as const).map(([id, nome]) => (
          <button key={id} role="tab" aria-selected={entrada === id} onClick={() => setEntrada(id)}>
            {nome}
          </button>
        ))}
      </div>

      {entrada === 'ia' && (
        <div className="central-passo">
          <ol className="ia-passos">
            <li>
              <p>
                <b>Copie o prompt.</b> Ele já leva os itens do seu edital, com código, para a IA ligar cada questão a um item.
              </p>
              <button className="botao" onClick={() => copiar(promptDeProvas(estado))}>
                {copiado === 'copiado' ? 'Prompt copiado' : 'Copiar prompt'}
              </button>
              {copiado === 'falhou' && <p className="erro">Não consegui copiar sozinho: abra o prompt abaixo, selecione e copie.</p>}
              <details>
                <summary>Ver o prompt</summary>
                <textarea className="ia-prompt" rows={8} readOnly value={promptDeProvas(estado)} aria-label="Prompt para a IA" onFocus={(e) => e.target.select()} />
              </details>
            </li>
            <li>
              <p>
                <b>Na IA:</b> cole o prompt e anexe a prova (PDF, imagem ou texto). Para um link, abra-o no navegador e anexe o arquivo: o app não abre
                links de outros sites. A IA lê imagens escaneadas (OCR) e devolve linhas “PROVA: …” e “código: quantidade”.
              </p>
            </li>
            <li>
              <p>
                <b>Cole a resposta</b> na aba “Colar texto”.
              </p>
              <button className="botao secundario pequeno" onClick={() => setEntrada('colar')}>
                Ir para colar
              </button>
            </li>
          </ol>
        </div>
      )}

      {entrada === 'planilha' && (
        <div className="central-passo">
          <p className="discreto">
            Uma planilha com uma linha por assunto: colunas <b>Assunto</b> (ou código, como 1.3) e <b>Questões</b>. Se tiver Prova, Banca, Ano, Cargo,
            Órgão, Total da prova e Anuladas, cada prova diferente vira uma prova. A planilha exportada do Tec com o seu desempenho NÃO serve aqui:
            ela mede o que você resolveu, não o que a banca cobrou.
          </p>
          <label className="botao arquivo">
            Escolher .xlsx ou .csv
            <input type="file" accept=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => lerPlanilha(e.target.files?.[0])} />
          </label>
          {avisoPlanilha && <p className="discreto" aria-live="polite">{avisoPlanilha}</p>}
        </div>
      )}

      {entrada === 'colar' && (
        <label className="campo">
          <span>Resposta da IA ou contagens por assunto</span>
          <textarea
            rows={7}
            value={texto}
            onChange={(e) => {
              setTexto(e.target.value)
              setEscolhas({})
            }}
            spellCheck={false}
            placeholder={'PROVA: TRT 4 | TRT da 4ª Região | Analista TI | FCC | 2023-03-12 | 60 | 1\n1.3: 4\n2.10: 1\n\nou, por nome:  Crase (12)'}
            aria-label="Contagens por assunto"
          />
        </label>
      )}

      <h3>Dados da prova</h3>
      <p className="discreto">Valem para a prova colada que não trouxe a linha “PROVA: …”. O que a linha trouxe tem prioridade.</p>
      <div className="grade-campos">
        {([['Concurso', 'concurso', 'Ex.: TRT 4 2023'], ['Órgão', 'orgao', 'Ex.: TRT da 4ª Região'], ['Cargo', 'cargo', 'Ex.: Analista Judiciário – TI'], ['Banca', 'banca', 'Ex.: FCC'], ['Caderno', 'caderno', 'Ex.: A, B, branco…'], ['Especialidade ou área', 'especialidade', 'Ex.: Tecnologia da Informação']] as const).map(([rotulo, chave, ph]) => (
          <label className="campo" key={chave}>
            <span>{rotulo}</span>
            <input value={(base[chave] as string | undefined) ?? ''} onChange={(e) => mudar({ [chave]: e.target.value })} placeholder={ph} />
          </label>
        ))}
        <label className="campo">
          <span>Data da prova (AAAA-MM-DD ou só AAAA)</span>
          <input
            value={base.data}
            inputMode="numeric"
            placeholder="2023-03-12"
            onChange={(e) => (mudar({ data: e.target.value }), setDataRuim(false))}
            onBlur={() => {
              const n = base.data.trim() ? normalizarData(base.data) : ''
              if (base.data.trim() && !n) setDataRuim(true)
              else mudar({ data: n })
            }}
          />
          {dataRuim && <small className="erro">Não entendi a data. Use 2023-03-12, 12/03/2023 ou só 2023.</small>}
        </label>
        <label className="campo">
          <span>Questões da prova objetiva</span>
          <input type="number" min={0} value={base.total ?? ''} onChange={(e) => mudar({ total: e.target.value ? Math.max(0, Math.round(Number(e.target.value))) : null })} placeholder="60" />
        </label>
        <label className="campo">
          <span>Questões anuladas</span>
          <input type="number" min={0} value={base.anuladas || ''} onChange={(e) => mudar({ anuladas: e.target.value ? Math.max(0, Math.round(Number(e.target.value))) : 0 })} placeholder="0" />
        </label>
        <label className="campo">
          <span>As contagens incluem as anuladas?</span>
          <select value={base.anuladasNasContagens ?? 'nao-sei'} onChange={(e) => mudar({ anuladasNasContagens: e.target.value as 'sim' | 'nao' | 'nao-sei' })}>
            <option value="nao-sei">Não sei</option>
            <option value="sim">Sim, estão incluídas</option>
            <option value="nao">Não, ficaram de fora</option>
          </select>
        </label>
        <label className="campo">
          <span>Fonte (arquivo, link ou “IA”)</span>
          <input value={fonte} onChange={(e) => setFonte(e.target.value)} placeholder="Ex.: PDF do site da banca" />
        </label>
      </div>

      {previas.length > 0 && (
        <div className="central-previa">
          <h3>Prévia para validar</h3>
          {previas.map((p, k) => (
            <PreviaDeUma
              key={k}
              numero={k}
              previa={p}
              total={previas.length}
              indice={indice}
              escolhas={escolhasDoBloco(escolhas, k)}
              escolher={(linha, n) => setEscolhas((x) => ({ ...x, [`${k}:${linha}`]: n }))}
              somarMesmoAssim={!!somar[k]}
              setSomar={(v) => setSomar((x) => ({ ...x, [k]: v }))}
              substituir={!!substituir[k]}
              setSubstituir={(v) => setSubstituir((x) => ({ ...x, [k]: v }))}
              deFora={!!deFora[k]}
              setDeFora={(v) => setDeFora((x) => ({ ...x, [k]: v }))}
            />
          ))}
          <div className="acoes-form">
            <button className="botao" disabled={!podeIncorporar} onClick={incorporar}>
              Incorporar {previas.length > 1 ? 'as provas' : 'a prova'} e recalcular
            </button>
            <span className="discreto">
              {comErro > 0
                ? `${comErro} ${comErro === 1 ? 'prova tem erro' : 'provas têm erro'}: corrija ou deixe de fora para incorporar.`
                : 'Nada é gravado antes disto. Seus registros de estudo não mudam.'}
            </span>
          </div>
        </div>
      )}

    </section>
  )
}

function escolhasDoBloco(e: Record<string, number | null>, bloco: number): Record<number, number | null> {
  const out: Record<number, number | null> = {}
  for (const [chave, v] of Object.entries(e)) {
    const [bi, li] = chave.split(':').map(Number)
    if (bi === bloco) out[li] = v
  }
  return out
}

function PreviaDeUma(p: {
  numero: number
  total: number
  previa: PreviaDaProva
  indice: ReturnType<typeof indiceDoEdital>
  escolhas: Record<number, number | null>
  escolher: (linha: number, n: number | null) => void
  somarMesmoAssim: boolean
  setSomar: (v: boolean) => void
  substituir: boolean
  setSubstituir: (v: boolean) => void
  deFora: boolean
  setDeFora: (v: boolean) => void
}) {
  const { previa } = p
  const f = previa.ficha
  const titulo = [f.concurso, f.cargo, f.banca, f.data].filter(Boolean).join(' · ') || 'Prova sem identificação'
  const { contagens } = contagensDasLinhas(previa.linhas, p.escolhas)
  const soma = Math.round(Object.values(contagens).reduce((s, v) => s + v, 0))
  const { estado } = useEstado()
  const { estado: copiadoCompl, copiar: copiarCompl } = useCopiar()
  const existente = previa.repetida && previa.repetida.motivo !== 'lote' ? provasDoEstado(estado).find((x) => x.id === previa.repetida!.id) : undefined
  const diferente = !!existente && (previa.repetida!.motivo === 'identificacao' || previa.repetida!.motivo === 'questoes') && assinaturaDeContagens(existente.contagens) !== assinaturaDeContagens(contagens)
  return (
    <div className="previa-prova">
      <div className="previa-prova-cab">
        <b>{p.total > 1 ? `Prova ${p.numero + 1}: ` : ''}{titulo}</b>
        <span className="discreto">
          {soma} questões em {Object.keys(contagens).length} assuntos
          {f.total ? ` · prova de ${f.total}` : ''}
          {f.anuladas ? ` · ${f.anuladas} anulada(s)` : ''}
        </span>
        <label className="check-simples">
          <input type="checkbox" checked={p.deFora} onChange={(e) => p.setDeFora(e.target.checked)} /> Deixar esta prova de fora
        </label>
      </div>
      {previa.erros.length > 0 && !p.deFora && (
        <div className="aviso" role="alert">
          <b>Corrija antes de salvar:</b>
          <ul>
            {previa.erros.map((x, k) => (
              <li key={k}>{x}</li>
            ))}
          </ul>
          <button
            type="button"
            className="botao secundario pequeno"
            onClick={() => copiarCompl(promptsDeComplemento({ tipo: 'provas', escopo: titulo, contrato: 'prova-v1' }, previa.erros.map((x, k) => ({ ref: `problema ${k + 1}`, motivo: x }))).join('\n\n---\n\n'))}
          >
            {copiadoCompl === 'copiado' ? 'Prompt copiado' : 'Copiar prompt só destes pontos'}
          </button>
        </div>
      )}
      {previa.repetida && (
        <div className="aviso" role="alert">
          <span>
            {previa.repetida.motivo === 'documento' && 'Este mesmo documento já foi importado'}
            {previa.repetida.motivo === 'identificacao' && 'Esta prova já está cadastrada com a mesma identificação'}
            {previa.repetida.motivo === 'contagens' && 'As contagens são idênticas às de uma prova já cadastrada'}
            {previa.repetida.motivo === 'questoes' && 'As questões (número e item) são as mesmas de uma prova já cadastrada, talvez de outro caderno'}
            {previa.repetida.motivo === 'lote' && 'Esta prova repete outra do mesmo lote'}
            : <b>{previa.repetida.rotulo}</b>. {p.substituir ? 'Ao incorporar, as contagens dela serão trocadas pelas desta prévia (a versão anterior fica guardada).' : 'Nada será somado de novo.'}
          </span>
          {diferente && (
            <label className="check-simples">
              <input type="checkbox" checked={p.substituir} onChange={(e) => p.setSubstituir(e.target.checked)} /> É a versão corrigida desta prova: substituir as contagens (sem duplicar)
            </label>
          )}
          {previa.repetida.motivo === 'contagens' && (
            <label className="check-simples">
              <input type="checkbox" checked={p.somarMesmoAssim} onChange={(e) => p.setSomar(e.target.checked)} /> É outra prova, somar mesmo assim
            </label>
          )}
        </div>
      )}
      {previa.sobrepostas.length > 0 && !previa.repetida && (
        <label className="check-simples">
          <input type="checkbox" checked={p.somarMesmoAssim} onChange={(e) => p.setSomar(e.target.checked)} /> É outra prova (não outro caderno): contar mesmo assim
        </label>
      )}
      {previa.avisos.map((a, k) => (
        <p key={k} className="discreto previa-aviso">
          {a}
        </p>
      ))}
      <div className="tabela-rolagem longa">
        <table className="tabela previa-linhas">
          <thead>
            <tr>
              <th>Linha lida</th>
              <th>Questões</th>
              <th>Assunto do edital</th>
              <th>Confiança</th>
            </tr>
          </thead>
          <tbody>
            {previa.linhas.map((l) => {
              const manual = Object.prototype.hasOwnProperty.call(p.escolhas, l.id)
              const n = manual ? p.escolhas[l.id] : l.n
              const nivel = nivelDaConfianca(manual ? 1 : l.confianca, n !== null && n !== undefined)
              return (
                <tr key={l.id}>
                  <td className="previa-origem">{l.origem}</td>
                  <td>{l.questoes}</td>
                  <td>
                    <select
                      aria-label={`Assunto para ${l.origem}`}
                      value={n ?? ''}
                      onChange={(e) => p.escolher(l.id, e.target.value === '' ? null : Number(e.target.value))}
                    >
                      <option value="">Ignorar esta linha</option>
                      {p.indice.itens.map((x) => (
                        <option key={x.item.n} value={x.item.n}>
                          {x.materia} · {x.item.item.slice(0, 80)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <span className={`chip${nivel === 'alta' ? ' primaria' : nivel === 'sem' || nivel === 'baixa' ? ' acento' : ''}`}>{manual ? 'manual' : NOME_CONFIANCA[nivel]}</span>
                    {l.versaoDiferente && !manual && <span className="chip acento">versão diferente</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
