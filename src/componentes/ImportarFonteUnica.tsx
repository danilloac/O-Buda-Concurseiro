import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { aplicarImportacao, filtrosConfirmados, reconhecerColagem, SERIE_NOVA, simularImportacao, sugerirDestino, tipoDoAno, type AlvoParaSerie, type DecisaoDeRepetido, type ReciboDoAno } from '../dominio/fontes/importacaoUnica'
import type { EstadoFontes, SerieEstatistica } from '../dominio/fontes/tipos'
import type { AbaFontes } from '../dominio/fontes/visaoGeral'
import { useEstado } from '../dados/Estado'
import { useLembrado } from './lembrarDaTela'

const TIPOS = { par: 'As duas árvores (Matéria e Assunto e Concursos e Provas)', 'so-assuntos': 'Só a árvore Matéria e Assunto', 'so-provas': 'Só a árvore Concursos e Provas', vazio: 'Nada reconhecido' } as const
const ESTADOS = { novo: 'Fonte nova', atualizado: 'Atualização: substitui a versão anterior', identico: 'Já estava salvo', duplicata: 'Duplicata: já existe evidência equivalente', erro: 'Precisa de ajuste' } as const
const rotuloDaLinha = (l: { estado: keyof typeof ESTADOS; status: string | null }) => (l.estado === 'novo' && l.status === 'incompleto' ? 'Fonte nova, lote incompleto' : ESTADOS[l.estado])

/**
 * Importação única de árvores do Tec: cole o que copiou (uma árvore, o par, ou vários anos) e o app reconhece o tipo, o ano e o total.
 * Nada é gravado antes de você confirmar; o mesmo caderno e a árvore completa só valem se você marcar. Ao final, um recibo.
 */
