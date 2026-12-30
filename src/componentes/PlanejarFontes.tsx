import { useMemo, useState } from 'react'
import { fontesVazias } from '../dominio/fontes/serie'
import type { PlanoDeColetaSalvo } from '../dominio/fontes/tipos'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import {
  NOME_UNIVERSO, UNIVERSOS, alvoSugerido, consolidarColeta, etapaInicial, gerarPromptPlanejamento, inventarioDoEstado, opcoesPadrao, resumoPorUniverso, urlHttpSegura, validarResposta,
  type AlvoDoPlanejamento, type EtapaDaColeta, type OpcoesDoPlanejamento, type ResultadoDaValidacao,
} from '../dominio/planejarFontes'
import { useCopiar } from './central/useCopiar'
import { useLembrado } from './lembrarDaTela'
import { pareceConcursoCombinado } from '../dominio/fontes/visaoGeral'

const PASSOS: [number, string][] = [[1, 'Alvo'], [2, 'Estratégia'], [3, 'Pedido'], [4, 'Conferir']]
const anoDe = (a: AlvoDoPlanejamento) => Number(String(a.dataCorte).slice(0, 4)) || new Date().getFullYear()
const FIM_H = (a: AlvoDoPlanejamento, o: OpcoesDoPlanejamento) => `${anoDe(a) - o.anosHistorico + 1} a ${anoDe(a)}`
const FIM_T = (a: AlvoDoPlanejamento, o: OpcoesDoPlanejamento) => `${anoDe(a) - o.anosTendencia + 1} a ${anoDe(a)}`
const ETAPAS: [EtapaDaColeta, string][] = [['a-baixar', 'A baixar/criar'], ['baixado', 'Baixado/criado'], ['importado', 'Importado'], ['a-verificar', 'A verificar'], ['descartado', 'Descartado']]
const SITUACAO = { 'ja-importada': 'já importada', 'possivel-duplicidade': 'possível duplicidade', pendente: 'pendente de coleta' } as const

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
          <p className="discreto">Os campos vêm do seu cadastro; só falta o que o app não sabe. Cada campo continua editável.</p>
          <div className="grade-campos">
        <label>Concurso<input value={alvo.concurso} onChange={(e) => campo('concurso', e.target.value)} /></label>
        <label>Órgão do seu concurso<input value={alvo.orgao} onChange={(e) => campo('orgao', e.target.value)} placeholder="Se não souber, deixe vazio" /></label>
        <label>Banca do seu concurso<input value={alvo.banca ?? ''} onChange={(e) => campo('banca', e.target.value)} placeholder="Desconhecida: a tendência da banca fica pendente" /></label>
        <label>Cargo<input value={alvo.cargo} onChange={(e) => campo('cargo', e.target.value)} /></label>
        <label>Área/especialidade de interesse<input value={alvo.area} onChange={(e) => campo('area', e.target.value)} /></label>
      </div>
      <p className="discreto" aria-label="Origem dos campos do alvo">
        {(['concurso', 'orgao', 'banca', 'cargo', 'area'] as const).map((k) => {
          const v = String(alvo[k] ?? '').trim()
          const sug = String(sugerido[k] ?? '').trim()
          const rot = { concurso: 'Concurso', orgao: 'Órgão', banca: 'Banca', cargo: 'Cargo', area: 'Área' }[k]
          return `${rot}: ${!v ? 'desconhecido' : v === sug ? 'do cadastro' : 'informado por você'}`
        }).join(' · ')}
        . Nada é inventado: o que está desconhecido continua assim até você informar.
      </p>
      {!alvo.banca && <p className="aviso">Sem a banca, a tendência da banca (U3) não pode ser concluída. Confira no edital.</p>}

          {pareceConcursoCombinado(alvo.concurso) && <p className="aviso">O nome parece juntar mais de um concurso. A coleta é feita para um alvo por vez: deixe aqui só o concurso que você quer planejar agora.</p>}
          <div className="linha-acoes"><button type="button" className="botao secundario" onClick={() => setAlvo(sugerido)}>Voltar aos dados do cadastro</button></div>
      <div className="linha-acoes"><button type="button" className="botao" onClick={() => setPasso(2)}>Continuar</button></div>
        </>
      )}
      {passo === 2 && (
        <>
          <h4>2. Escolher a estratégia</h4>
          <p className="discreto">Janelas calculadas com a data de corte {alvo.dataCorte || 'de hoje'}: histórico de {FIM_H(alvo, op)} e tendência de {FIM_T(alvo, op)} contra os {op.anosTendencia} anos anteriores. Ano sem prova não vira assunto com zero questões.</p>
          <div className="grade-campos">
        <label>Coletar
          <select value={op.modo} onChange={(e) => setOp({ ...op, modo: e.target.value as OpcoesDoPlanejamento['modo'] })}>
            <option value="ambos">Provas individuais e filtros do Tec</option>
            <option value="provas">Só provas individuais</option>
            <option value="filtros">Só filtros do Tec</option>
          </select>
        </label>
        <label>Histórico (anos)<input type="number" min={2} max={10} value={op.anosHistorico} onChange={(e) => setOp({ ...op, anosHistorico: Math.min(10, Math.max(2, Number(e.target.value) || 5)) })} /></label>
        <label>Tendência recente (anos)<input type="number" min={1} max={4} value={op.anosTendencia} onChange={(e) => setOp({ ...op, anosTendencia: Math.min(4, Math.max(1, Number(e.target.value) || 2)) })} /></label>
        <label>Limite de provas (opcional)<input type="number" min={1} value={op.limiteProvas ?? ''} onChange={(e) => setOp({ ...op, limiteProvas: e.target.value ? Math.max(1, Number(e.target.value)) : null })} /></label>
        <label>Esforço
          <select value={op.esforco} onChange={(e) => setOp({ ...op, esforco: e.target.value as OpcoesDoPlanejamento['esforco'] })}>
            <option value="essencial">Essencial</option>
            <option value="ampliada">Ampliada</option>
          </select>
        </label>
      </div>

      <div className="linha-acoes"><button type="button" className="botao secundario" onClick={() => setPasso(1)}>Voltar</button><button type="button" className="botao" onClick={() => setPasso(3)}>Continuar</button></div>
        </>
      )}
      {passo === 3 && (
        <>
          <h4>3. Gerar o pedido</h4>
          {inv.anosSemFonte.length > 0 && <p className="discreto">Anos da janela ainda sem nenhuma fonte importada: {inv.anosSemFonte.join(', ')}. Ano sem prova não é assunto com zero questões.</p>}
          <p className="discreto">Inventário que vai junto: {inv.provas.length} prova(s) e {inv.series.length} série(s) já importadas, {inv.materiasDoEdital.length} matéria(s) do edital.</p>
      <details>
        <summary>Ver exatamente o que será enviado à IA</summary>
        <p className="discreto">Só dados públicos do concurso, as provas e os filtros já importados (nome, órgão, banca, cargo e data) e os nomes das matérias do edital. Seus registros de estudo, acertos e dados de conta nunca entram.</p>
        <textarea readOnly rows={10} value={prompt} aria-label="Pedido para a IA" />
      </details>
      <div className="linha-acoes">
        <button className="botao" onClick={() => copiar(prompt)}>Copiar pedido para a IA</button>
        {copiado === 'copiado' && <span className="aviso-ok" aria-live="polite">Copiado.</span>}
        {copiado === 'falhou' && <span className="erro">Não consegui copiar: abra “Ver exatamente o que será enviado” e copie à mão.</span>}
      </div>

          <div className="linha-acoes"><button type="button" className="botao secundario" onClick={() => setPasso(4)}>Já tenho a resposta</button></div>
      <div className="linha-acoes"><button type="button" className="botao secundario" onClick={() => setPasso(2)}>Voltar</button><button type="button" className="botao" onClick={() => setPasso(4)}>Continuar</button></div>
        </>
      )}
      {passo === 4 && (
        <>
          <h4>4. Conferir e criar o plano de coleta</h4>
      <label>Resposta da IA (cole aqui)
        <textarea rows={6} value={resposta} onChange={(e) => setResposta(e.target.value)} placeholder="Cole o JSON, com ou sem o texto em volta" />
      </label>
      <div className="linha-acoes">
        <button className="botao secundario" disabled={!resposta.trim()} onClick={() => { memoria.resposta = resposta; setResultado(validarResposta(resposta, alvo)) }}>Conferir resposta</button>
      </div>

      {resultado && !resultado.ok && resultado.erros.map((e) => <p key={e} className="erro">{e}</p>)}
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
            Esta lista é um plano de coleta, não estatística. DPQ, incidência, tendência e “Hoje” só mudam depois que você importar os dados reais e ativar pelo fluxo normal. 
          </p>
          {(resultado.bloqueios.length > 0 || resultado.avisos.length > 0) && (
            <details open={resultado.bloqueios.length > 0}>
              <summary>{resultado.bloqueios.length} recusadas e {resultado.avisos.length} avisos</summary>
              <ul>
                {resultado.bloqueios.map((b, i) => <li key={`b${i}`} className="erro"><b>{b.id ?? 'Geral'}:</b> recusada. {b.motivo}</li>)}
                {resultado.avisos.map((b, i) => <li key={`a${i}`}><b>{b.id ?? 'Geral'}:</b> {b.motivo}</li>)}
              </ul>
            </details>
          )}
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
