import { preencherAlvoSeVazio } from '../dominio/fontes/alvoDaColeta'
import { useEffect, useMemo, useState } from 'react'
import { hojeDoApp } from '../dados/hoje'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { linhasDoPdf } from '../dados/pdf'
import { metasDoGiro } from '../dominio/giro'
import { TresTempos } from '../componentes/TresTempos'
import {
  aplicarRascunho,
  arvoreParaTexto,
  faixas,
  forcaDaMateria,
  inicioProvavel,
  lerConteudo,
  secoesDoCargo,
  secoesDoEdital,
  soDasSecoes,
  limparPaginas,
  ocorrencias,
  pctDosItens,
  promptParaIA,
  provasBancaDe,
  provasDoEstado,
  rascunhoDoEstado,
  regrasEntram,
  repartir,
  somarProvaNoRascunho,
  editarProvaDoRascunho,
  textoParaArvore,
  tirarProvaDoRascunho,
  tirarTodasAsProvasDoRascunho,
  devolverProvasAoRascunho,
  trechoAPartirDe,
  zerarContagensDoRascunho,
  type Contagem,
  type EscopoRetificacao,
  type MateriaRascunho,
  type OpcoesAplicar,
  type Rascunho,
  type TipoPrompt,
  vinculos,
} from '../dominio/importacao'
import { fmtPct } from '../dominio/log'
import { AjudaProvas } from '../componentes/AjudaProvas'
import { PlanejarFontes } from '../componentes/PlanejarFontes'
import { fontesDeProvas } from '../dominio/reaproveitarProvas'
import { FichaDaProva } from '../componentes/FichaDaProva'
import { dividirProvas, fichaVazia, type FichaProva, type ProvaAnterior } from '../dominio/provasAnteriores'
import { conferirContagens, lerRespostaEdital, promptEditalExterno, resumoDaResposta, type RespostaEdital } from '../dominio/iaExterna'
import { fmtNota } from '../dominio/notaSimulada'
import { centralDe, impactoDaAtualizacao } from '../dominio/central'
import { aplicarRetificacao, compararEditais, promptDeRetificacao } from '../dominio/centralEdital'
import { concursosDoPlano } from '../dominio/quadroConcurso'
import { evidenciaDasProvas, EXPLICA_ORIGEM_QUESTOES, preencherQuadro, resolverQuadro, ROTULO_ORIGEM_QUESTOES } from '../dominio/sugestaoQuadro'
import { ComoFoiCalculado } from '../componentes/ComoFoiCalculado'
import type { Cofre } from '../dominio/planos'
import type { EstadoApp } from '../dominio/tipos'
import { ImpactoLista } from '../componentes/central/ImpactoLista'
import { useCopiar } from '../componentes/central/useCopiar'
import { mapaDePontos } from '../dominio/mapaPontos'
import { JanelaPontos } from '../componentes/MapaDePontos'

