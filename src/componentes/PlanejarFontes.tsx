import { useMemo, useState, type ReactNode } from 'react'
import { fontesVazias } from '../dominio/fontes/serie'
import type { PlanoDeColetaSalvo } from '../dominio/fontes/tipos'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import {
  NOME_UNIVERSO, UNIVERSOS, alvoSugerido, consolidarColeta, etapaInicial, gerarPromptPlanejamento, inventarioDoEstado, opcoesPadrao, resumoPorUniverso, urlHttpSegura, validarResposta,
  type AlvoDoPlanejamento, type EtapaDaColeta, type OpcoesDoPlanejamento, type ResultadoDaValidacao,
} from '../dominio/planejarFontes'
import { resumirConferencia } from '../dominio/fontes/feedbackColeta'
import { useCopiar } from './central/useCopiar'
import { useLembrado } from './lembrarDaTela'
import { pareceConcursoCombinado } from '../dominio/fontes/visaoGeral'
import { gravarAlvoDaColeta, semelhancaLigada, sugestoesDoAlvo } from '../dominio/fontes/alvoDaColeta'

const PASSOS: [number, string][] = [[1, 'Alvo'], [2, 'Estratégia'], [3, 'Pedido'], [4, 'Conferir']]
const anoDe = (a: AlvoDoPlanejamento) => Number(String(a.dataCorte).slice(0, 4)) || new Date().getFullYear()
const FIM_H = (a: AlvoDoPlanejamento, o: OpcoesDoPlanejamento) => `${anoDe(a) - o.anosHistorico + 1} a ${anoDe(a)}`
const FIM_T = (a: AlvoDoPlanejamento, o: OpcoesDoPlanejamento) => `${anoDe(a) - o.anosTendencia + 1} a ${anoDe(a)}`
const ETAPAS: [EtapaDaColeta, string][] = [['a-baixar', 'A baixar/criar'], ['baixado', 'Baixado/criado'], ['importado', 'Importado'], ['a-verificar', 'A verificar'], ['descartado', 'Descartado']]
const SITUACAO = { 'ja-importada': 'já importada', 'possivel-duplicidade': 'possível duplicidade', pendente: 'pendente de coleta' } as const

/** O que cada opção do passo 2 faz de verdade: só entra no pedido à IA (gerarPromptPlanejamento) e na janela de anos do inventário. */
const AJUDA_MODO: Record<OpcoesDoPlanejamento['modo'], string> = {
  ambos: 'A IA indica provas completas para baixar e também filtros anuais do Tec para criar. É o mais completo: as provas servem à composição (U1) e ao perfil de assuntos (U2); os filtros servem à tendência da banca (U3). Bom ponto de partida.',
  provas: 'A IA indica só provas individuais. É mais simples de coletar, mas a tendência da banca (U3), que pede séries anuais, pode ficar sem fonte. Escolha se você não vai criar filtros no Tec.',
  filtros: 'A IA indica só filtros anuais do Tec (duas árvores por filtro e ano). Cobre a tendência da banca com poucas coletas, mas sem provas completas a composição (U1) fica sem fonte. Escolha se você já tem as provas.',
}
const AJUDA_ESFORCO: Record<OpcoesDoPlanejamento['esforco'], string> = {
  essencial: 'Essencial: a IA indica só o núcleo mais útil, o que mais preenche lacunas de fonte. Poucas coletas e rápido de seguir. Ótimo para começar; dá para ampliar depois.',
  ampliada: 'Ampliada: a IA indica o núcleo essencial mais uma expansão opcional. A lista fica maior, com itens marcados como “ampliada”, e dá mais trabalho de coleta. Escolha se quer cobrir mais anos e bancas.',
}
const AJUDA_ALVO = {
  concurso: ['Nome do concurso como aparece no edital. Ex.: TJPB – Analista Judiciário. Fica no título do edital.', 'Confira se é só o concurso que você quer planejar agora.'],
  orgao: ['Quem abre o concurso. Ex.: TJPB, TRT 8, TRF 4. Fica no começo do edital, no título. Se não souber, deixe vazio: o app não inventa.', 'Pode trocar. Mudar o órgão muda quais provas a IA procura.'],
  banca: ['Quem aplica a prova. Ex.: FCC, Cebraspe, FGV. Fica na capa do edital ou na página de inscrições. Sem a banca, a tendência da banca (U3) fica pendente.', 'Pode trocar. A banca define a tendência (U3).'],
  cargo: ['Cargo pelo qual você vai concorrer. Ex.: Analista Judiciário – TI. Fica no quadro de cargos e vagas do edital.', 'Pode trocar. O cargo ajuda a IA a achar provas parecidas.'],
  area: ['Opcional. Área ou especialidade do cargo. Ex.: Tecnologia da Informação. Fica junto do cargo, no quadro de vagas. Pode deixar vazio.', 'Opcional; pode deixar como está.'],
} as const
const ajudaAlvo = (k: keyof typeof AJUDA_ALVO, valor: string) => AJUDA_ALVO[k][valor.trim() ? 1 : 0]

