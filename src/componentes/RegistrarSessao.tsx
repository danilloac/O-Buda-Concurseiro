import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeISO } from '../dominio/datas'
import { sugestoesDeTopico } from '../dominio/edital'
import { definirErros, linhasDoGiro, resumoDoGiro, somarMinutos } from '../dominio/giro'
import { fmtPct, registrar, validar } from '../dominio/log'
import type { EstadoApp, MarcacaoMateria } from '../dominio/tipos'

export type Parte = keyof MarcacaoMateria
/** O que abrir já escolhido: uma matéria (e a parte), o caderno de erros ou "revisão" sem matéria. */
export interface Preset {
  alvo?: string // id da matéria, 'erros' ou 'revisao'
  parte?: Parte
  minutos?: number
}

interface Ctx {
  abrir: (p?: Preset) => void
}
const SessaoCtx = createContext<Ctx>({ abrir: () => {} })
export const useRegistrarSessao = () => useContext(SessaoCtx)

const CHIPS = [15, 25, 30, 45, 60, 90]

/** Provedor do botão "Registrar estudo": a folha que soma minutos (e questões) de qualquer tela. */
export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [preset, setPreset] = useState<Preset | null>(null)
  const [aviso, setAviso] = useState<{ texto: string; anterior: EstadoApp } | null>(null)
  const { atualizar } = useEstado()
  const abrir = useCallback((p: Preset = {}) => setPreset(p), [])

  useEffect(() => {
    if (!aviso) return
    const t = window.setTimeout(() => setAviso(null), 6000)
    return () => window.clearTimeout(t)
  }, [aviso])

  return (
    <SessaoCtx.Provider value={useMemo(() => ({ abrir }), [abrir])}>
      {children}
      {preset && (
        <Folha
          preset={preset}
          fechar={() => setPreset(null)}
          salvo={(texto, anterior) => {
            setPreset(null)
            setAviso({ texto, anterior })
          }}
        />
      )}
      {aviso && (
        <div className="toast" role="status">
          <span>✓ {aviso.texto}</span>
          <button
            type="button"
            onClick={() => {
              const a = aviso.anterior
              atualizar(() => a)
              setAviso(null)
            }}
          >
            Desfazer
          </button>
        </div>
      )}
    </SessaoCtx.Provider>
  )
}