/** 95 → "1h35"; 40 → "40 min". */
const horas = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}` : `${min} min`)

const PASSOS = ['Concurso', 'Edital', 'Incidência', 'Quadro de provas', 'Prévia'] as const
const PASSOS_RETIF = ['Retificação', 'Edital', 'Diferenças'] as const
const CHAVE = 'buda:importar:v1'

interface Salvo {
  passo: number
  r: Rascunho
  modo: OpcoesAplicar['modo']
  fonte: string
  arvore: string
  origemIA?: boolean
}

function lerSalvo(): Salvo | null {
  try {
    const t = localStorage.getItem(CHAVE)
    return t ? (JSON.parse(t) as Salvo) : null
  } catch {
    return null
  }
}
function gravarSalvo(s: Salvo | null) {
  try {
    if (s) localStorage.setItem(CHAVE, JSON.stringify(s))
    else localStorage.removeItem(CHAVE)
  } catch {
    /* sem armazenamento: o rascunho só vive nesta aba */
  }
}

const VAZIO: Rascunho = { concurso: '', banca: '', data: '', materias: [] }

/** Leitura de PDF/texto direto no app: desligada (o edital vem só da IA externa). O código fica para o caso de voltar. */
const LER_PDF_NO_APP = false as boolean

/** Assistente de 5 passos: concurso, edital (PDF ou texto), quadro de provas, incidência e prévia do balanceamento. */
export function ImportarAssistente() {
  const { estado, atualizar, cofre } = useEstado()
  const navegar = useNavigate()
  const [params] = useSearchParams()
  // Plano recém-criado sem dados: ignora rascunho antigo e já traz o nome do plano no concurso.
  const planoNovo = params.get('novo') === '1'
  const salvo = useMemo(() => (planoNovo ? null : lerSalvo()), [planoNovo])
  const pedirIA = params.get('ia') === '1'
  // Retificação ou nova versão do MESMO edital (vem da Central): 3 passos, diferenças antes de aplicar, nada guardado no meio.
  const retif = params.get('retificacao') === '1' && estado.editalItens.length > 0
  const temEdital = estado.editalItens.length > 0
  const [passo, setPasso] = useState(retif || pedirIA ? 0 : (salvo?.passo ?? 0))
  const [dadosRetif, setDadosRetif] = useState<DadosRetif>({ rotulo: `Retificação ${centralDe(estado).versoes.length || 1}`, publicadoEm: '', fonte: '', escopo: 'pontual', concursoAlvo: undefined, remover: [] })
  const passos: readonly string[] = retif ? PASSOS_RETIF : PASSOS
  const nomePasso = passos[passo]
  const [daIA, setDaIA] = useState<{ resumo: string; avisos: string[] } | null>(null)
  const [r, setR] = useState<Rascunho>(retif ? { ...VAZIO, concurso: estado.parametros.concurso, banca: provasBancaDe(estado) } : (salvo?.r ?? { ...VAZIO, concurso: planoNovo ? estado.parametros.concurso : '', banca: estado.provas[0]?.banca ?? '' }))
  const [modo, setModo] = useState<OpcoesAplicar['modo']>(retif ? 'atualizar' : (salvo?.modo ?? (temEdital ? 'acrescentar' : 'substituir')))
  const [fonte, setFonte] = useState((!retif && salvo?.fonte) || '') // texto inteiro do edital (para o quadro)
  const [arvore, setArvore] = useState((!retif && salvo?.arvore) || '')
  // A árvore veio da resposta da IA (etapa Concurso): a etapa Edital vira conferência, sem pedir o PDF de novo.
  const [origemIA, setOrigemIA] = useState(!retif && !!salvo?.origemIA && !!salvo?.arvore)
  const [novasNoGiro, setNovasNoGiro] = useState(true)
  const [tirar, setTirar] = useState(true)
  // Já há provas guardadas (neste plano ou em outro): oferece aproveitá-las no concurso novo, com conferência, logo depois de salvar.
  const temProvasParaAproveitar = !retif && (provasDoEstado(estado).some((p) => !p.semDados) || fontesDeProvas(cofre).length > 0)
  const [aproveitar, setAproveitar] = useState(true)
  const [janela, setJanela] = useState('') // origem da janela "Onde estão os pontos" ('' = fechada)
  const mapa = useMemo(() => (janela ? mapaDePontos(r.materias) : null), [janela, r.materias])

  useEffect(() => {
    if (!retif) gravarSalvo({ passo, r, modo, fonte: fonte.length < 1_500_000 ? fonte : '', arvore, origemIA })
  }, [retif, passo, r, modo, fonte, arvore, origemIA])

  const mudarArvore = (texto: string) => {
    setArvore(texto)
    setR((x) => ({ ...x, materias: textoParaArvore(texto, x.materias).materias }))
  }
  const mudarMaterias = (materias: MateriaRascunho[]) => {
    setR((x) => ({ ...x, materias }))
    setArvore(arvoreParaTexto(materias))
  }
  /** Muda o rascunho inteiro (itens e provas juntos), como ao somar ou tirar uma prova. */
  const mudarRascunho = (novo: Rascunho) => {
    setR(novo)
    setArvore(arvoreParaTexto(novo.materias))
  }

  const podeAvancar =
    nomePasso === 'Concurso'
      ? true // concurso, banca e data são opcionais: a resposta da IA pode trazê-los
      : nomePasso === 'Retificação'
        ? dadosRetif.rotulo.trim().length > 0
        : nomePasso === 'Edital'
          ? r.materias.some((m) => m.itens.length)
          : true

  // Órgão, cargo e área que a IA trouxe: vão para o quadro do alvo ao salvar, só onde estiver vazio.
  const [alvoIA, setAlvoIA] = useState({ orgao: '', cargo: '', area: '' })
  const usarRespostaIA = (res: RespostaEdital) => {
    const novo: Rascunho = {
      ...res.rascunho,
      concurso: r.concurso.trim() || res.rascunho.concurso, // o nome que você deu ao plano não é trocado pela resposta da IA
      banca: res.rascunho.banca || r.banca,
      data: res.rascunho.data || r.data,
      regras: res.regras,
    }
    setR(novo)
    setArvore(arvoreParaTexto(novo.materias))
    setFonte('')
    setOrigemIA(novo.materias.some((m) => m.itens.length))
    setDaIA({ resumo: resumoDaResposta(res), avisos: res.avisos })
    setAlvoIA({ orgao: res.orgao ?? '', cargo: res.cargo ?? '', area: res.area ?? '' })
    setPasso(1)
    if (novo.materias.some((m) => m.itens.length)) setJanela('Edital e provas lidos pela IA')
    window.scrollTo({ top: 0 })
  }

  const recomecar = () => {
    gravarSalvo(null)
    setDaIA(null)
    setAlvoIA({ orgao: '', cargo: '', area: '' })
    setOrigemIA(false)
    setPasso(0)
    setR({ ...VAZIO })
    setFonte('')
    setArvore('')
    setModo(temEdital ? 'acrescentar' : 'substituir')
  }

  const revisarAtual = () => {
    const atual = rascunhoDoEstado(estado, { bruta: true })
    setR(atual)
    setArvore(arvoreParaTexto(atual.materias))
    setFonte('')
    setOrigemIA(false)
    setModo('atualizar')
    setPasso(2)
  }

  const semDiferenca = useMemo(() => retif && nomePasso === 'Diferenças' && compararEditais(estado, r, { escopo: dadosRetif.escopo, concursoAlvo: dadosRetif.concursoAlvo, remover: dadosRetif.remover }).semMudanca, [retif, nomePasso, estado, r, dadosRetif])

  const salvar = () => {
    if (retif) {
      atualizar((e) => aplicarRetificacao(e, r, { rotulo: dadosRetif.rotulo.trim(), fonte: dadosRetif.fonte.trim(), publicadoEm: dadosRetif.publicadoEm, escopo: dadosRetif.escopo, hoje: hojeDoApp(), concursoAlvo: dadosRetif.concursoAlvo, remover: dadosRetif.remover }).estado)
      navegar('/central?aba=editais')
      return
    }
    atualizar((e) => preencherAlvoSeVazio(aplicarRascunho(e, r, { hoje: hojeDoApp(), modo, novasNoGiro, tirarForaDoEdital: tirar }), alvoIA, hojeDoApp()))
    gravarSalvo(null)
    navegar(temProvasParaAproveitar && aproveitar ? '/central?aba=provas&aproveitar=1' : '/giro')
  }

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{retif ? estado.parametros.concurso : 'Edital'}</div>
          <h1>{retif ? 'Importar retificação' : 'Edital por IA externa'}</h1>
        </div>
        <div className="acoes-form">
          {!retif && (r.materias.length > 0 || r.concurso) && (
            <button className="botao secundario pequeno" onClick={recomecar}>
              Recomeçar
            </button>
          )}
          <button className="botao secundario pequeno" onClick={() => navegar('/edital')}>
            Fechar
          </button>
        </div>
      </header>

      <ol className="passos" aria-label="Passos">
        {passos.map((p, k) => (
          <li key={p} className={k === passo ? 'atual' : k < passo ? 'feito' : ''}>
            <button type="button" disabled={k > passo && !podeAvancar} onClick={() => setPasso(k)} aria-current={k === passo ? 'step' : undefined}>
              <span className="passo-n">{k < passo ? '✓' : k + 1}</span>
              <span className="passo-nome">{p}</span>
            </button>
          </li>
        ))}
      </ol>

      {daIA && (
        <section className="cartao ia-preencheu" aria-live="polite">
          <div className="secao-titulo">
            <h2>A IA preencheu o assistente</h2>
            <button className="botao secundario pequeno" onClick={() => setDaIA(null)}>
              Entendi
            </button>
          </div>
          <p>
            Veio {daIA.resumo}. Confira cada passo (árvore, incidência, quadro de provas) e salve na prévia.
          </p>
          {daIA.avisos.length > 0 && (
            <>
              <p className="discreto">Ajustei ou deixei de fora:</p>
              <ul className="ia-avisos">
                {daIA.avisos.map((a, k) => (
                  <li key={k}>{a}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {nomePasso === 'Retificação' && <PassoRetificacao dados={dadosRetif} mudar={setDadosRetif} />}
      {nomePasso === 'Diferenças' && <PassoDiferencas r={r} dados={dadosRetif} mudar={setDadosRetif} />}
      {nomePasso === 'Concurso' && (
        <>
          <PassoConcurso r={r} setR={setR} modo={modo} setModo={setModo} temEdital={temEdital} revisarAtual={revisarAtual} />
          <CartaoIAExterna r={r} aberto={pedirIA} usar={usarRespostaIA} />
        </>
      )}
      {nomePasso === 'Edital' && <PassoEdital r={r} arvore={arvore} mudarArvore={mudarArvore} fonte={fonte} setFonte={(t) => { setFonte(t); setOrigemIA(false) }} daIA={origemIA} trocarPeloPdf={() => setOrigemIA(false)} conhecidas={estado.materias.map((m) => m.nome)} />}
      {nomePasso === 'Quadro de provas' && <PassoQuadro r={r} mudar={mudarMaterias} fonte={fonte} daIA={origemIA} doApp={estado.materias} estado={estado} cofre={cofre} />}
      {nomePasso === 'Incidência' && temProvasParaAproveitar && (
        <section className="cartao formulario">
          <h3>Provas que você já importou</h3>
          <p className="discreto">
            Se este concurso é da mesma banca de outro que você já estuda, não precisa importar as provas de novo. Depois de salvar, o app abre a Central de provas já na tela de aproveitar: liga os assuntos das provas já importadas (deste plano e de outros) aos itens deste edital e mostra o que não casou para você conferir. Nada é contado duas vezes e o edital de origem não muda.
          </p>
          <label className="linha">
            <input type="checkbox" checked={aproveitar} onChange={(e) => setAproveitar(e.target.checked)} /> Aproveitar as provas já importadas depois de salvar
          </label>
        </section>
      )}
      {nomePasso === 'Incidência' && <PassoIncidencia daIA={origemIA} r={r} mudarR={mudarRascunho} noPlano={provasDoEstado(estado)} verPontos={setJanela} />}
      {nomePasso === 'Prévia' && <PassoPrevia r={r} mudar={mudarMaterias} modo={modo} novasNoGiro={novasNoGiro} setNovasNoGiro={setNovasNoGiro} tirar={tirar} setTirar={setTirar} />}

      {!retif && passo >= 2 && r.materias.length > 0 && (
        <button type="button" className="botao secundario ver-pontos" onClick={() => setJanela('Edital e incidência até aqui')}>
          Onde estão os pontos e previsão por tópico
        </button>
      )}
      {mapa && <JanelaPontos mapa={mapa} origem={janela} fechar={() => setJanela('')} />}

      <div className="assistente-rodape">
        <button className="botao secundario" disabled={passo === 0} onClick={() => setPasso(passo - 1)}>
          Voltar
        </button>
        <span className="discreto">
          {r.materias.length} matérias · {r.materias.reduce((s, m) => s + m.itens.length, 0)} itens
        </span>
        {passo < passos.length - 1 ? (
          <button className="botao" disabled={!podeAvancar} onClick={() => setPasso(passo + 1)}>
            Continuar
          </button>
        ) : (
          <button className="botao" disabled={!r.materias.length || semDiferenca} onClick={salvar}>
            {retif ? 'Aplicar retificação' : temProvasParaAproveitar && aproveitar ? 'Salvar e aproveitar provas' : 'Salvar e ir para o ciclo'}
          </button>
        )}
      </div>
    </>
  )
}

// ---------------------------------------------------------------- Retificação (vem da Central)

interface DadosRetif {
  rotulo: string
  publicadoEm: string
  fonte: string
  /** Até onde o texto vale: só os itens citados, as matérias citadas por inteiro ou o edital inteiro. */
  escopo: EscopoRetificacao
  /** Concurso do plano a que a retificação se aplica (plano com vários concursos). Ausente = o plano inteiro. */
  concursoAlvo?: string
  /** Só no escopo pontual: itens que o texto não cita e a pessoa marcou para sair. */
  remover: number[]
}

function PassoRetificacao({ dados, mudar }: { dados: DadosRetif; mudar: (d: DadosRetif) => void }) {
  const { estado } = useEstado()
  const concursos = useMemo(() => concursosDoPlano(estado), [estado])
  const { estado: copiado, copiar } = useCopiar()
  return (
    <section className="cartao formulario">
      <h2>Retificação ou nova versão de {estado.parametros.concurso}</h2>
      <p className="discreto">
        Nada muda até você ver as diferenças e confirmar. Seus registros de estudo, o status dos itens e as provas anteriores ficam; assunto que sai do edital
        deixa as prioridades deste concurso, e o histórico dele continua guardado.
      </p>
      <div className="grade-campos">
        <label className="campo">
          <span>Nome desta versão</span>
          <input value={dados.rotulo} onChange={(e) => mudar({ ...dados, rotulo: e.target.value })} placeholder="Ex.: Retificação 1" />
        </label>
        <label className="campo">
          <span>Data de publicação (opcional)</span>
          <input type="date" value={dados.publicadoEm} onChange={(e) => mudar({ ...dados, publicadoEm: e.target.value })} />
        </label>
        <label className="campo">
          <span>Fonte (arquivo, link ou “IA”)</span>
          <input value={dados.fonte} onChange={(e) => mudar({ ...dados, fonte: e.target.value })} placeholder="Ex.: PDF da retificação nº 2" />
        </label>
      </div>
      {concursos.length > 0 && (
        <label className="campo">
          <span>Esta retificação é de qual concurso?</span>
          <select value={dados.concursoAlvo ?? ''} onChange={(ev) => mudar({ ...dados, concursoAlvo: ev.target.value || undefined, remover: [] })}>
            <option value="">O plano inteiro ({estado.parametros.concurso})</option>
            {concursos.map((c) => (
              <option key={c} value={c}>
                Só o {c}
              </option>
            ))}
          </select>
          <small className="discreto">
            Escolhendo um concurso, só os itens dele mudam: o que é comum aos dois continua valendo no outro, os itens novos ficam só dele, e o quadro e a data que o texto trouxer vão para ele.
          </small>
        </label>
      )}
      <h3>O texto da retificação traz…</h3>
      <div className="segmentado" role="radiogroup" aria-label="O que o texto traz">
        {(
          [
            ['pontual', 'Só alguns itens'],
            ['materia', 'Matérias inteiras'],
            ['completo', 'O edital inteiro'],
          ] as const
        ).map(([v, t]) => (
          <button key={v} role="radio" aria-checked={dados.escopo === v} onClick={() => mudar({ ...dados, escopo: v, remover: [] })}>
            {t}
          </button>
        ))}
      </div>
      <p className="discreto">
        {dados.escopo === 'completo' && 'Matéria que o texto não citar sai do edital e do ciclo (o histórico fica).'}
        {dados.escopo === 'materia' && 'Matérias que o texto não citar ficam como estão. Nas que ele citar, a lista dele vale como a lista completa da matéria: o que faltar nela sai (você vê isso antes de aplicar).'}
        {dados.escopo === 'pontual' && 'Nada sai por falta no texto. Os itens que o texto trouxer são adicionados ou atualizados; os que ele não citar ficam, e você marca no próximo passo só os que quer mesmo retirar.'}
      </p>
      <h3>Prefere deixar uma IA ler o PDF?</h3>
      <p className="discreto">
        O app não chama IA. Copie o prompt, cole numa IA (ChatGPT, Claude, Gemini) com o PDF da retificação e traga a resposta para o próximo passo, na caixa de
        texto.
      </p>
      <button className="botao secundario pequeno" onClick={() => copiar(promptDeRetificacao(estado, dados.concursoAlvo))}>
        {copiado === 'copiado' ? 'Prompt copiado' : 'Copiar prompt para a IA'}
      </button>
      {copiado === 'falhou' && <p className="erro">Não consegui copiar sozinho. Tente de novo ou use o texto do edital direto.</p>}
    </section>
  )
}

function PassoDiferencas({ r, dados, mudar }: { r: Rascunho; dados: DadosRetif; mudar: (d: DadosRetif) => void }) {
  const { estado } = useEstado()
  const dif = useMemo(() => compararEditais(estado, r, { escopo: dados.escopo, concursoAlvo: dados.concursoAlvo, remover: dados.remover }), [estado, r, dados.escopo, dados.concursoAlvo, dados.remover])
  const impacto = useMemo(() => {
    const depois = aplicarRetificacao(estado, r, { hoje: hojeDoApp(), rotulo: dados.rotulo || 'Retificação', fonte: dados.fonte, escopo: dados.escopo, concursoAlvo: dados.concursoAlvo, remover: dados.remover }).estado
    return impactoDaAtualizacao(estado, depois, hojeDoApp(), dados.concursoAlvo)
  }, [estado, r, dados])
  const lista = (titulo: string, itens: string[], max = 12) =>
    itens.length > 0 && (
      <details open={itens.length <= 6}>
        <summary>
          <b>{titulo}</b> ({itens.length})
        </summary>
        <ul className="diferencas">
          {itens.slice(0, max).map((x, k) => (
            <li key={k}>{x}</li>
          ))}
          {itens.length > max && <li className="discreto">… e mais {itens.length - max}</li>}
        </ul>
      </details>
    )
  return (
    <section className="cartao formulario">
      <h2>O que muda</h2>
      <p className="discreto">
        Escopo: <b>{dados.escopo === 'pontual' ? 'só os itens citados' : dados.escopo === 'materia' ? 'matérias citadas por inteiro' : 'edital inteiro'}</b>
        {dados.concursoAlvo ? <> · concurso: <b>{dados.concursoAlvo}</b></> : null}. Para mudar, volte ao passo anterior.
      </p>
      {dif.semMudanca ? (
        <p className="aviso-ok">O texto é igual ao edital que você já tem: nada para aplicar.</p>
      ) : (
        <>
          {lista('Matérias novas', dif.materiasNovas)}
          {lista('Matérias retiradas (saem do edital e do ciclo)', dif.materiasRetiradas)}
          {lista('Assuntos adicionados', dif.adicionados.map((x) => `${x.materia}: ${x.texto}`))}
          {lista('Assuntos removidos (saem das prioridades; o histórico fica)', dif.removidos.map((x) => `${x.materia}: ${x.texto}`))}
          {dif.naoCitados.length > 0 && (
            <details open>
              <summary>
                <b>Assuntos que o texto não cita</b> ({dif.naoCitados.length}): ficam como estão
              </summary>
              <p className="discreto">Um fragmento não é a lista completa da matéria. Marque só os que a retificação realmente retirou.</p>
              <ul className="diferencas">
                {dif.naoCitados.map((x) => (
                  <li key={x.n}>
                    <label className="check-simples">
                      <input
                        type="checkbox"
                        checked={dados.remover.includes(x.n)}
                        onChange={(ev) => mudar({ ...dados, remover: ev.target.checked ? [...dados.remover, x.n] : dados.remover.filter((n) => n !== x.n) })}
                      />{' '}
                      Retirar: {x.materia}: {x.texto}
                    </label>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {lista(`Continuam valendo para ${dif.ficam[0]?.para ?? 'o outro concurso'} (saem só deste)`, dif.ficam.map((x) => `${x.materia}: ${x.texto}`))}
          {lista('Passam a valer para os dois concursos', dif.passamAValerNosDois.map((x) => `${x.materia}: ${x.texto}`))}
          {lista('Assuntos alterados', dif.alterados.map((x) => `${x.materia}: “${x.antes}” → “${x.depois}”${x.versao ? ' (mudança de versão)' : ''}`))}
          {lista('Quadro de provas', dif.quadro.map((x) => `${x.materia}, ${x.campo}: ${x.antes} → ${x.depois}`))}
          {dif.dataProva && <p>Data da prova: {dif.dataProva.antes} → <b>{dif.dataProva.depois}</b></p>}
          {lista('Regras de pontuação', dif.regras)}
          {dif.equivalenciasSemItem > 0 && (
            <p className="discreto">{dif.equivalenciasSemItem} tópicos do Tec estavam ligados a assuntos que saem do edital e voltam a ficar sem assunto (Tec × edital).</p>
          )}
          <h3>Impacto nas prioridades</h3>
          <ImpactoLista linhas={impacto.linhas} resumo={impacto.resumo} />
        </>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- 1. Concurso

function PassoConcurso(p: {
  r: Rascunho
  setR: (f: (r: Rascunho) => Rascunho) => void
  modo: OpcoesAplicar['modo']
  setModo: (m: OpcoesAplicar['modo']) => void
  temEdital: boolean
  revisarAtual: () => void
}) {
  const { r, setR } = p
  return (
    <section className="cartao formulario">
      <h2>Para qual concurso?</h2>
      <p className="discreto">Opcional se a IA trouxer isso na resposta. O nome aparece nas telas e, se você somar outro concurso, marca os itens que só caem nele.</p>
      <div className="grade-campos">
        <label className="campo">
          <span>Concurso (cargo)</span>
          <input value={r.concurso} onChange={(e) => setR((x) => ({ ...x, concurso: e.target.value }))} placeholder="Ex.: TRT 9 – Analista de TI" />
        </label>
        <label className="campo">
          <span>Banca</span>
          <input value={r.banca} onChange={(e) => setR((x) => ({ ...x, banca: e.target.value }))} placeholder="Ex.: FCC" />
        </label>
        <label className="campo">
          <span>Data da prova (opcional; sem data, fica como pré-edital)</span>
          <input type="date" value={r.data} onChange={(e) => setR((x) => ({ ...x, data: e.target.value }))} />
        </label>
      </div>
      {p.temEdital && p.modo !== 'atualizar' && (
        <>
          <h3>E o edital que já está no app?</h3>
          <div className="segmentado" role="radiogroup" aria-label="O que fazer com o edital atual">
            <button role="radio" aria-checked={p.modo === 'acrescentar'} onClick={() => p.setModo('acrescentar')}>
              Somar este concurso
            </button>
            <button role="radio" aria-checked={p.modo === 'substituir'} onClick={() => p.setModo('substituir')}>
              Trocar pelo novo
            </button>
          </div>
          <p className="discreto">
            {p.modo === 'acrescentar'
              ? 'Itens parecidos com os que você já tem viram “Ambos”; os outros ficam “Só ' + (r.concurso.trim() || 'este concurso') + '”. Seu progresso fica.'
              : 'O edital atual sai e o status dos itens volta a “Não visto”. Matérias, Log e ciclo ficam.'}
          </p>
          <button className="botao secundario pequeno" onClick={p.revisarAtual}>
            Só refazer pesos e incidência do edital atual
          </button>
        </>
      )}
      {p.modo === 'atualizar' && <p className="aviso-ok">Revisando o edital atual: os itens e o status deles ficam; você ajusta quadro e incidência.</p>}
    </section>
  )
}

// ---------------------------------------------------------------- 2. Edital

function PassoEdital(p: { r: Rascunho; arvore: string; mudarArvore: (t: string) => void; fonte: string; setFonte: (t: string) => void; daIA: boolean; trocarPeloPdf: () => void; conhecidas: string[] }) {
  const [lendo, setLendo] = useState('')
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [inicio, setInicio] = useState<number | null>(null)
  const [colado, setColado] = useState('')
  const achados = useMemo(() => ocorrencias(p.fonte, busca), [p.fonte, busca])
  const soltas = useMemo(() => textoParaArvore(p.arvore).soltas, [p.arvore])

  // Edital com vários cargos: as partes (bloco + para quais cargos) e as que ficam.
  const [lidas, setLidas] = useState<MateriaRascunho[]>([])
  const [cargo, setCargo] = useState(p.r.concurso)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const secoes = useMemo(() => secoesDoEdital(lidas), [lidas])
  const mostrarPartes = secoes.length > 1 && secoes.some((s) => s.secao)

  const montar = (materias: MateriaRascunho[], ficam: Set<string>) => {
    setMarcadas(ficam)
    p.mudarArvore(arvoreParaTexto(soDasSecoes(materias, ficam)))
  }
  const ler = (texto: string, de: number) => {
    setInicio(de)
    const m = lerConteudo(trechoAPartirDe(texto, de), p.conhecidas)
    setLidas(m)
    montar(m, secoesDoCargo(secoesDoEdital(m), cargo))
  }

  const abrir = async (arquivo: File | undefined) => {
    if (!arquivo) return
    setErro('')
    try {
      let texto: string
      if (/\.pdf$/i.test(arquivo.name) || arquivo.type === 'application/pdf') {
        const paginas = await linhasDoPdf(arquivo, (a, t) => setLendo(`Lendo página ${a} de ${t}…`))
        texto = limparPaginas(paginas)
      } else texto = await arquivo.text()
      setLendo('')
      if (texto.trim().length < 50) {
        setErro('Não achei texto neste arquivo. Se o PDF é escaneado (imagem), copie o conteúdo programático e cole abaixo.')
        return
      }
      p.setFonte(texto)
      ler(texto, inicioProvavel(texto))
    } catch {
      setLendo('')
      setErro('Não consegui abrir este arquivo. Tente outro PDF ou cole o texto.')
    }
  }

  return (
    <>
      {p.daIA && (
        <section className="cartao formulario">
          <h2>Confira a árvore da IA</h2>
          <p className="discreto">
            A resposta da IA já trouxe as matérias e os itens do edital, então não precisa subir o PDF de novo. Confira a árvore logo abaixo, corrija o
            que for preciso e siga.
          </p>
          <details className="colar-edital">
            <summary>Prefiro usar o PDF ou o texto do edital</summary>
            <p className="aviso">
              Ao ler o PDF ou o texto, a árvore pronta da IA (com as correções que você fez nela) é substituída pela que o app montar do arquivo. As
              questões e a incidência vindas da IA ficam guardadas nas matérias de mesmo nome, mas confira depois.
            </p>
            <button className="botao secundario pequeno" onClick={p.trocarPeloPdf}>
              Entendi, quero enviar o PDF ou o texto
            </button>
          </details>
        </section>
      )}

      {!p.daIA && (
        <section className="cartao formulario">
          <h2>O edital</h2>
          <p className="discreto">
            O edital agora vem só da IA externa. Volte ao passo “Concurso”, copie o prompt, cole na sua IA com o edital e traga a resposta de volta. Se
            preferir, monte ou corrija a árvore à mão na caixa logo abaixo.
          </p>
        </section>
      )}

      {!p.daIA && LER_PDF_NO_APP && (
      <section className="cartao formulario">
          <h2>O edital</h2>
          <p className="discreto">
            Suba o PDF do edital: o app acha o conteúdo programático e monta as matérias e os itens. Você confere e corrige logo abaixo. Também dá para
            colar só o texto do conteúdo programático na caixa da árvore.
          </p>
          <label className="botao arquivo">
            Escolher o PDF do edital
            <input type="file" accept=".pdf,.txt,application/pdf,text/plain" onChange={(e) => abrir(e.target.files?.[0])} />
          </label>
          <details className="colar-edital">
            <summary>Ou cole o texto do edital</summary>
            <textarea rows={6} value={colado} onChange={(e) => setColado(e.target.value)} placeholder="Cole aqui o edital inteiro ou só o conteúdo programático" aria-label="Texto do edital" />
            <button
              className="botao secundario pequeno"
              disabled={colado.trim().length < 20}
              onClick={() => {
                p.setFonte(colado)
                ler(colado, inicioProvavel(colado))
                setColado('')
              }}
            >
              Ler o texto
            </button>
          </details>
          {lendo && <p className="discreto" aria-live="polite">{lendo}</p>}
          {erro && <p className="erro">{erro}</p>}
  
          {p.fonte && (
            <div className="recorte-edital">
              <p className="discreto">
                Li {p.fonte.length.toLocaleString('pt-BR')} caracteres.{' '}
                {inicio !== null && inicio > 0 ? 'Comecei no último “Conteúdo programático”.' : 'Comecei do início do texto.'} Se o edital tem vários
                cargos, procure o nome do seu cargo (ou da primeira matéria) e escolha onde começa:
              </p>
              <input className="busca" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Ex.: Analista Judiciário – Tecnologia" aria-label="Procurar no edital" />
              {busca.trim().length >= 3 && (
                <ul className="ocorrencias">
                  {achados.length === 0 && <li className="discreto">Nada encontrado.</li>}
                  {achados.map((o) => (
                    <li key={o.pos}>
                      <button type="button" className={inicio === o.pos ? 'ativo' : ''} onClick={() => ler(p.fonte, o.pos)}>
                        …{o.trecho}…
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
  
      )}

      {mostrarPartes && (
        <section className="cartao formulario partes-edital">
          <h2>Partes do edital</h2>
          <p className="discreto">
            Este edital tem conteúdo para vários cargos. Marquei as partes que valem para todos e as do seu cargo. Confira: o que ficar desmarcado sai da
            árvore (as correções feitas à mão na árvore se perdem ao mudar aqui).
          </p>
          <label className="campo">
            <span>Seu cargo</span>
            <input
              value={cargo}
              onChange={(e) => {
                setCargo(e.target.value)
                montar(lidas, secoesDoCargo(secoes, e.target.value))
              }}
              placeholder="Ex.: Analista Judiciário – Tecnologia da Informação"
              aria-label="Seu cargo"
            />
          </label>
          <ul className="lista-partes">
            {secoes.map((s) => (
              <li key={s.chave}>
                <label>
                  <input
                    type="checkbox"
                    checked={marcadas.has(s.chave)}
                    onChange={(e) => {
                      const nova = new Set(marcadas)
                      if (e.target.checked) nova.add(s.chave)
                      else nova.delete(s.chave)
                      montar(lidas, nova)
                    }}
                  />
                  <span>
                    <b>{s.bloco || 'Sem bloco'}</b> {s.secao ? `— ${curto(s.secao.replace(/[\s:]+$/, ''))}` : '— para todos'}
                    <span className="discreto">
                      {' '}
                      · {s.materias} matéria(s), {s.itens} itens
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="cartao formulario">
        <div className="secao-titulo">
          <h2>Árvore do edital</h2>
          <span className="discreto">uma linha por item</span>
        </div>
        <p className="discreto">
          <b># Matéria</b> abre uma matéria, <b>## Bloco</b> (Conhecimentos Gerais, Específicos…) agrupa matérias, e cada linha depois é um item. Dois
          espaços no começo fazem um subitem. Um <b>[4]</b> no fim do item é a relevância dele, de 0 a 5. Apague o que não cai e junte o que for
          muito parecido.
        </p>
        <textarea
          className="arvore-texto"
          rows={16}
          value={p.arvore}
          spellCheck={false}
          onChange={(e) => p.mudarArvore(e.target.value)}
          placeholder={'## Conhecimentos Gerais\n# Língua Portuguesa\nCompreensão de textos\nOrtografia oficial [2]\n  Acentuação gráfica\n# Raciocínio Lógico\nProposições'}
        />
        {soltas > 0 && <p className="erro">{soltas} linha(s) antes da primeira “# Matéria” ficam de fora.</p>}
        <Resumo materias={p.r.materias} />
      </section>
    </>
  )
}

const curto = (t: string, max = 200) => (t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t)

function Resumo({ materias }: { materias: MateriaRascunho[] }) {
  if (!materias.length) return null
  return (
    <div className="previa-importacao" aria-live="polite">
      <strong>
        {materias.reduce((s, m) => s + m.itens.length, 0)} itens em {materias.length} matérias
      </strong>
      <ul>
        {materias.map((m) => (
          <li key={m.nome}>
            {m.nome} <span className="discreto">{m.itens.length}</span>
            {m.bloco && <span className="chip">{m.bloco.replace(/^Conhecimentos\s+/i, '')}</span>}
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------- 3. Quadro de provas

function PassoQuadro({ r, mudar, fonte, daIA, doApp, estado, cofre }: { r: Rascunho; mudar: (m: MateriaRascunho[]) => void; fonte: string; daIA: boolean; doApp: { id: string; nome: string }[]; estado: EstadoApp; cofre: Cofre }) {
  const materias = r.materias
  const vinc = vinculos(doApp, materias)
  const blocos = [...new Set(materias.map((m) => m.bloco).filter(Boolean))]
  const [bloco, setBloco] = useState(blocos[0] ?? '')
  const [total, setTotal] = useState('')
  const semNumero = materias.filter((m) => m.questoes === null).length
  const totalProva = materias.reduce((s, m) => s + (m.questoes ?? 0), 0)
  const assinatura = JSON.stringify([r.materias.map((m) => [m.nome, m.bloco, m.itens.length, m.itens.reduce((t, i) => t + i.incid, 0)]), r.provas?.map((p) => p.id), r.regras?.blocos, r.banca])
  const provas = useMemo(() => evidenciaDasProvas(r, estado, cofre, hojeDoApp()), [assinatura, estado.provasAnteriores, cofre]) // eslint-disable-line react-hooks/exhaustive-deps

  // Os números já vêm preenchidos: edital, senão as provas anteriores, senão uma sugestão plausível. O que o edital trouxe ou a
  // pessoa digitou não é mexido; o resto é refeito quando algo muda (outra prova, outro total, outro número digitado).
  useEffect(() => {
    const novo = preencherQuadro(materias, { fonte, r, provas })
    if (JSON.stringify(novo) !== JSON.stringify(materias)) mudar(novo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assinatura, fonte, provas, materias.map((m) => `${m.questoes}|${m.origemQuestoes}`).join(',')])

  const muda = (nome: string, patch: Partial<MateriaRascunho>) => mudar(materias.map((m) => (m.nome === nome ? { ...m, ...patch } : m)))
  const sugeridas = materias.filter((m) => m.origemQuestoes === 'provas' || m.origemQuestoes === 'fraca' || m.origemQuestoes === 'neutro').length
  const detalhes = useMemo(() => resolverQuadro(materias, { fonte, r, provas }).blocos, [materias, fonte, r, provas])
  const semTotal = detalhes.filter((d) => d.total === null && d.bloco && materias.some((m) => m.bloco === d.bloco && m.questoes === null))
  const aplicarTotal = (nomeBloco: string, n: number) =>
    mudar(
      repartir(
        materias,
        materias.filter((m) => m.bloco === nomeBloco).map((m) => m.nome),
        n,
      ).map((m) => (m.bloco === nomeBloco ? { ...m, origemQuestoes: 'digitado' as const } : m)),
    )
  const digitadas = materias.filter((m) => m.origemQuestoes === 'digitado').length

  return (
    <section className="cartao formulario">
      <h2>Quantas questões tem cada matéria?</h2>
      <p className="discreto">
        Já deixei preenchido o que dá para saber. Vale primeiro o que o edital diz (quando ele dá só o total de um bloco, o app divide entre as matérias sozinho). O que o edital não diz,
        o app prevê pelas provas anteriores completas já importadas (as de mesma banca e as mais recentes pesam mais). Sem provas completas, a divisão é igual e marcada como provisória.
        Se o edital não trouxe nem o total do bloco, o app não inventa números: ele mostra o que falta.
      </p>
      <p className="aviso-ok" role="note">
        O que está marcado como previsto, provisório ou sugestão é <b>só uma sugestão</b>: mude o número que quiser. O que você digitar não é mais alterado, e o resto do bloco se ajusta.
      </p>
      {daIA && semNumero < materias.length && <p className="discreto">A IA trouxe parte do quadro de provas: o que veio dela aparece como “do edital”. Confira.</p>}
      <p className="discreto">
        Embaixo de cada nome está a matéria do app que vai recebê-la. Nomes parecidos já vêm ligados (Língua Portuguesa → Português), e o que
        você já estudou nela continua valendo.
      </p>
      {(sugeridas > 0 || digitadas > 0) && (
        <div className="acoes-form">
          <span className="discreto">
            {sugeridas} sugerido(s) pelo app{digitadas ? ` · ${digitadas} digitado(s) por você` : ''}.
          </span>
          {digitadas > 0 && (
            <button className="botao secundario pequeno" onClick={() => mudar(materias.map((m) => (m.origemQuestoes === 'digitado' ? { ...m, questoes: null, origemQuestoes: undefined } : m)))}>
              Voltar às sugestões
            </button>
          )}
        </div>
      )}

      {semTotal.map((d) => (
        <p key={d.bloco} className="aviso-ok" role="note">
          Sem o total oficial de questões de <b>{d.bloco}</b>, o app não inventa quantidades.{' '}
          {d.cenario ? (
            <>
              Cenário possível: <b>{d.cenario.total}</b> questões, como na prova “{d.cenario.prova}” (é uma hipótese sua, não dado do edital).{' '}
              <button className="botao secundario pequeno" onClick={() => aplicarTotal(d.bloco, d.cenario!.total)}>
                Usar {d.cenario.total} como cenário
              </button>
            </>
          ) : (
            <>Dados insuficientes. Use “Repartir um bloco à mão” com o total do edital, ou traga o edital por prompt.</>
          )}
        </p>
      ))}

      {blocos.length > 0 && (
        <details className="repartir-detalhe">
          <summary>Repartir um bloco à mão (opcional)</summary>
          <div className="repartir">
            <label className="campo">
              <span>Bloco</span>
              <select value={bloco} onChange={(e) => setBloco(e.target.value)}>
                {blocos.map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </label>
            <label className="campo">
              <span>Questões do bloco</span>
              <input type="number" min={1} inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value)} />
            </label>
            <button
              className="botao secundario"
              disabled={!Number(total)}
              onClick={() =>
                mudar(
                  repartir(
                    materias,
                    materias.filter((m) => m.bloco === bloco).map((m) => m.nome),
                    Number(total),
                  ).map((m) => (m.bloco === bloco ? { ...m, origemQuestoes: 'digitado' as const } : m)),
                )
              }
            >
              Repartir
            </button>
          </div>
        </details>
      )}

      <div className="tabela-quadro" role="table" aria-label="Quadro de provas">
        <div role="row" className="tq-cab">
          <span role="columnheader">Matéria</span>
          <span role="columnheader">Questões</span>
          <span role="columnheader">Peso</span>
        </div>
        {materias.map((m, mi) => (
          <div role="row" key={m.nome} className="tq-linha">
            <span role="cell" className="tq-nome">
              {m.nome}
              <span className="discreto">
                {m.itens.length} itens{m.bloco ? ` · ${m.bloco}` : ''}
              </span>
              {m.origemQuestoes && <small className={`discreto origem-${m.origemQuestoes}`} title={EXPLICA_ORIGEM_QUESTOES[m.origemQuestoes]}>{ROTULO_ORIGEM_QUESTOES[m.origemQuestoes]}{m.esperado != null ? ` · esperado ${m.esperado.toFixed(2).replace('.', ',')}` : m.participacao != null ? ` · participação ${Math.round(m.participacao * 100)}%` : ''}</small>}
              {doApp.length > 0 && (
                <select
                  className={`tq-vinculo${vinc[mi] ? '' : ' nova'}`}
                  aria-label={`Matéria do app para ${m.nome}`}
                  value={vinc[mi]}
                  onChange={(e) => muda(m.nome, { vinculo: e.target.value })}
                >
                  <option value="">+ Nova matéria</option>
                  {doApp.map((x) => (
                    <option key={x.id} value={x.id} disabled={x.id !== vinc[mi] && vinc.includes(x.id)}>
                      = {x.nome}
                    </option>
                  ))}
                </select>
              )}
            </span>
            <span role="cell">
              <input
                type="number"
                min={0}
                inputMode="numeric"
                aria-label={`Questões de ${m.nome}`}
                value={m.questoes ?? ''}
                placeholder="?"
                onChange={(e) => muda(m.nome, e.target.value === '' ? { questoes: null, origemQuestoes: undefined } : { questoes: Math.max(0, Number(e.target.value)), origemQuestoes: 'digitado' })}
              />
                          </span>
            <span role="cell" className="segmentado mini" aria-label={`Peso de ${m.nome}`}>
              {[1, 2, 3].map((v) => (
                <button key={v} role="radio" aria-checked={m.peso === v} onClick={() => muda(m.nome, { peso: v })}>
                  {v}
                </button>
              ))}
            </span>
          </div>
        ))}
      </div>
      <p className="discreto">
        {totalProva} questões no total{semNumero ? ` · ${semNumero} matéria(s) sem número: o app não inventa, e o peso de estudo delas usa só a quantidade de itens` : ''}.
      </p>
      {detalhes.filter((d) => d.dpq.provas.length > 0 || d.total !== null).map((d) => <ComoFoiCalculado key={d.bloco} dpq={d.dpq} titulo={d.bloco ? `(${d.bloco})` : ''} />)}
    </section>
  )
}

// ---------------------------------------------------------------- 4. Incidência

function PassoIncidencia({
  daIA,
  r,
  mudarR,
  noPlano,
  verPontos,
}: {
  daIA: boolean
  r: Rascunho
  mudarR: (r: Rascunho) => void
  noPlano: ProvaAnterior[]
  verPontos: (origem: string) => void
}) {
  const [aviso, setAviso] = useState('')
  const [retiradas, setRetiradas] = useState<NonNullable<Rascunho['provas']>>([])
  const [erro, setErro] = useState('')
  const [tipo, setTipo] = useState<TipoPrompt>('provas')
  const [resposta, setResposta] = useState('')
  const [tec, setTec] = useState('')
  const [soltas, setSoltas] = useState<Contagem[]>([])
  const [copiado, setCopiado] = useState(false)
  const [conferencia, setConferencia] = useState<{ erros: string[]; avisos: string[] }>({ erros: [], avisos: [] })
  const materias = r.materias
  const total = materias.reduce((s, m) => s + m.itens.reduce((t, i) => t + i.incid, 0), 0)

  /** Soma cada prova da resposta (uma por linha "PROVA: …", ou uma só) ao rascunho, guardando a ficha dela. */
  const aplicar = (texto: string, origem: string) => {
    const blocos = tipo === 'provas' || origem !== 'Tec' ? dividirProvas(texto) : [{ ficha: null, texto }]
    let atual = r
    let somadas = 0
    let ligadas = 0
    let provasNovas = 0
    const todasSoltas: Contagem[] = []
    const repetidas: string[] = []
    const errosDaConferencia: string[] = []
    const avisosDaConferencia: string[] = []
    for (const b of blocos) {
      const conf = origem === 'Tec' ? { boas: b.texto, erros: [] as string[], avisos: [] as string[] } : conferirContagens(b.texto, atual.materias)
      errosDaConferencia.push(...conf.erros)
      avisosDaConferencia.push(...conf.avisos)
      if (!conf.boas.trim()) continue
      const ficha: FichaProva = { ...fichaVazia(), ...(b.ficha ?? {}), fonte: origem === 'Tec' ? 'Tec Concursos' : 'IA' }
      const res = somarProvaNoRascunho(atual, ficha, conf.boas, noPlano)
      if (res.repetida) {
        repetidas.push(res.repetida)
        continue
      }
      atual = res.rascunho
      ligadas += res.ligadas
      somadas += res.questoes
      if (res.questoes) provasNovas++
      todasSoltas.push(...res.soltas)
    }
    mudarR(atual)
    setSoltas(todasSoltas)
    setConferencia({ erros: provasNovas ? [] : errosDaConferencia, avisos: avisosDaConferencia })
    const partes = [
      ligadas ? `${origem}: ${somadas} questões em ${ligadas} item(ns) do edital, guardadas em ${provasNovas} prova(s).` : `${origem}: nada foi ligado a itens do edital.`,
      repetidas.length ? `Já estava somada (não contei de novo): ${repetidas.join('; ')}.` : '',
    ]
    setAviso(partes.filter(Boolean).join(' '))
    if (ligadas) verPontos(`${origem}: ${somadas} questões ligadas ao edital`)
    return provasNovas > 0 || repetidas.length > 0
  }

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(promptParaIA(materias, tipo, r.banca))
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      setErro('Não consegui copiar. Selecione o texto do prompt à mão.')
    }
  }

  return (
    <>
      <section className="cartao formulario">
        <h2>O que mais cai</h2>
        <p className="discreto">
          Esta etapa diz ao app <b>quais assuntos mais caem</b>. Item com 3% ou mais das questões vira <b>raiz</b>; abaixo disso, <b>ramos</b>. Sem nenhuma fonte, vale a relevância [0 a 5] da árvore.
        </p>
        <ol className="discreto">
          <li>Já importou provas de outro concurso da mesma banca? Marque “Aproveitar as provas já importadas” no topo da tela e <b>pule os dois quadros</b>.</li>
          <li>Para somar provas novas, use <b>um</b> dos quadros abaixo: o da IA (recomendado) ou o do Tec.</li>
          <li>Confira as provas na lista “Provas anteriores” e avance.</li>
        </ol>
        <p className="discreto">Não use os dois quadros com as mesmas provas: as contagens se somam e a prova pode ser contada duas vezes.</p>
        {daIA && total > 0 && <p className="aviso-ok">A IA já trouxe a incidência dos itens ({total} questões ligadas). Só use as fontes abaixo se quiser somar mais provas.</p>}
        {aviso && <p className="aviso-ok" aria-live="polite">{aviso}</p>}
        {erro && <p className="erro">{erro}</p>}
      </section>

      <AjudaProvas provas={[...noPlano.filter((p) => !(r.provas ?? []).some((q) => q.id === p.id)), ...(r.provas ?? [])]} />
      <details className="cartao">
        <summary>Planejar minhas fontes: quais provas baixar e quais filtros criar</summary>
        <PlanejarFontes />
      </details>

      <div className="grade-fontes">
        <section className="cartao formulario">
          <h3>Provas anteriores, na sua IA</h3>
          <div className="segmentado mini" role="radiogroup" aria-label="Material">
            <button role="radio" aria-checked={tipo === 'provas'} onClick={() => setTipo('provas')}>
              Provas
            </button>
            <button role="radio" aria-checked={tipo === 'tec'} onClick={() => setTipo('tec')}>
              Árvore do Tec
            </button>
          </div>
          <ol className="discreto">
            <li>Deixe “Provas” marcado e clique em <b>Copiar prompt</b>.</li>
            <li>Abra o ChatGPT, Claude ou Gemini, cole o prompt e anexe os PDFs {tipo === 'provas' ? 'das provas (sem gabarito também serve)' : 'da árvore do Tec'}.</li>
            <li>Copie a resposta inteira e cole na caixa abaixo (o texto cinza é só exemplo).</li>
            <li>Clique em <b>Usar a resposta</b> e confira data e total de cada prova na lista.</li>
          </ol>
          <button className="botao secundario" onClick={copiar} disabled={!materias.length}>
            {copiado ? 'Prompt copiado' : 'Copiar prompt'}
          </button>
          <textarea rows={5} value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder={'PROVA: TRT 4 | TRT da 4ª Região | Analista – TI | FCC | 2022-05-08 | 60 | 0\n1.3: 4\n2.10: 1'} aria-label="Resposta da IA" />
          <button
            className="botao"
            disabled={!resposta.trim()}
            onClick={() => {
              if (aplicar(resposta, 'Resposta da IA')) setResposta('')
            }}
          >
            Usar a resposta
          </button>
          {conferencia.erros.map((x, k) => (
            <p key={k} className="erro">
              {x}
            </p>
          ))}
          {conferencia.avisos.map((x, k) => (
            <p key={k} className="discreto aviso-ia">
              {x}
            </p>
          ))}
        </section>

        <section className="cartao formulario">
          <h3>Árvore do Tec</h3>
          <p className="discreto">Alternativa sem IA, só se você não usou o quadro ao lado com as mesmas provas.</p>
          <ol className="discreto">
            <li>No Tec, filtre pela banca e veja quantas questões há em cada assunto.</li>
            <li>Cole um assunto por linha, com o número entre parênteses: “Crase (35)”. Antes de cada grupo, ponha a matéria: “# Língua Portuguesa”.</li>
            <li>Clique em <b>Ligar ao edital</b>. O que não casar aparece em “Ficaram sem item”.</li>
          </ol>
          <textarea rows={4} value={tec} onChange={(e) => setTec(e.target.value)} placeholder={'# Língua Portuguesa\nCrase (35)\nPontuação (28)'} aria-label="Árvore do Tec" />
          <button className="botao" disabled={!tec.trim()} onClick={() => (aplicar(tec, 'Tec'), setTec(''))}>
            Ligar ao edital
          </button>
        </section>
      </div>

      {((r.provas?.length ?? 0) > 0 || noPlano.length > 0 || retiradas.length > 0) && (
        <section className="cartao formulario">
          <div className="secao-titulo">
            <h2>Provas anteriores ({(r.provas ?? []).length})</h2>
            {retiradas.length > 0 && (
              <button className="botao secundario pequeno" onClick={() => (mudarR(devolverProvasAoRascunho(r, retiradas)), setRetiradas([]))} title="Devolve as provas retiradas enquanto você estiver neste passo">
                Desfazer ({retiradas.length})
              </button>
            )}
            {(r.provas ?? []).length > 1 && (
              <button
                className="botao perigo pequeno"
                onClick={() => window.confirm(`Retirar as ${(r.provas ?? []).length} provas deste rascunho? As questões delas saem da incidência dos itens.`) && (setRetiradas(r.provas ?? []), mudarR(tirarTodasAsProvasDoRascunho(r)))}
              >
                Retirar todas
              </button>
            )}
          </div>
          <p className="discreto">
            Cada prova guarda concurso, órgão, cargo, banca, data, total de questões e fonte. Corrija o que a IA errou ou deixou em branco: depois, na tela{' '}
            <b>Pontos da prova</b>, dá para filtrar por banca, cargo e período e dar mais peso às provas recentes e parecidas com o seu concurso. Prova sem
            dados continua valendo, com peso neutro. A mesma prova somada de novo não é contada duas vezes.
            {noPlano.length > 0 && !(r.provas ?? []).some((p) => noPlano.some((q) => q.id === p.id)) && ` O plano já guarda ${noPlano.length} prova(s) de antes; elas ficam.`}
          </p>
          {(r.provas ?? []).map((p) => (
            <FichaDaProva key={p.id} prova={p} onMudar={(m) => mudarR(editarProvaDoRascunho(r, p.id, m))} onTirar={() => mudarR(tirarProvaDoRascunho(r, p.id))} />
          ))}
        </section>
      )}

      {soltas.length > 0 && (
        <section className="cartao">
          <h3>Ficaram sem item ({soltas.length})</h3>
          <p className="discreto">Não achei item parecido. Se forem do edital, use o prompt da IA, que liga melhor.</p>
          <ul className="soltas">
            {soltas.slice(0, 30).map((s, k) => (
              <li key={k}>
                {s.materia && <span className="discreto">{s.materia} · </span>}
                {s.texto} <b>{s.questoes}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="cartao">
        <div className="secao-titulo">
          <h2>Por matéria</h2>
          {total > 0 && (
            <button className="botao secundario pequeno" onClick={() => (mudarR(zerarContagensDoRascunho(r)), setAviso(''), setSoltas([]))}>
              Zerar contagens
            </button>
          )}
        </div>
        <div className="edital">
          {materias.map((m) => (
            <MateriaIncidencia key={m.nome} m={m} total={total} />
          ))}
        </div>
      </section>
    </>
  )
}

function MateriaIncidencia({ m, total }: { m: MateriaRascunho; total: number }) {
  const pct = pctDosItens(m)
  const fx = faixas(m)
  const incid = m.itens.reduce((s, i) => s + i.incid, 0)
  const nucleo = fx.filter((f) => f === 'núcleo').length
  const cauda = fx.filter((f) => f === 'cauda').length
  const ordem = m.itens.map((i, k) => ({ i, k })).sort((a, b) => pct[b.k] - pct[a.k])
  return (
    <details className="eg">
      <summary>
        <span className="eg-nome">{m.nome}</span>
        <span className="eg-conta">{incid ? `${incid} q.` : forcaDaMateria(m).fonte === 'relevancia' ? 'relevância' : 'sem dado'}</span>
        <span className="eg-log discreto">
          {total > 0 && incid ? `${fmtPct(incid / total)} das questões · ` : ''}
          {nucleo || cauda ? `${nucleo} raiz, ${cauda} ramos` : 'sem incidência'}
        </span>
      </summary>
      <ol className="eg-itens">
        {ordem.map(({ i, k }) => (
          <li key={k}>
            <span className="eg-n">{i.incid || (i.relev !== null ? `[${i.relev}]` : '')}</span>
            <span className="eg-texto" style={{ paddingLeft: (i.nivel - 1) * 12 }}>
              {i.texto}
            </span>
            {fx[k] && (
              <span className={`chip faixa-${fx[k] === 'núcleo' ? 'nucleo' : fx[k]}`}>
                {fx[k] === 'fora' ? 'sem questões' : fx[k] === 'núcleo' ? 'raiz' : 'ramos'}
                {pct[k] ? ` ${fmtPct(pct[k])}` : ''}
              </span>
            )}
          </li>
        ))}
      </ol>
    </details>
  )
}

// ---------------------------------------------------------------- 5. Prévia

function ResumoRegras({ r, modo }: { r: Rascunho; modo: OpcoesAplicar['modo'] }) {
  const { estado } = useEstado()
  if (!r.regras) return null
  const g = r.regras
  const entram = regrasEntram(estado, r, modo)
  const partes = [
    g.formula && (g.formula === 'blocos' ? 'média das notas dos blocos' : 'soma de pontos'),
    g.anulaErrada !== undefined && (g.anulaErrada ? 'errada anula certa' : 'errada não desconta'),
    g.notaMinima !== undefined && (g.notaMinima === null ? 'sem nota mínima' : `mínimo ${fmtNota(g.notaMinima, 1)}`),
    g.cota && `${g.cota.nome} ${fmtNota(g.cota.nota, 1)}`,
    ...Object.entries(g.blocos ?? {}).map(
      ([nome, b]) => `${nome}: ${b.questoes ?? '?'} questões × ${b.peso ?? '?'}${b.minimo !== null ? `, mínimo ${fmtNota(b.minimo, 1)}` : ''}`,
    ),
  ].filter(Boolean)
  return (
    <div className="regras-ia">
      <strong>Regras da nota simulada {entram ? '(entram ao salvar)' : '(não entram: este plano já tem regras)'}</strong>
      <p className="discreto">{partes.join(' · ')}</p>
    </div>
  )
}

function PassoPrevia(p: {
  r: Rascunho
  mudar: (m: MateriaRascunho[]) => void
  modo: OpcoesAplicar['modo']
  novasNoGiro: boolean
  setNovasNoGiro: (v: boolean) => void
  tirar: boolean
  setTirar: (v: boolean) => void
}) {
  const { estado } = useEstado()
  const depois = useMemo(
    () => aplicarRascunho(estado, p.r, { hoje: hojeDoApp(), modo: p.modo, novasNoGiro: p.novasNoGiro, tirarForaDoEdital: p.tirar }),
    [estado, p.r, p.modo, p.novasNoGiro, p.tirar],
  )
  const metasAntes = useMemo(() => metasDoGiro(estado), [estado])
  const metasDepois = useMemo(() => metasDoGiro(depois), [depois])
  const muda = (nome: string, delta: number) =>
    p.mudar(p.r.materias.map((m) => (m.nome === nome ? { ...m, questoes: Math.max(0, (m.questoes ?? m.itens.length) + delta) } : m)))

  const vinc = vinculos(estado.materias, p.r.materias)
  const doRascunho = (id: string, nome: string) => p.r.materias.find((x, k) => vinc[k] === id || x.nome === nome)
  const linhas = depois.materias
    .filter((m) => m.entraNoGiro)
    .map((m) => ({ m, antes: metasAntes.get(m.id), novo: metasDepois.get(m.id), daqui: doRascunho(m.id, m.nome) }))
    .sort((a, b) => (b.novo?.ideal ?? 0) - (a.novo?.ideal ?? 0))

  return (
    <section className="cartao formulario">
      <h2>Como fica o seu ciclo</h2>
      <p className="discreto">
        Minutos de inéditas por ciclo (semana), no ideal. Saem das questões × peso de cada matéria e do seu nível nela (o acerto no Log). Use − e + para
        dar mais ou menos peso a uma matéria antes de salvar.
      </p>
      {p.modo !== 'atualizar' && (
        <div className="checks">
          <button type="button" className={`check${p.novasNoGiro ? ' feito' : ''}`} aria-pressed={p.novasNoGiro} onClick={() => p.setNovasNoGiro(!p.novasNoGiro)}>
            <span className="caixa">{p.novasNoGiro ? '✓' : ''}</span> Matérias novas entram no ciclo
          </button>
          {p.modo === 'substituir' && (
            <button type="button" className={`check${p.tirar ? ' feito' : ''}`} aria-pressed={p.tirar} onClick={() => p.setTirar(!p.tirar)}>
              <span className="caixa">{p.tirar ? '✓' : ''}</span> Tirar do ciclo as matérias que não estão neste edital
            </button>
          )}
        </div>
      )}
      <ResumoRegras r={p.r} modo={p.modo} />
      <div className="tabela-previa" role="table" aria-label="Prévia do balanceamento">
        <div role="row" className="tp-cab">
          <span role="columnheader">Matéria</span>
          <span role="columnheader">Peso</span>
          <span role="columnheader">Hoje</span>
          <span role="columnheader">Novo</span>
        </div>
        {linhas.map(({ m, antes, novo, daqui }) => {
          const fx = daqui ? faixas(daqui) : []
          return (
            <div role="row" key={m.id} className="tp-linha">
              <span role="cell" className="tq-nome">
                {m.nome}
                <span className="discreto">
                  {m.questoesProva ?? `${m.itensEdital} itens`}
                  {m.questoesProva !== null ? ' questões' : ''} × {m.pesoBloco}
                  {fx.includes('cauda') ? ` · ${fx.filter((f) => f === 'núcleo').length} raiz / ${fx.filter((f) => f === 'cauda').length} ramos` : ''}
                  {!daqui ? ' · fora deste edital' : ''}
                </span>
                {novo && <TresTempos faixa={novo} fmt={horas} unidade="" pequeno className="tp-tempos" />}
              </span>
              <span role="cell" className="tp-ajuste">
                {daqui && (
                  <>
                    <button className="botao secundario pequeno" aria-label={`Menos peso em ${m.nome}`} onClick={() => muda(daqui.nome, -1)}>
                      −
                    </button>
                    <button className="botao secundario pequeno" aria-label={`Mais peso em ${m.nome}`} onClick={() => muda(daqui.nome, 1)}>
                      +
                    </button>
                  </>
                )}
              </span>
              <span role="cell" className="discreto">
                {antes ? horas(antes.ideal) : '–'}
              </span>
              <span role="cell">
                <b>{novo ? horas(novo.ideal) : '–'}</b>
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}

// ---------------------------------------------------------------- IA por fora (edital inteiro)

function CartaoIAExterna({ r, aberto, usar }: { r: Rascunho; aberto: boolean; usar: (res: RespostaEdital) => void }) {
  const [cargo, setCargo] = useState('')
  const [resposta, setResposta] = useState('')
  const [erros, setErros] = useState<string[]>([])
  const [copiado, setCopiado] = useState(false)
  const [verPrompt, setVerPrompt] = useState(false)
  const prompt = promptEditalExterno({ concurso: r.concurso, banca: r.banca, cargo })

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      setVerPrompt(true)
      setErros(['Não consegui copiar sozinho. Abra “Ver o prompt”, selecione o texto e copie.'])
    }
  }

  const preencher = () => {
    const l = lerRespostaEdital(resposta)
    if (!l.ok) {
      setErros(l.erros)
      return
    }
    setErros([])
    setResposta('')
    usar({ ...l.resposta, cargo: l.resposta.cargo || cargo.trim() })
  }

  return (
    <details className="cartao formulario ia-externa" open={aberto || undefined}>
      <summary>
        <span className="ia-externa-titulo">Fazer tudo numa IA por fora</span>
        <span className="discreto">ChatGPT, Claude ou Gemini, grátis: a resposta preenche todos os passos</span>
      </summary>
      <ol className="ia-passos">
        <li>
          <p>
            <b>Copie o prompt.</b> Ele pede matérias e itens do edital, quadro de provas (questões e peso), relevância de cada item, data da prova e as
            regras da nota.
          </p>
          <label className="campo">
            <span>Seu cargo (ajuda quando o edital tem vários)</span>
            <input value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Ex.: Analista Judiciário – Tecnologia da Informação" />
          </label>
          <div className="acoes-form">
            <button className="botao" onClick={copiar}>
              {copiado ? 'Prompt copiado' : 'Copiar prompt'}
            </button>
            <button className="botao secundario pequeno" onClick={() => setVerPrompt(!verPrompt)}>
              {verPrompt ? 'Esconder o prompt' : 'Ver o prompt'}
            </button>
          </div>
          {verPrompt && <textarea className="ia-prompt" rows={10} readOnly value={prompt} aria-label="Prompt para a IA" onFocus={(e) => e.target.select()} />}
        </li>
        <li>
          <p>
            <b>Na IA:</b> cole o prompt e anexe o PDF do edital. Se quiser a incidência de verdade, anexe também as últimas provas da banca: a IA conta
            as questões de cada item.
          </p>
        </li>
        <li>
          <p>
            <b>Cole aqui a resposta inteira</b> (o JSON) e toque em Preencher. Se algo vier errado, eu digo o quê e onde.
          </p>
          <textarea
            rows={6}
            value={resposta}
            onChange={(e) => (setResposta(e.target.value), setErros([]))}
            placeholder={'```json\n{ "concurso": "…", "materias": [ … ] }\n```'}
            aria-label="Resposta da IA"
            spellCheck={false}
          />
          <button className="botao" disabled={!resposta.trim()} onClick={preencher}>
            Preencher tudo
          </button>
          {erros.length > 0 && (
            <div className="ia-erros" role="alert">
              <p className="erro">Não deu para usar a resposta:</p>
              <ul>
                {erros.map((x, k) => (
                  <li key={k}>{x}</li>
                ))}
              </ul>
            </div>
          )}
        </li>
      </ol>
    </details>
  )
}