export function ImportarFonteUnica({ fontes, gravar, hoje, serie, alvo, ir, rascunhoChave, anoPadrao, compacto, aoComecar, aoSalvar }: {
  fontes: EstadoFontes; gravar: (f: EstadoFontes) => void; hoje: string
  /** Série já definida (tarefa de coleta). Sem ela, o app sugere uma a partir do alvo e cria ao salvar. */
  serie: SerieEstatistica | null
  alvo?: AlvoParaSerie
  ir?: (aba: AbaFontes, ancora?: string) => void
  /** Onde guardar o texto colado; a mesma chave em dois lugares mostra o mesmo rascunho nos dois. */
  rascunhoChave?: string
  /** Ano da tarefa: vale quando o texto não traz o ano. */
  anoPadrao?: number | null
  /** Dentro de uma tarefa de coleta: sem cartão próprio nem título grande. */
  compacto?: boolean
  /** Chamado quando a pessoa começa a colar (a tarefa guarda o plano sozinha). */
  aoComecar?: () => void
  /** Chamado quando algum ano foi salvo. */
  aoSalvar?: () => void
}) {
  const { estado } = useEstado()
  const [texto, setTexto] = useLembrado<string>(rascunhoChave ?? `${estado.planoId}:fontes:importar:texto`, '', undefined, true)
  const [anos, setAnos] = useState<Record<string, string>>({})
  const [mesmo, setMesmo] = useState<Set<string>>(new Set())
  const [completa, setCompleta] = useState<Set<string>>(new Set())
  const [fora, setFora] = useState<Set<string>>(new Set())
  const [recibo, setRecibo] = useState<{ itens: ReciboDoAno[]; naoSalvos: string[] } | null>(null)
  const [repetidos, setRepetidos] = useState<Record<string, DecisaoDeRepetido>>({})
  // Destino: série existente ou nova. Sem série definida, o Buda sugere (nada a entender antes de colar) e cria ao salvar.
  const sug = useMemo(() => sugerirDestino(fontes, alvo ?? { banca: '', orgao: '', cargo: '', area: '' }), [fontes, alvo])
  const [escolhaDestino, setEscolhaDestino] = useState<string | null>(null)
  const [rotuloNovo, setRotuloNovo] = useState<string | null>(null)
  const [conf, setConf] = useState({ anuladasIncluidas: false, semFiltroDeDesempenho: false, provaCompleta: false })
  const destinoEscolhido = serie ? serie.id : escolhaDestino ?? (sug.existentes.length === 1 || (sug.existentes[0] && sug.existentes[0].serie.rotulo === sug.proposta.rotulo) ? sug.existentes[0].serie.id : SERIE_NOVA)
  const rotuloNovoEf = rotuloNovo ?? sug.proposta.rotulo
  const serieNova = serie ? undefined : { rotulo: rotuloNovoEf, filtros: filtrosConfirmados(sug.proposta.filtros, conf) }
  const rec = useMemo(() => reconhecerColagem(texto), [texto])
  const padrao = (r: { anoDetectado: number | null }) => (r.anoDetectado ? String(r.anoDetectado) : anoPadrao ? String(anoPadrao) : '')
  const anosEf = { ...Object.fromEntries(rec.map((r) => [r.chave, padrao(r)] as const).filter(([, v]) => v)), ...anos }
  const destinoOk = !!serie || destinoEscolhido !== SERIE_NOVA || !!rotuloNovoEf.trim()
  const entrada = { serieId: destinoEscolhido, ...(serieNova ? { serieNova } : {}), hoje, anos: anosEf, mesmoCaderno: mesmo, completa, repetidos }
  const linhas = useMemo(() => (destinoOk ? simularImportacao(fontes, rec, entrada) : []), [fontes, rec, destinoOk, destinoEscolhido, rotuloNovoEf, conf, anosEf, mesmo, completa, repetidos, hoje]) // eslint-disable-line react-hooks/exhaustive-deps
  const alternar = (s: Set<string>, set: (x: Set<string>) => void, k: string) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); set(n) }
  const escolhidos = new Set(linhas.filter((l) => l.salvavel && !fora.has(l.chave)).map((l) => l.chave))
  const salvar = () => {
    const r = aplicarImportacao(fontes, rec, entrada, escolhidos)
    if (r.recibo.length) { gravar(r.fontes); aoSalvar?.() }
    setRecibo({ itens: r.recibo, naoSalvos: r.naoSalvos })
    if (r.recibo.length && !r.naoSalvos.length) { setTexto(''); setAnos({}); setMesmo(new Set()); setCompleta(new Set()); setFora(new Set()); setRepetidos({}) }
  }
  return (
    <section className={compacto ? 'importar-tarefa' : 'cartao formulario'} id={compacto ? undefined : 'importar-fonte'} aria-label={compacto ? 'Colar as árvores do Tec' : undefined} aria-labelledby={compacto ? undefined : 'importar-fonte-titulo'}>
      {compacto ? <h4>Colar as árvores do Tec</h4> : <h2 id="importar-fonte-titulo">Importar árvores do Tec</h2>}
      <p className="discreto">Cole o que copiou do Tec, sem editar: uma árvore, as duas do mesmo caderno ou vários anos (com “=== 2023 ===” antes de cada um). O app reconhece o tipo, o ano e o total, mostra o que vai acontecer e só grava quando você confirmar.</p>
      <label className="campo">
        Colagem do Tec
        <textarea rows={8} value={texto} spellCheck={false} onChange={(ev) => { setTexto(ev.target.value); setRecibo(null); if (ev.target.value.trim()) aoComecar?.() }} aria-label="Colagem das árvores do Tec" />
      </label>
      {!serie && rec.length > 0 && (
        <fieldset className="cartao interno">
          <legend>Onde guardar</legend>
          <p className="discreto">O Buda agrupa os anos do mesmo filtro do Tec numa “série”. Você não precisa criar nada antes: confirme o destino sugerido.</p>
          {sug.existentes.map((x) => (
            <label key={x.serie.id} className="check-simples">
              <input type="radio" name="destino-fonte" checked={destinoEscolhido === x.serie.id} onChange={() => setEscolhaDestino(x.serie.id)} /> Usar a série “{x.serie.rotulo}” <span className="discreto">({x.motivo})</span>
            </label>
          ))}
          <label className="check-simples">
            <input type="radio" name="destino-fonte" checked={destinoEscolhido === SERIE_NOVA} onChange={() => setEscolhaDestino(SERIE_NOVA)} /> Criar uma série nova ao salvar
          </label>
          {destinoEscolhido === SERIE_NOVA && (
            <>
              <label className="campo">
                Nome da série (sugerido a partir do seu concurso)
                <input value={rotuloNovoEf} onChange={(ev) => setRotuloNovo(ev.target.value)} />
              </label>
              <p className="discreto">Confirme só o que você fez no filtro do Tec. O que ficar sem marcar continua “desconhecido” e a fonte vale menos nas contas:</p>
              <label className="check-simples"><input type="checkbox" checked={conf.anuladasIncluidas} onChange={(ev) => setConf({ ...conf, anuladasIncluidas: ev.target.checked })} /> Não removi as questões anuladas</label>
              <label className="check-simples"><input type="checkbox" checked={conf.semFiltroDeDesempenho} onChange={(ev) => setConf({ ...conf, semFiltroDeDesempenho: ev.target.checked })} /> Não usei filtro do meu desempenho (erradas, resolvidas, favoritas)</label>
              <label className="check-simples"><input type="checkbox" checked={conf.provaCompleta} onChange={(ev) => setConf({ ...conf, provaCompleta: ev.target.checked })} /> Não limitei as disciplinas (a prova completa)</label>
            </>
          )}
        </fieldset>
      )}
      {texto.trim() && rec.length === 0 && <p className="aviso">Não reconheci nenhuma árvore. Cole a árvore como o Tec mostra: linhas com o nome do assunto e a quantidade de questões.</p>}
      {rec.map((r) => {
        const t = tipoDoAno(r)
        const l = linhas.find((x) => x.chave === r.chave)
        const ano = anos[r.chave] ?? padrao(r)
        return (
          <div key={r.chave} className="cartao interno" role="group" aria-label={`Bloco ${r.rotulo}`}>
            <h3>{r.rotulo === 'Colagem' ? 'O que você colou' : `Bloco ${r.rotulo}`}</h3>
            <p>{TIPOS[t]}.</p>
            <p className="discreto">
              {r.assuntos ? `Assuntos: ${r.assuntos.total} questões em ${r.assuntos.materias} matérias. ` : ''}
              {r.provas ? `Provas: ${r.provas.total} questões em ${r.provas.grupos} grupo(s) (grupo não é prova única). ` : ''}
              {r.assuntos && r.provas && r.assuntos.total === r.provas.total ? `Os dois totais são ${r.assuntos.total}: a amostra conta ${r.assuntos.total} questões, não ${2 * r.assuntos.total}.` : ''}
            </p>
            <label className="campo">
              Ano do período
              <input inputMode="numeric" value={ano} onChange={(ev) => setAnos({ ...anos, [r.chave]: ev.target.value.replace(/\D/g, '').slice(0, 4) })} />
            </label>
            {r.anoDetectado && <p className="discreto">Ano lido do texto: {r.anoDetectado}. Altere se não for esse.</p>}
            {anoPadrao && r.anoDetectado && r.anoDetectado !== anoPadrao && <p className="aviso">Esta tarefa é de {anoPadrao}, mas o texto parece ser de {r.anoDetectado}. Confira se colou o filtro certo.</p>}
            {r.avisos.map((a) => <p key={a} className="aviso">{a}</p>)}
            {t === 'par' && (
              <label className="check-simples">
                <input type="checkbox" checked={mesmo.has(r.chave)} onChange={() => alternar(mesmo, setMesmo, r.chave)} /> As duas árvores são do mesmo caderno, filtro, período e seleção
              </label>
            )}
            {r.assuntos && (
              <label className="check-simples">
                <input type="checkbox" checked={completa.has(r.chave)} onChange={() => alternar(completa, setCompleta, r.chave)} /> Expandi todos os ramos antes de copiar (a árvore está completa)
              </label>
            )}
            {l?.precisaDecidir && (
              <fieldset className="cartao interno aviso">
                <legend>Dois blocos do mesmo ano, com conteúdo diferente</legend>
                {([['descartar', 'Descartar este bloco (continua na colagem)'], ['substituir', `Usar este no lugar do bloco “${l.repetidoCom}”`], ['serie-distinta', 'Guardar este numa série à parte, para revisar (só um dos dois conta)']] as const).map(([v, t]) => (
                  <label key={v} className="check-simples"><input type="radio" name={`rep-${r.chave}`} checked={repetidos[r.chave] === v} onChange={() => setRepetidos({ ...repetidos, [r.chave]: v })} /> {t}</label>
                ))}
              </fieldset>
            )}
            {l?.alertas.map((a) => <p key={a.instantaneoId} className="aviso" role="alert">{a.nivel === 'comprovada' ? 'Duplicata comprovada. ' : 'Possível sobreposição. '}{a.texto}</p>)}
            {l && (
              <p role="status">
                <b>{rotuloDaLinha(l)}.</b> {l.efeito}
              </p>
            )}
            {l?.salvavel && (
              <label className="check-simples">
                <input type="checkbox" checked={!fora.has(r.chave)} onChange={() => alternar(fora, setFora, r.chave)} /> Salvar este ano
              </label>
            )}
          </div>
        )
      })}
      {rec.length > 1 && (
        <div className="acoes-form">
          <button type="button" className="botao secundario" onClick={() => setMesmo(new Set(rec.filter((r) => tipoDoAno(r) === 'par').map((r) => r.chave)))}>
            Confirmar mesmo caderno em todos os anos que têm as duas árvores
          </button>
        </div>
      )}
      {rec.length > 0 && (
        <div className="acoes-form">
          <button type="button" className="botao" disabled={!destinoOk || escolhidos.size === 0} onClick={salvar}>
            {escolhidos.size === 0 ? 'Nada para salvar' : `Salvar ${escolhidos.size} ano(s)`}
          </button>
          {escolhidos.size === 0 && <span className="discreto">{!destinoOk ? 'Falta o nome da série nova.' : 'Ajuste os blocos marcados em “Precisa de ajuste” ou já salvos.'}</span>}
          {linhas.some((l) => !l.salvavel || fora.has(l.chave)) && escolhidos.size > 0 && <span className="discreto">Os outros ficam na colagem, sem virar evidência.</span>}
        </div>
      )}
      {recibo && (
        <div className="aviso-ok" role="status" aria-live="polite">
          <h3>Recibo da importação</h3>
          {recibo.itens.length === 0 && <p>Nada foi salvo.</p>}
          <ul className="lista-simples">
            {recibo.itens.map((i) => (
              <li key={i.ano}>
                <b>{i.ano}</b>: entrou {i.entrou}. Falta: {i.falta}. {i.serve}
              </li>
            ))}
          </ul>
          {recibo.naoSalvos.length > 0 && <p>Continuam na colagem, sem serem salvos: {recibo.naoSalvos.join(', ')}.</p>}
          {recibo.itens.length > 0 && ir && (
            <div className="acoes-form">
              <button type="button" className="botao secundario" onClick={() => ir('qualidade', 'pendencias-fontes')}>Vincular assuntos ao edital</button>
              <button type="button" className="botao secundario" onClick={() => ir('biblioteca')}>Ver na biblioteca</button>
              <Link className="botao secundario" to="/fontes?aba=previsao">Revisar a previsão</Link>
            </div>
          )}
          <p className="discreto">Nada foi ativado: o cálculo em uso continua o mesmo.</p>
        </div>
      )}
    </section>
  )
}