function Folha({ preset, fechar, salvo }: { preset: Preset; fechar: () => void; salvo: (texto: string, anterior: EstadoApp) => void }) {
  const { estado, atualizar } = useEstado()
  const linhas = useMemo(() => linhasDoGiro(estado), [estado])
  const primeiraNaFila = linhas.find((l) => l.naFilaDeRevisao) ?? linhas[0]
  const alvoInicial =
    preset.alvo === 'revisao' ? (primeiraNaFila?.materia.id ?? 'erros') : (preset.alvo ?? linhas.find((l) => l.status === 'a-fazer' || l.status === 'andamento')?.materia.id ?? 'erros')
  const [alvo, setAlvo] = useState(alvoInicial)
  const [parte, setParte] = useState<Parte>(preset.alvo === 'revisao' ? 'revisao' : (preset.parte ?? 'nucleo'))
  const [minutos, setMinutos] = useState(preset.minutos && preset.minutos > 0 ? preset.minutos : 30)
  const [comQuestoes, setComQuestoes] = useState(false)
  const [topico, setTopico] = useState('')
  const [resolvidas, setResolvidas] = useState('')
  const [acertos, setAcertos] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const painel = useRef<HTMLDivElement>(null)

  const linha = linhas.find((l) => l.materia.id === alvo)
  const ehErros = alvo === 'erros'
  const temCauda = !!linha?.materia.temCauda
  const parteValida: Parte = !temCauda && parte === 'cauda' ? 'nucleo' : parte
  const sugestoes = useMemo(() => (linha ? sugestoesDeTopico(estado, linha.materia.id) : []), [estado, linha])

  useEffect(() => {
    painel.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar()
    document.addEventListener('keydown', esc)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', esc)
      document.body.style.overflow = antes
    }
  }, [fechar])

  const situacao = (() => {
    if (ehErros) {
      const r = resumoDoGiro(estado, linhas)
      return r.errosMin >= r.errosMeta
        ? `Caderno de erros da semana completo (${r.errosMin} de ${r.errosMeta} min).`
        : `${r.errosMin} de ${r.errosMeta} min de caderno de erros na semana.`
    }
    if (!linha) return null
    const m = linha.metas
    if (parteValida === 'revisao') return `${linha.marcacao.revisao} min de revisão nesta matéria na semana.`
    const feito = parteValida === 'cauda' ? linha.marcacao.cauda : linha.marcacao.nucleo
    const min = temCauda ? (parteValida === 'cauda' ? m.caudaMin : m.nucleoMin) : m.minimo
    const nome = temCauda ? (parteValida === 'cauda' ? 'da cauda' : 'do núcleo') : ''
    return feito >= min
      ? `Já tem ${feito} min${nome ? ' ' + nome : ''}: mínimo da semana alcançado (${min} min).`
      : `Tem ${feito} min${nome ? ' ' + nome : ''}. Faltam ${min - feito} min para o mínimo da semana.`
  })()

  const salvar = () => {
    if (minutos <= 0 && !comQuestoes) {
      setErro('Coloque quantos minutos você estudou.')
      return
    }
    const r = comQuestoes && linha
      ? { data: hojeISO(), materiaId: linha.materia.id, topico, resolvidas: resolvidas === '' ? NaN : Number(resolvidas), acertos: acertos === '' ? NaN : Number(acertos), obs: '' }
      : null
    if (r) {
      const problema = validar(r)
      if (problema) {
        setErro(problema)
        return
      }
    }
    const anterior = estado
    atualizar((e) => {
      let n = e
      if (minutos > 0) n = ehErros ? definirErros(n, (n.giro.errosMin ?? 0) + minutos) : somarMinutos(n, alvo, parteValida, minutos)
      if (r) n = registrar(n, r)
      return n
    })
    const onde = ehErros
      ? 'no caderno de erros'
      : `em ${linha?.materia.nome}${parteValida === 'revisao' ? ' (revisão)' : temCauda ? ` (${parteValida === "cauda" ? "cauda" : "núcleo"})` : ''}`
    const partes = [minutos > 0 ? `${minutos} min ${onde}` : '', r ? `${r.resolvidas} questões no Log` : ''].filter(Boolean)
    salvo(partes.join(' · '), anterior)
  }

  const previa = (() => {
    const rs = Number(resolvidas)
    const ac = Number(acertos)
    return resolvidas !== '' && acertos !== '' && rs > 0 ? Math.min(1, ac / rs) : null
  })()

  return (
    <div className="folha-fundo" onClick={fechar}>
      <div
        className="folha"
        role="dialog"
        aria-modal="true"
        aria-labelledby="folha-titulo"
        tabIndex={-1}
        ref={painel}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="folha-alca" aria-hidden="true" />
        <div className="folha-cabeca">
          <h2 id="folha-titulo">Registrar estudo</h2>
          <button type="button" className="fechar" aria-label="Fechar" onClick={fechar}>
            ×
          </button>
        </div>

        <label className="campo">
          <span>O que você estudou?</span>
          <select
            value={alvo}
            onChange={(e) => {
              setAlvo(e.target.value)
              setErro(null)
            }}
          >
            <option value="erros">✍️ Caderno de erros (todas as matérias)</option>
            <optgroup label="Matérias do giro">
              {linhas.map((l) => (
                <option key={l.materia.id} value={l.materia.id}>
                  {l.materia.nome}
                </option>
              ))}
            </optgroup>
          </select>
        </label>

        {!ehErros && linha && (
          <div className="segmentado" role="radiogroup" aria-label="Tipo de estudo">
            <button type="button" role="radio" aria-checked={parteValida === 'nucleo'} onClick={() => setParte('nucleo')}>
              {temCauda ? 'Questões do núcleo' : 'Questões'}
            </button>
            {temCauda && (
              <button type="button" role="radio" aria-checked={parteValida === 'cauda'} onClick={() => setParte('cauda')}>
                Questões da cauda
              </button>
            )}
            <button type="button" role="radio" aria-checked={parteValida === 'revisao'} onClick={() => setParte('revisao')}>
              Revisão de teoria
            </button>
          </div>
        )}
        {situacao && <p className="discreto folha-situacao">{situacao}</p>}

        <div className="campo">
          <span>Quanto tempo?</span>
          <div className="folha-minutos">
            <div className="passo">
              <button type="button" aria-label="Menos 5 minutos" onClick={() => setMinutos((m) => Math.max(0, m - 5))}>
                −
              </button>
              <output aria-live="polite">
                {minutos}
                <small> min</small>
              </output>
              <button type="button" aria-label="Mais 5 minutos" onClick={() => setMinutos((m) => m + 5)}>
                +
              </button>
            </div>
            <div className="atalhos">
              {CHIPS.map((c) => (
                <button type="button" key={c} className={c === minutos ? 'ativo' : ''} onClick={() => setMinutos(c)}>
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>

        {!ehErros && linha && parteValida !== 'revisao' && (
          <div className="folha-questoes">
            <label className="alternar">
              <input type="checkbox" checked={comQuestoes} onChange={(e) => setComQuestoes(e.target.checked)} />
              <span>
                Também lançar as questões no Log <small className="discreto">(opcional, se não vier da leitura do Tec)</small>
              </span>
            </label>
            {comQuestoes && (
              <>
                <label className="campo">
                  <span>Tópico</span>
                  <input list="folha-topicos" value={topico} onChange={(e) => setTopico(e.target.value)} placeholder={sugestoes[0] ? `Ex.: ${sugestoes[0]}` : 'Opcional'} autoComplete="off" />
                  <datalist id="folha-topicos">
                    {sugestoes.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                </label>
                <div className="linha-campos numeros">
                  <label className="campo">
                    <span>Resolvidas</span>
                    <input type="number" inputMode="numeric" min={1} value={resolvidas} onChange={(e) => { setResolvidas(e.target.value); setErro(null) }} />
                  </label>
                  <label className="campo">
                    <span>Acertos</span>
                    <input type="number" inputMode="numeric" min={0} value={acertos} onChange={(e) => { setAcertos(e.target.value); setErro(null) }} />
                  </label>
                  <div className="campo previa">
                    <span>Acerto</span>
                    <output className="pct grande">{fmtPct(previa)}</output>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button type="button" className="botao largo grande-botao" onClick={salvar}>
          {minutos > 0 ? `Somar ${minutos} min` : 'Lançar questões'}
        </button>
        <p className="discreto folha-rodape">Para corrigir um valor, ajuste os minutos na tela Giro.</p>
      </div>
    </div>
  )
}