/** Campo no estilo do app (`.campo`) com ajuda curta e visível embaixo, ligada ao campo por aria-describedby. */
function CampoComAjuda({ id, rotulo, ajuda, sugestoes, onSugestao, children }: { id: string; rotulo: string; ajuda: ReactNode; sugestoes?: { valor: string; origem: string }[]; onSugestao?: (v: string) => void; children: ReactNode }) {
  return (
    <div className="campo-ajuda">
      <label className="campo" htmlFor={id}>{rotulo}{children}</label>
      <p id={`${id}-ajuda`} className="ajuda-campo">{ajuda}</p>
      {sugestoes && sugestoes.length > 0 && onSugestao && (
        <p className="ajuda-campo sugestoes-campo">Sugestões (confirme no edital):{' '}
          {sugestoes.map((x) => <button key={x.valor} type="button" className="botao secundario pequeno" title={`Vem do ${x.origem}`} onClick={() => onSugestao(x.valor)}>{x.valor}</button>)}
        </p>
      )}
    </div>
  )
}

/** Resultado da conferência em linguagem simples: começa pelo resultado e agrupa os avisos iguais, por nome do item. */
function ResultadoDaConferencia({ r, onUsarOrgao }: { r: ResultadoDaValidacao; onUsarOrgao: (v: string) => void }) {
  const res = resumirConferencia(r)
  return (
    <section className="resultado-conferencia" aria-label="Resultado da conferência" aria-live="polite">
      <h4 className="resultado-titulo">{res.titulo}</h4>
      <p className={res.podeContinuar ? 'aviso-ok' : 'erro'}>{res.seguir}</p>
      {res.erros.map((e) => <p key={e} className="erro">{e}</p>)}
      {res.grupos.map((g) => (
        <div key={g.chave} className={`grupo-feedback grupo-${g.chave}`}>
          <h5>{g.titulo} ({g.itens.reduce((n, i) => n + Math.max(1, i.nomes.length), 0)})</h5>
          <p className="discreto">{g.oQueFazer}</p>
          <ul>
            {g.itens.map((i) => (
              <li key={i.motivo}>
                <span>{i.motivo}</span>
                {i.nomes.length > 0 && <span className="discreto"> Vale para: {i.nomes.map((n, k) => <span key={n.nome + k}>{k > 0 ? '; ' : ''}{n.nome}{n.codigo ? <span className="codigo-item"> ({n.codigo})</span> : null}</span>)}.</span>}
                {i.sugestao && <> <button type="button" className="botao secundario pequeno" onClick={() => onUsarOrgao(i.sugestao!.valor)}>Usar “{i.sugestao.valor}”</button></>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

/** Rascunho da sessão; só vai para o plano de estudo (backup e nuvem) quando a pessoa confirma. */
const memoria: { resposta: string; etapas: Record<string, EtapaDaColeta> } = { resposta: '', etapas: {} }

/**
 * "Planejar minhas fontes": ajuda a descobrir quais provas baixar e quais filtros criar no Tec, por universo (U1, U2, U3).
 * Gera um prompt para qualquer IA externa e valida a resposta colada. Não chama IA, não acessa o Tec e não altera nenhuma estatística.
 */
export function PlanejarFontes() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const salvo = estado.fontes?.coleta ?? null
  const [alvoRasc, setAlvo0] = useLembrado<AlvoDoPlanejamento>(`${estado.planoId}:fontes.planejar.alvo`, salvo?.alvo ?? alvoSugerido(estado, hoje), undefined, true)
  const [op, setOp0] = useLembrado<OpcoesDoPlanejamento>(`${estado.planoId}:fontes.planejar.op`, salvo?.opcoes ?? opcoesPadrao(), undefined, true)
  const [passo, setPasso] = useLembrado<number>(`${estado.planoId}:fontes.planejar.passo`, 1, undefined, true)
  // Órgão e cargo gravados na Central valem aqui quando o rascunho ou o plano guardado ainda os tinha vazios.
  const sugeridoAgora = alvoSugerido(estado, hoje)
  const alvo = { ...alvoRasc, orgao: alvoRasc.orgao || sugeridoAgora.orgao, cargo: alvoRasc.cargo || sugeridoAgora.cargo }
  const setAlvo = (f: AlvoDoPlanejamento | ((a: AlvoDoPlanejamento) => AlvoDoPlanejamento)) => setAlvo0(typeof f === 'function' ? f(alvo) : f)
  const setOp = (o: OpcoesDoPlanejamento) => setOp0(o)
  const [resposta, setResposta] = useLembrado<string>(`${estado.planoId}:fontes.planejar.resposta`, salvo?.resposta ?? memoria.resposta, undefined, true)
  const [etapas, setEtapas] = useState<Record<string, EtapaDaColeta>>(() => salvo?.etapas ?? memoria.etapas)
  const [resultado, setResultado] = useState<ResultadoDaValidacao | null>(() => { const r = resposta; return r ? validarResposta(r, salvo?.alvo ?? alvoSugerido(estado, hoje)) : null })
  const [confirmando, setConfirmando] = useState(false)
  const [msg, setMsg] = useState('')
  const gravar = (c: PlanoDeColetaSalvo | undefined) => atualizar((e) => ({ ...e, fontes: { ...(e.fontes ?? fontesVazias()), coleta: c } }))
  const montar = (et: Record<string, EtapaDaColeta>): PlanoDeColetaSalvo => ({ versao: 'buda-plano-fontes-v1', salvoEm: hoje, alvo, opcoes: op, resposta, etapas: et })
  const sugerido = useMemo(() => alvoSugerido(estado, hoje), [estado, hoje])
  const { estado: copiado, copiar } = useCopiar()
  const { estado: copiadoReceita, copiar: copiarReceita } = useCopiar()

  const inv = useMemo(() => inventarioDoEstado(estado, alvo, op), [estado, alvo, op])
  const prompt = useMemo(() => gerarPromptPlanejamento(alvo, op, inv), [alvo, op, inv])
  const itens = useMemo(() => (resultado?.plano ? consolidarColeta(resultado.plano, inv) : []), [resultado, inv])
  const resumo = useMemo(() => resumoPorUniverso(itens, etapas), [itens, etapas])
  const ligada = semelhancaLigada(estado)
  const sug = useMemo(() => sugestoesDoAlvo(estado, alvo.orgao), [estado, alvo.orgao])
  const igualAoPadrao = JSON.stringify(op) === JSON.stringify(opcoesPadrao())
  /** Mesmo valor do quadro "Para qual concurso você está coletando": vai para o plano ativo. Com a semelhança ligada não grava (mudaria pesos); a confirmação fica no quadro. */
  const gravarNoPlano = (c: { orgao?: string; cargo?: string; area?: string }) => {
    if (ligada) return
    const atual = { orgao: sugeridoAgora.orgao, cargo: sugeridoAgora.cargo, area: sugeridoAgora.area }
    const mudou = (Object.keys(c) as (keyof typeof c)[]).some((k) => (c[k] ?? '').trim() !== (atual[k] ?? '').trim())
    if (mudou) atualizar((e) => gravarAlvoDaColeta(e, c, hoje))
  }
  /** A IA escreveu o órgão por extenso: com um clique o nome completo vale aqui e no plano, e a resposta é conferida de novo. */
  const usarOrgaoDaIA = (valor: string) => {
    campo('orgao', valor)
    gravarNoPlano({ orgao: valor })
    setResultado(validarResposta(resposta, { ...alvo, orgao: valor }))
  }
  const campo = (k: keyof AlvoDoPlanejamento, v: string) => setAlvo((a) => ({ ...a, [k]: k === 'banca' ? v.trim() || null : v }))
  const etapaDe = (chave: string, i: (typeof itens)[number]) => etapas[chave] ?? etapaInicial(i)
  const mudar = (chave: string, e: EtapaDaColeta) => {
    const novo = (memoria.etapas = { ...etapas, [chave]: e })
    setEtapas(novo)
    if (salvo) gravar(montar(novo)) // já guardado: só as etapas mudam, sem pedir de novo
  }

  return (
    <section className="cartao formulario planejar-fontes" aria-labelledby="planejar-fontes-titulo">
      <h3 id="planejar-fontes-titulo">Planejar minhas fontes</h3>
      <p className="discreto">
        Descubra quais provas baixar e quais filtros criar no Tec para os três usos: composição da prova, perfil histórico de assuntos e tendência da banca. O app gera um pedido para a IA que você preferir; você cola a resposta aqui.
        Nada é chamado sozinho e a lista não vira estatística: só valem os dados reais que você importar e ativar.
      </p>

      <ol className="passos" aria-label="Passos do planejamento">
        {PASSOS.map(([n, rot]) => <li key={n}><button type="button" className={passo === n ? 'botao' : 'botao secundario'} aria-current={passo === n ? 'step' : undefined} onClick={() => setPasso(n)}>{n}. {rot}</button></li>)}
      </ol>
      {passo === 1 && (
        <>
          <h4>1. Definir o alvo</h4>
          <p className="discreto">Os campos já vêm preenchidos com o que o app sabe do seu cadastro. Confira e, onde estiver vazio, siga a dica embaixo do campo. Tudo continua editável.</p>
          <div className="grade-campos">
            <CampoComAjuda id="alvo-concurso" rotulo="Concurso" ajuda={ajudaAlvo('concurso', alvo.concurso)}>
              <input id="alvo-concurso" aria-describedby="alvo-concurso-ajuda" value={alvo.concurso} onChange={(e) => campo('concurso', e.target.value)} />
            </CampoComAjuda>
            <CampoComAjuda id="alvo-orgao" rotulo="Órgão do seu concurso" ajuda={ajudaAlvo('orgao', alvo.orgao)} sugestoes={sug.orgao} onSugestao={(v) => { campo('orgao', v); gravarNoPlano({ orgao: v }) }}>
              <input id="alvo-orgao" aria-describedby="alvo-orgao-ajuda" value={alvo.orgao} onChange={(e) => campo('orgao', e.target.value)} onBlur={() => gravarNoPlano({ orgao: alvo.orgao })} />
            </CampoComAjuda>
            <CampoComAjuda id="alvo-banca" rotulo="Banca do seu concurso" ajuda={ajudaAlvo('banca', alvo.banca ?? '')}>
              <input id="alvo-banca" aria-describedby="alvo-banca-ajuda" value={alvo.banca ?? ''} onChange={(e) => campo('banca', e.target.value)} />
            </CampoComAjuda>
            <CampoComAjuda id="alvo-cargo" rotulo="Cargo" ajuda={ajudaAlvo('cargo', alvo.cargo)} sugestoes={sug.cargo} onSugestao={(v) => { campo('cargo', v); gravarNoPlano({ cargo: v }) }}>
              <input id="alvo-cargo" aria-describedby="alvo-cargo-ajuda" value={alvo.cargo} onChange={(e) => campo('cargo', e.target.value)} onBlur={() => gravarNoPlano({ cargo: alvo.cargo })} />
            </CampoComAjuda>
            <CampoComAjuda id="alvo-area" rotulo="Área/especialidade de interesse (opcional)" ajuda={ajudaAlvo('area', alvo.area)}>
              <input id="alvo-area" aria-describedby="alvo-area-ajuda" value={alvo.area} onChange={(e) => campo('area', e.target.value)} onBlur={() => gravarNoPlano({ area: alvo.area })} />
            </CampoComAjuda>
          </div>
          <p className="discreto" aria-label="Origem dos campos do alvo">
            {(['concurso', 'orgao', 'banca', 'cargo', 'area'] as const).map((k) => {
              const v = String(alvo[k] ?? '').trim()
              const s = String(sugerido[k] ?? '').trim()
              const rot = { concurso: 'Concurso', orgao: 'Órgão', banca: 'Banca', cargo: 'Cargo', area: 'Área' }[k]
              return `${rot}: ${!v ? 'desconhecido' : v === s ? 'do cadastro' : 'informado por você'}`
            }).join(' · ')}
            . Nada é inventado: o que está desconhecido continua assim até você informar.
          </p>
          <p className="discreto">Órgão, cargo e área ficam gravados neste plano: o mesmo valor aparece em “Para qual concurso você está coletando” e nos outros quadros da Central.{ligada ? ' Com “Dar mais peso às provas parecidas” ligado, mudar órgão ou cargo altera pesos e a previsão; por isso aqui eles só valem para o pedido, e a gravação no plano é feita no quadro da Visão geral, com confirmação.' : ''}</p>
          {pareceConcursoCombinado(alvo.concurso) && <p className="aviso">O nome parece juntar mais de um concurso. A coleta é feita para um alvo por vez: deixe aqui só o concurso que você quer planejar agora.</p>}
          <div className="linha-acoes"><button type="button" className="botao secundario" onClick={() => setAlvo(sugerido)}>Voltar aos dados do cadastro</button></div>
          <div className="linha-acoes"><button type="button" className="botao" onClick={() => setPasso(2)}>Continuar</button></div>
        </>
      )}
      {passo === 2 && (
        <>
          <h4>2. Escolher a estratégia</h4>
          <p className="discreto">Janelas calculadas com a data de corte {alvo.dataCorte || 'de hoje'}: histórico de {FIM_H(alvo, op)} e tendência de {FIM_T(alvo, op)} contra os {op.anosTendencia} anos anteriores. Ano sem prova não vira assunto com zero questões.</p>
          <p className={igualAoPadrao ? 'aviso-ok' : 'discreto'}>
            {igualAoPadrao
              ? 'Os valores já preenchidos são o padrão recomendado e servem para a maioria dos casos: você pode só clicar em Continuar.'
              : 'Você mudou algum valor. Se não tiver um motivo, o padrão (provas e filtros, 5 anos de histórico, 2 de tendência, sem limite, essencial) costuma bastar.'}
          </p>
          <p className="discreto">Estas opções só mudam o pedido que vai para a IA e a janela de anos usada para listar o que falta. Nada é coletado nem calculado por aqui.</p>
          <div className="grade-campos">
            <CampoComAjuda id="op-modo" rotulo="Coletar" ajuda={AJUDA_MODO[op.modo]}>
              <select id="op-modo" aria-describedby="op-modo-ajuda" value={op.modo} onChange={(e) => setOp({ ...op, modo: e.target.value as OpcoesDoPlanejamento['modo'] })}>
                <option value="ambos">Provas individuais e filtros do Tec</option>
                <option value="provas">Só provas individuais</option>
                <option value="filtros">Só filtros do Tec</option>
              </select>
            </CampoComAjuda>
            <CampoComAjuda id="op-hist" rotulo="Histórico (anos)" ajuda={`Quantos anos para trás a IA deve procurar provas (agora: ${FIM_H(alvo, op)}). Aumentar dá mais base para o perfil de assuntos, mas provas antigas se parecem menos com o edital atual e dão mais trabalho de coleta. Diminuir acelera, com amostra menor. O app também mostra quais anos dessa janela ainda estão sem fonte. Vale de 2 a 10; mantenha 5 se não tiver motivo.`}>
              <input id="op-hist" aria-describedby="op-hist-ajuda" type="number" min={2} max={10} value={op.anosHistorico} onChange={(e) => setOp({ ...op, anosHistorico: Math.min(10, Math.max(2, Number(e.target.value) || 5)) })} />
            </CampoComAjuda>
            <CampoComAjuda id="op-tend" rotulo="Tendência recente (anos)" ajuda={`Os anos mais recentes (${FIM_T(alvo, op)}) são comparados com os anos anteriores para ver o que a banca vem cobrando mais ou menos. Aumentar suaviza oscilações, mas demora a notar uma mudança; diminuir percebe mudança cedo, mas oscila com poucas provas. Vale de 1 a 4; mantenha 2 se não tiver motivo.`}>
              <input id="op-tend" aria-describedby="op-tend-ajuda" type="number" min={1} max={4} value={op.anosTendencia} onChange={(e) => setOp({ ...op, anosTendencia: Math.min(4, Math.max(1, Number(e.target.value) || 2)) })} />
            </CampoComAjuda>
            <CampoComAjuda id="op-lim" rotulo="Limite de provas (opcional)" ajuda={op.limiteProvas ? `A IA será pedida a indicar no máximo ${op.limiteProvas} provas. Um limite pequeno encurta a lista, mas pode deixar de fora provas úteis; apague o número para voltar a “sem limite”. O app não corta a resposta: o limite é só um pedido à IA.` : 'Vazio significa sem limite: o pedido diz “sem limite” e a IA decide quantas provas indicar (o app lê até 60 provas e 80 filtros por resposta). Preencha, por exemplo 8, só se quiser uma lista curta. Na primeira vez, deixe vazio.'}>
              <input id="op-lim" aria-describedby="op-lim-ajuda" type="number" min={1} value={op.limiteProvas ?? ''} onChange={(e) => setOp({ ...op, limiteProvas: e.target.value ? Math.max(1, Number(e.target.value)) : null })} />
            </CampoComAjuda>
            <CampoComAjuda id="op-esf" rotulo="Esforço" ajuda={AJUDA_ESFORCO[op.esforco]}>
              <select id="op-esf" aria-describedby="op-esf-ajuda" value={op.esforco} onChange={(e) => setOp({ ...op, esforco: e.target.value as OpcoesDoPlanejamento['esforco'] })}>
                <option value="essencial">Essencial</option>
                <option value="ampliada">Ampliada</option>
              </select>
            </CampoComAjuda>
          </div>
          {!igualAoPadrao && <div className="linha-acoes"><button type="button" className="botao secundario" onClick={() => setOp(opcoesPadrao())}>Voltar ao padrão recomendado</button></div>}
          <div className="linha-acoes"><button type="button" className="botao secundario" onClick={() => setPasso(1)}>Voltar</button><button type="button" className="botao" onClick={() => setPasso(3)}>Continuar</button></div>
        </>
      )}
      {passo === 3 && (
        <>
          <h4>3. Gerar o pedido</h4>
          <p className="discreto">Copie o pedido e cole em qualquer IA que pesquise na web. Quando ela responder, volte aqui e continue para o passo 4 para colar a resposta. O app não envia nada sozinho: quem copia e cola é você.</p>
          {inv.anosSemFonte.length > 0 && <p className="discreto">Anos da janela ainda sem nenhuma fonte importada: {inv.anosSemFonte.join(', ')}. Ano sem prova não é assunto com zero questões.</p>}
          <p className="discreto">Inventário que vai junto: {inv.provas.length} prova(s) e {inv.series.length} série(s) já importadas, {inv.materiasDoEdital.length} matéria(s) do edital. Ele serve para a IA não repetir o que você já tem.</p>
          <details>
            <summary>Ver exatamente o que será enviado à IA</summary>
            <p className="discreto">Só dados públicos do concurso, as provas e os filtros já importados (nome, órgão, banca, cargo e data) e os nomes das matérias do edital. Seus registros de estudo, acertos e dados de conta nunca entram. Você não precisa ler o texto todo: ele pode ser copiado direto pelo botão.</p>
            <label className="campo">Pedido para a IA
              <textarea readOnly rows={10} value={prompt} />
            </label>
          </details>
          <div className="linha-acoes">
            <button className="botao" onClick={() => copiar(prompt)}>Copiar pedido para a IA</button>
            {copiado === 'copiado' && <span className="aviso-ok" aria-live="polite">Copiado.</span>}
            {copiado === 'falhou' && <span className="erro">Não consegui copiar: abra “Ver exatamente o que será enviado” e copie à mão.</span>}
          </div>
          <p className="discreto">Se a IA já respondeu antes, vá direto ao passo 4 com “Continuar”.</p>
          <div className="linha-acoes"><button type="button" className="botao secundario" onClick={() => setPasso(2)}>Voltar</button><button type="button" className="botao" onClick={() => setPasso(4)}>Continuar</button></div>
        </>
      )}
      {passo === 4 && (
        <>
          <h4>4. Conferir e criar o plano de coleta</h4>
      <p className="discreto">Cole abaixo a resposta inteira da IA (o texto com o JSON no fim serve). Depois use “Conferir resposta”: o app só confere e mostra a lista; nada é guardado até você confirmar.</p>
      <CampoComAjuda id="resposta-ia" rotulo="Resposta da IA (cole aqui)" ajuda="Se a IA mandar o JSON dentro de um bloco de código ou com texto em volta, tudo bem. Provas e filtros que o app não conseguir ler aparecem como recusadas, com o motivo.">
        <textarea id="resposta-ia" aria-describedby="resposta-ia-ajuda" rows={6} value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder="Cole o JSON, com ou sem o texto em volta" />
      </CampoComAjuda>
      <div className="linha-acoes">
        <button className="botao secundario" disabled={!resposta.trim()} onClick={() => { memoria.resposta = resposta; setResultado(validarResposta(resposta, alvo)) }}>Conferir resposta</button>
      </div>

      {resultado && <ResultadoDaConferencia r={resultado} onUsarOrgao={usarOrgaoDaIA} />}
      {resultado?.plano && (
        <>
          <div className="linha-acoes">
            {!confirmando && <button className="botao secundario" onClick={() => setConfirmando(true)}>{salvo ? 'Atualizar o plano de coleta guardado' : 'Guardar este plano de coleta'}</button>}
            {confirmando && (
              <>
                <span>Guardar junto com o plano de estudo? Vai para o backup e para a nuvem só o planejamento (concurso, opções, resposta da IA e etapas). Não vira estatística.</span>
                <button className="botao" onClick={() => { gravar(montar(etapas)); setConfirmando(false); setMsg('Plano de coleta guardado.') }}>Sim, guardar</button>
                <button className="botao secundario" onClick={() => setConfirmando(false)}>Cancelar</button>
              </>
            )}
            {salvo && !confirmando && <button className="botao secundario" onClick={() => { gravar(undefined); setMsg('Plano de coleta removido do plano de estudo.') }}>Remover o guardado</button>}
          </div>
          {msg && <p className="aviso-ok" aria-live="polite">{msg}</p>}
          {!salvo && <p className="discreto">Enquanto não for guardado, o plano fica só nesta sessão.</p>}
          <p className="aviso" role="note">
            Esta lista é um plano de coleta, não estatística. A previsão, a frequência dos assuntos, a tendência da banca e a tela “Hoje” só mudam depois que você importar os dados reais e ativar pelo fluxo normal. 
          </p>
          <div className="grade-cartoes">
            {UNIVERSOS.map((u) => (
              <article key={u} className="cartao interno">
                <h4>{u} — {NOME_UNIVERSO[u]}</h4>
                <p>{resumo[u].total === 0 ? 'Nada recomendado ainda.' : `${resumo[u].faltam} a coletar, ${resumo[u].total - resumo[u].faltam} já resolvidas, de ${resumo[u].total}.`}</p>
                {resultado.plano!.lacunas.filter((l) => l.universo === u).map((l) => <p key={l.motivo} className="discreto"><b>Lacuna:</b> {l.motivo} {l.acao}</p>)}
              </article>
            ))}
          </div>
          {resultado.plano.lacunas.filter((l) => !l.universo).map((l) => <p key={l.motivo} className="discreto"><b>Lacuna:</b> {l.motivo} {l.acao}</p>)}
          {resultado.plano.observacoes.map((o) => <p key={o} className="discreto">{o}</p>)}

          <h4>Lista de coleta</h4>
          <p className="discreto">Depois de guardar o plano, acompanhe e retome estas tarefas na aba Tarefas de coleta.</p>
          {itens.length === 0 && <p className="discreto">A IA não trouxe itens aproveitáveis.</p>}
          <ul className="lista-coleta">
            {itens.map((i) => {
              const link = urlHttpSegura(i.prova?.urlFonte)
              return (
                <li key={i.chave} className="cartao interno">
                  <div>
                    <b>{i.titulo}</b>{' '}
                    {i.universos.map((u) => <span key={u} className="selo">{u}</span>)}{' '}
                    <span className="discreto">{i.prioridade === 'essencial' ? 'essencial' : 'ampliada'} · {SITUACAO[i.situacao]} · {i.verificacao === 'verificada' ? 'verificada pela IA (confira)' : 'a verificar'}</span>
                  </div>
                  {i.prova && <p className="discreto">{i.prova.cargo}. Similaridade {i.prova.similaridade}: {i.prova.justificativa}{i.prova.dataAplicacao ? '' : ' Sem data confirmada.'}</p>}
                  {i.filtro && <p className="discreto">{i.filtro.justificativa}</p>}
                  <div className="linha-acoes">
                    <select aria-label={`Etapa de ${i.titulo}`} value={etapaDe(i.chave, i)} onChange={(e) => mudar(i.chave, e.target.value as EtapaDaColeta)}>
                      {ETAPAS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
                    </select>
                    {link && <a className="botao secundario pequeno" href={link} target="_blank" rel="noopener noreferrer">Abrir fonte</a>}
                    {i.receita && <button className="botao secundario pequeno" onClick={() => copiarReceita(i.receita!)}>Copiar receita do filtro</button>}
                  </div>
                  {i.receita && <details><summary>Receita para criar no Tec</summary><pre className="receita">{i.receita}</pre></details>}
                </li>
              )
            })}
          </ul>
          {copiadoReceita === 'copiado' && <p className="aviso-ok" aria-live="polite">Receita copiada.</p>}
          <p className="discreto">
            Depois de baixar as provas ou criar os filtros: importe as provas em “Importar provas” ou cole o par de árvores (Matéria e assunto e Concurso e provas, do mesmo filtro e ano) na Central de Fontes (aba Importar). Depois, rode o planejamento de novo: o app marca o que já tem e sugere só o que falta.
          </p>
        </>
      )}
      <div className="linha-acoes"><button type="button" className="botao secundario" onClick={() => setPasso(3)}>Voltar</button></div>
        </>
      )}
    </section>
  )
}
