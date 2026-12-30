import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { aplicarImportacao, reconhecerColagem, simularImportacao, tipoDoAno, type ReciboDoAno } from '../dominio/fontes/importacaoUnica'
import type { EstadoFontes, SerieEstatistica } from '../dominio/fontes/tipos'
import type { AbaFontes } from '../dominio/fontes/visaoGeral'
import { useEstado } from '../dados/Estado'
import { useLembrado } from './lembrarDaTela'

const TIPOS = { par: 'As duas árvores (Matéria e Assunto e Concursos e Provas)', 'so-assuntos': 'Só a árvore Matéria e Assunto', 'so-provas': 'Só a árvore Concursos e Provas', vazio: 'Nada reconhecido' } as const
const ESTADOS = { novo: 'Entra como novo', atualizado: 'Substitui a versão anterior', identico: 'Já estava salvo', erro: 'Precisa de ajuste' } as const

/**
 * Importação única de árvores do Tec: cole o que copiou (uma árvore, o par, ou vários anos) e o app reconhece o tipo, o ano e o total.
 * Nada é gravado antes de você confirmar; o mesmo caderno e a árvore completa só valem se você marcar. Ao final, um recibo.
 */
export function ImportarFonteUnica({ fontes, gravar, hoje, serie, ir, rascunhoChave, anoPadrao, compacto, aoComecar, aoSalvar }: {
  fontes: EstadoFontes; gravar: (f: EstadoFontes) => void; hoje: string; serie: SerieEstatistica | null; ir?: (aba: AbaFontes, ancora?: string) => void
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
  const rec = useMemo(() => reconhecerColagem(texto), [texto])
  const padrao = (r: { anoDetectado: number | null }) => (r.anoDetectado ? String(r.anoDetectado) : anoPadrao ? String(anoPadrao) : '')
  const anosEf = { ...Object.fromEntries(rec.map((r) => [r.chave, padrao(r)] as const).filter(([, v]) => v)), ...anos }
  const entrada = { serieId: serie?.id ?? '', hoje, anos: anosEf, mesmoCaderno: mesmo, completa }
  const linhas = useMemo(() => (serie ? simularImportacao(fontes, rec, entrada) : []), [fontes, rec, serie, anosEf, mesmo, completa, hoje]) // eslint-disable-line react-hooks/exhaustive-deps
  const alternar = (s: Set<string>, set: (x: Set<string>) => void, k: string) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); set(n) }
  const escolhidos = new Set(linhas.filter((l) => l.salvavel && !fora.has(l.chave)).map((l) => l.chave))
  const salvar = () => {
    const r = aplicarImportacao(fontes, rec, entrada, escolhidos)
    if (r.recibo.length) { gravar(r.fontes); aoSalvar?.() }
    setRecibo({ itens: r.recibo, naoSalvos: r.naoSalvos })
    if (r.recibo.length && !r.naoSalvos.length) { setTexto(''); setAnos({}); setMesmo(new Set()); setCompleta(new Set()); setFora(new Set()) }
  }
  return (
    <section className={compacto ? 'importar-tarefa' : 'cartao formulario'} id={compacto ? undefined : 'importar-fonte'} aria-label={compacto ? 'Colar as árvores do Tec' : undefined} aria-labelledby={compacto ? undefined : 'importar-fonte-titulo'}>
      {compacto ? <h4>Colar as árvores do Tec</h4> : <h2 id="importar-fonte-titulo">Importar árvores do Tec</h2>}
      <p className="discreto">Cole o que copiou do Tec, sem editar: uma árvore, as duas do mesmo caderno ou vários anos (com “=== 2023 ===” antes de cada um). O app reconhece o tipo, o ano e o total, mostra o que vai acontecer e só grava quando você confirmar.</p>
      {!serie && <p className="aviso">Escolha ou crie a série de destino acima para poder salvar.</p>}
      <label className="campo">
        Colagem do Tec
        <textarea rows={8} value={texto} spellCheck={false} onChange={(ev) => { setTexto(ev.target.value); setRecibo(null); if (ev.target.value.trim()) aoComecar?.() }} aria-label="Colagem das árvores do Tec" />
      </label>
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
            {l && (
              <p role="status">
                <b>{ESTADOS[l.estado]}.</b> {l.efeito}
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
          <button type="button" className="botao" disabled={!serie || escolhidos.size === 0} onClick={salvar}>
            {escolhidos.size === 0 ? 'Nada para salvar' : `Salvar ${escolhidos.size} ano(s)`}
          </button>
          {escolhidos.size === 0 && <span className="discreto">{!serie ? 'Falta escolher a série de destino.' : 'Ajuste os blocos marcados em “Precisa de ajuste” ou já salvos.'}</span>}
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
