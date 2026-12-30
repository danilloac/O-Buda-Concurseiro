import { useMemo, useState } from 'react'
import { useEstado } from '../../dados/Estado'
import { hojeDoApp } from '../../dados/hoje'
import { provasDoEstado } from '../../dominio/importacao'
import { rotuloDaProva } from '../../dominio/provasAnteriores'
import { indiceDoEdital, promptDeReanalise } from '../../dominio/centralProvas'
import {
  aceitarSemNome, assuntosNaoMapeados, desfazerAssunto, desfazerIgnorar, ignorarRestantes, lerRespostaAssuntos, promptDeAssuntos,
  provasSemNome, resolverAssuntos, resumoNaoMapeadas, type DecisaoDeAssunto,
} from '../../dominio/naoMapeadas'
import { useCopiar } from './useCopiar'

const FORA = 'fora'
const q = (n: number) => `${n} ${n === 1 ? 'questão' : 'questões'}`

/**
 * Questões que a prova cobrou e que ficaram sem item do edital. Uma lista só por plano, sem repetição: cada assunto é
 * resolvido uma vez (ligar a um item ou “Não está no meu edital”) e a escolha vale para todas as provas, inclusive as próximas.
 */
export function QuestoesSemItem() {
  const { estado, lerEstado, atualizar } = useEstado()
  const grupos = useMemo(() => assuntosNaoMapeados(estado), [estado])
  const semNome = useMemo(() => provasSemNome(estado), [estado])
  const resumo = useMemo(() => resumoNaoMapeadas(estado), [estado])
  const indice = useMemo(() => indiceDoEdital(estado), [estado])
  const lembradas = Object.entries(estado.decisoesAssuntos ?? {})
  const aceitasSemNome = provasDoEstado(estado).filter((p) => p.semNomeAceito)
  const [escolhas, setEscolhas] = useState<Record<string, string>>({})
  const [resposta, setResposta] = useState('')
  const [lido, setLido] = useState<ReturnType<typeof lerRespostaAssuntos> | null>(null)
  const [aviso, setAviso] = useState('')
  const [ignorado, setIgnorado] = useState(0)
  const { copiar, estado: copia } = useCopiar()
  const [copiaReanalise, setCopiaReanalise] = useState('')

  if (!grupos.length && !semNome.length && !lembradas.length && !resumo.ignoradas && !aceitasSemNome.length) return null

  const materias = [...new Set(indice.itens.map((x) => x.materia))]
  const decisaoDe = (v: string): DecisaoDeAssunto | null => {
    if (v === FORA) return { tipo: 'fora', em: hojeDoApp() }
    const x = indice.itens.find((i) => String(i.item.n) === v)
    return x ? { tipo: 'ligar', n: x.item.n, textoItem: x.item.item, em: hojeDoApp() } : null
  }
  const aplicarEscolhas = (mapa: Record<string, DecisaoDeAssunto>) => {
    const r = resolverAssuntos(lerEstado(), mapa, hojeDoApp())
    if (!r.assuntos && !Object.keys(mapa).length) return
    atualizar((e) => resolverAssuntos(e, mapa, hojeDoApp()).estado)
    setAviso(r.assuntos ? `${r.assuntos} ${r.assuntos === 1 ? 'assunto resolvido' : 'assuntos resolvidos'} (${q(r.questoes)}). A escolha vale também para as próximas provas deste plano.` : 'Escolha guardada para as próximas provas deste plano.')
    setEscolhas({})
    setLido(null)
    setResposta('')
  }
  const aplicarSelecoes = () => {
    const mapa: Record<string, DecisaoDeAssunto> = {}
    for (const g of grupos) {
      const v = escolhas[g.chave]
      const d = v ? decisaoDe(v) : null
      if (d) mapa[g.chave] = d
    }
    aplicarEscolhas(mapa)
  }
  const conferir = () => setLido(lerRespostaAssuntos(lerEstado(), resposta, grupos, hojeDoApp()))
  const nomeItem = (d: DecisaoDeAssunto) => (d.tipo === 'fora' ? 'Não está no meu edital' : `${indice.itens.find((x) => x.item.n === d.n)?.codigo ?? '?'} ${d.textoItem.slice(0, 80)}`)
  const selecionadas = grupos.filter((g) => escolhas[g.chave]).length

  return (
    <section className="cartao formulario central-adicionar" aria-labelledby="sem-item-titulo">
      <h2 id="sem-item-titulo">Questões sem item do edital</h2>
      <p className="discreto">
        São assuntos que as provas cobraram e que o app não conseguiu ligar a um item do seu edital. Eles não viram zero em nenhum assunto: ficam “sem classificação” e o app usa menos dados até você resolver.
        Resolva cada assunto uma vez: <b>ligar a um item</b> soma as questões nesse item; <b>Não está no meu edital</b> tira o assunto da conta (não soma em item nenhum, mas conta como questão da prova, para os outros assuntos não parecerem mais raros do que são). O app lembra a escolha nas próximas provas.
      </p>

      {aviso && <p role="status" className="aviso-sucesso">{aviso}</p>}

      {grupos.length > 0 && (
        <>
          <p><b>{grupos.length} {grupos.length === 1 ? 'assunto' : 'assuntos'}</b> pendentes, {q(resumo.questoesPendentes)}. Os que têm mais questões vêm primeiro.</p>
          <ul className="lista-ligacoes">
            {grupos.map((g) => (
              <li key={g.chave}>
                <span>
                  <b>{g.assunto}</b> <small className="discreto">{q(g.questoes)} em {g.provas} {g.provas === 1 ? 'prova' : 'provas'}{g.materias[0] ? ` · ${g.materias[0]}` : ''}</small>
                  {g.motivos[0] && <small className="discreto"> Motivo: {g.motivos[0]}</small>}
                  {g.sugestao && <small className="ligacao-sugestao">Sugestão do app (não aplicada): {g.sugestao.codigo} {g.sugestao.texto.slice(0, 90)}{g.sugestao.versaoDiferente ? ' (versão diferente: confira)' : g.sugestao.outraMateria ? ' (outra matéria)' : ''}</small>}
                </span>
                <select
                  className="ligacao-select"
                  aria-label={`O que fazer com ${g.assunto}`}
                  value={escolhas[g.chave] ?? ''}
                  onChange={(e) => setEscolhas((x) => ({ ...x, [g.chave]: e.target.value }))}
                >
                  <option value="">Decidir depois</option>
                  <option value={FORA}>Não está no meu edital</option>
                  {g.sugestao && <option value={String(g.sugestao.n)}>Ligar à sugestão: {g.sugestao.codigo} {g.sugestao.texto.slice(0, 70)}</option>}
                  {materias.map((m) => (
                    <optgroup key={m} label={m}>
                      {indice.itens.filter((x) => x.materia === m).map((x) => (
                        <option key={x.item.n} value={String(x.item.n)}>{x.codigo} {x.item.item.slice(0, 80)}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </li>
            ))}
          </ul>
          <div className="acoes">
            <button className="botao" disabled={!selecionadas} onClick={aplicarSelecoes}>Aplicar {selecionadas ? `${selecionadas} ${selecionadas === 1 ? 'escolha' : 'escolhas'}` : 'escolhas'}</button>
            <button
              className="botao secundario"
              onClick={() => {
                const r = ignorarRestantes(lerEstado())
                atualizar((e) => ignorarRestantes(e).estado)
                setIgnorado(r.questoes)
                setAviso(`${r.assuntos} ${r.assuntos === 1 ? 'assunto ignorado' : 'assuntos ignorados'} (${q(r.questoes)}). Continuam “sem classificação”; dá para desfazer.`)
              }}
            >
              Ignorar todos os que restaram
            </button>
          </div>

          <details>
            <summary>Resolver a lista inteira com a sua IA</summary>
            <p className="discreto">O app não chama IA. Copie o prompt, cole numa IA (ChatGPT, Claude, Gemini), cole a resposta aqui e confira antes de aplicar.</p>
            <textarea className="ia-prompt" rows={6} readOnly value={promptDeAssuntos(estado, grupos)} aria-label="Prompt para resolver os assuntos" onFocus={(e) => e.target.select()} />
            <div className="acoes">
              <button className="botao secundario pequeno" onClick={() => copiar(promptDeAssuntos(lerEstado(), grupos))}>{copia === 'copiado' ? 'Copiado' : 'Copiar prompt'}</button>
              {copia === 'falhou' && <small className="discreto">Não consegui copiar: selecione o texto e copie à mão.</small>}
            </div>
            <textarea className="ia-prompt" rows={5} value={resposta} onChange={(e) => { setResposta(e.target.value); setLido(null) }} placeholder={'A1: 3.12\nA2: fora\nA3: -'} aria-label="Resposta da IA" />
            <div className="acoes">
              <button className="botao secundario pequeno" disabled={!resposta.trim()} onClick={conferir}>Conferir resposta</button>
            </div>
            {lido && (
              <div role="status">
                {Object.keys(lido.escolhas).length === 0 && <p>Não encontrei nenhuma linha “A1: código”. Peça para a IA responder só nesse formato.</p>}
                <ul className="lista-ligacoes">
                  {grupos.filter((g) => lido.escolhas[g.chave]).map((g) => (
                    <li key={g.chave}><span><b>{g.assunto}</b> → {nomeItem(lido.escolhas[g.chave])}</span></li>
                  ))}
                </ul>
                {lido.deixados.length > 0 && <p className="discreto">{lido.deixados.length} ficam pendentes (a IA respondeu “-”).</p>}
                {lido.semResposta.length > 0 && <p className="discreto">{lido.semResposta.length} não foram respondidos pela IA e continuam pendentes.</p>}
                {lido.invalidos.length > 0 && <p className="aviso-sobreposicao">Ficaram de fora: {lido.invalidos.slice(0, 5).join('; ')}.</p>}
                {Object.keys(lido.escolhas).length > 0 && <button className="botao" onClick={() => aplicarEscolhas(lido.escolhas)}>Aplicar {Object.keys(lido.escolhas).length} {Object.keys(lido.escolhas).length === 1 ? 'escolha' : 'escolhas'}</button>}
              </div>
            )}
          </details>
        </>
      )}

      {(resumo.ignoradas > 0 || ignorado > 0) && (
        <p className="discreto">
          {q(resumo.ignoradas)} ignoradas por você (seguem sem classificação).{' '}
          <button className="botao secundario pequeno" onClick={() => { atualizar((e) => desfazerIgnorar(e).estado); setIgnorado(0); setAviso('Voltaram para a lista.') }}>Desfazer</button>
        </p>
      )}

      {lembradas.length > 0 && (
        <details>
          <summary>{lembradas.length} {lembradas.length === 1 ? 'escolha lembrada' : 'escolhas lembradas'}</summary>
          <ul className="lista-ligacoes">
            {lembradas.map(([chave, d]) => (
              <li key={chave}>
                <span><b>{chave}</b> → {nomeItem(d)}</span>
                <button className="botao secundario pequeno" onClick={() => { atualizar((e) => desfazerAssunto(e, chave, hojeDoApp()).estado); setAviso('Escolha desfeita: o assunto voltou para a lista.') }}>Desfazer</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {aceitasSemNome.length > 0 && (
        <details>
          <summary>{aceitasSemNome.length} {aceitasSemNome.length === 1 ? 'prova aceita' : 'provas aceitas'} como não identificadas</summary>
          <ul className="lista-ligacoes">
            {aceitasSemNome.map((p) => (
              <li key={p.id}>
                <span>{rotuloDaProva(p)}</span>
                <button className="botao secundario pequeno" onClick={() => atualizar((e) => aceitarSemNome(e, p.id, false))}>Desfazer</button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {semNome.length > 0 && (
        <div>
          <h3>Provas sem o nome dos assuntos que ficaram de fora</h3>
          <p className="discreto">
            {q(resumo.semNome)} em {semNome.length} {semNome.length === 1 ? 'prova' : 'provas'} ficaram sem classificação sem que o app guardasse qual era o assunto (importação antiga, que só trazia “código: quantidade”). O app não inventa esse mapeamento. Você pode pedir a uma IA para reanalisar a prova (precisa do PDF ou do texto dela) ou aceitar como não identificadas.
          </p>
          <ul className="lista-ligacoes">
            {semNome.map((s) => (
              <li key={s.prova.id}>
                <span><b>{s.rotulo}</b> <small className="discreto">{q(s.questoes)}</small></span>
                <span className="acoes">
                  <button className="botao secundario pequeno" onClick={() => { void navigator.clipboard?.writeText(promptDeReanalise(lerEstado(), s.prova)).then(() => setCopiaReanalise(s.prova.id), () => setCopiaReanalise('')) }}>
                    {copiaReanalise === s.prova.id ? 'Prompt copiado' : 'Copiar prompt de reanálise'}
                  </button>
                  <button className="botao secundario pequeno" onClick={() => atualizar((e) => aceitarSemNome(e, s.prova.id))}>Aceitar como não identificadas</button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
