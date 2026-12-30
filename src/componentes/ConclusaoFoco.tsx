import { useMemo, useRef, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { desfazer } from '../dados/sincronia'
import { hojeDoApp } from '../dados/hoje'
import { linhasDoGiro } from '../dominio/giro'
import { concluirFoco, fechamentoDoFoco, frenteDoFoco, validarQuestoes, type QuestoesDoFoco } from '../dominio/focoSessao'
import { fmtPct } from '../dominio/log'
import { MAX_PAREI_EM, pareiEmDe } from '../dominio/pareiEm'
import type { EstadoApp } from '../dominio/tipos'
import { IconeCheck } from './Icones'
import { useAoAbrir } from './useAoAbrir'

export interface DadosConclusao {
  focoId: string
  alvo?: string // id da matéria, 'erros' ou 'revisao'
  parte?: string
  topico?: string
  titulo: string
  tipo: string
  objetivo: string
  estudoMin: number // minutos de estudo no relógio (a pausa não entra)
  pausaMin: number
  metaMin: number
  feitoAntes: number
}

interface Props {
  dados: DadosConclusao
  /** Volta ao relógio sem salvar. */
  voltar: () => void
  /** Confere, no instante de salvar, se esta sessão ainda está aberta neste aparelho (outra aba pode ter concluído). */
  aindaAberta: () => boolean
  salvo: (texto: string, desfazer: (e: EstadoApp) => EstadoApp) => void
}

const num = (v: string) => (v === '' ? undefined : Number(v))

/** Folha de conclusão do modo foco: dois toques salvam o tempo; questões, onde parei e comentário são opcionais. */
export function ConclusaoFoco({ dados, voltar, aindaAberta, salvo }: Props) {
  const { estado, atualizar, lerEstado } = useEstado()
  const hoje = hojeDoApp()
  const linhas = useMemo(() => linhasDoGiro(estado), [estado])
  const ehErros = dados.alvo === 'erros'
  const materiaDoPreset = estado.materias.find((m) => m.id === dados.alvo)?.id
  const [materiaId, setMateriaId] = useState<string>(materiaDoPreset ?? linhas.find((l) => l.naFilaDeRevisao)?.materia.id ?? linhas[0]?.materia.id ?? '')
  const [minutos, setMinutos] = useState(dados.estudoMin)
  const [comQuestoes, setComQuestoes] = useState(false)
  const [resolvidas, setResolvidas] = useState('')
  const [acertos, setAcertos] = useState('')
  const [chutes, setChutes] = useState('')
  const [refeitas, setRefeitas] = useState('')
  const [acertosRefeitas, setAcertosRefeitas] = useState('')
  const [detalhes, setDetalhes] = useState(false)
  const [topico, setTopico] = useState(dados.topico ?? '')
  const [obs, setObs] = useState('')
  const [parei, setParei] = useState<string | null>(null)
  const [agendar, setAgendar] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const jaSalvou = useRef(false) // dois toques em Concluir gravam uma vez só
  const painel = useRef<HTMLDivElement>(null)
  useAoAbrir(painel, voltar, true)

  const frente = frenteDoFoco(dados.alvo, dados.parte)
  const linha = linhas.find((l) => l.materia.id === materiaId)
  const f = fechamentoDoFoco(dados.metaMin, minutos, dados.feitoAntes)
  const nomeOnde = ehErros ? 'caderno de erros' : (linha?.materia.nome ?? dados.titulo)
  const muitoLongo = minutos > Math.max(180, dados.metaMin * 3)
  const erros = (() => {
    const r = num(resolvidas)
    const a = num(acertos)
    return r !== undefined && a !== undefined && a <= r ? r - a : null
  })()
  const acerto = (() => {
    const r = num(resolvidas)
    const a = num(acertos)
    return r && a !== undefined && r > 0 ? Math.min(1, a / r) : null
  })()

  const salvar = () => {
    if (jaSalvou.current) return
    if (!aindaAberta()) {
      setErro('Esta sessão já foi concluída em outra aba ou janela. Nada foi gravado de novo.')
      return
    }
    if (minutos <= 0 && !comQuestoes) {
      setErro('Coloque quantos minutos você estudou.')
      return
    }
    const materia = ehErros ? null : materiaId || null
    if (!ehErros && !materia) {
      setErro('Escolha a matéria.')
      return
    }
    let questoes: QuestoesDoFoco | null = null
    if (comQuestoes && !ehErros) {
      const r = num(resolvidas)
      const a = num(acertos)
      questoes = { resolvidas: r === undefined ? NaN : r, acertos: a === undefined ? NaN : a }
      const re = num(refeitas)
      if (re !== undefined) {
        questoes.refeitas = re
        questoes.acertosRefeitas = num(acertosRefeitas) ?? 0
      }
      const ch = num(chutes)
      if (ch !== undefined) questoes.chutes = ch
      const problema = validarQuestoes(questoes, { data: hoje, materiaId: materia })
      if (problema) {
        setErro(problema)
        return
      }
    }
    jaSalvou.current = true
    const anterior = estado
    atualizar((e) =>
      concluirFoco(e, {
        focoId: dados.focoId,
        data: hoje,
        hoje,
        materiaId: materia,
        frente,
        minutos,
        topico,
        obs,
        questoes,
        parei: parei === null ? undefined : parei,
        agendar,
      }),
    )
    const partes = [
      minutos > 0 ? `${minutos} min em ${nomeOnde}` : '',
      f.resultado === 'parcial' ? `faltam ${f.faltam} min da meta da sessão; o Próximo continua de onde parou` : f.resultado === 'atingido' ? 'meta da sessão cumprida' : '',
      questoes ? `${questoes.resolvidas} questões no Log` : '',
      agendar && !ehErros && frente !== 'revisao' && minutos > 0 ? 'revisões agendadas' : '',
    ].filter(Boolean)
    salvo(partes.join(' · '), desfazer(anterior, lerEstado()))
  }

  return (
    <div className="folha-fundo" onClick={voltar}>
      <div className="folha folha-foco" role="dialog" aria-modal="true" aria-labelledby="folha-titulo" tabIndex={-1} ref={painel} onClick={(e) => e.stopPropagation()}>
        <div className="folha-alca" aria-hidden="true" />
        <div className="folha-cabeca">
          <h2 id="folha-titulo">Concluir estudo</h2>
          <button type="button" className="fechar" aria-label="Voltar ao relógio" onClick={voltar}>
            ×
          </button>
        </div>

        <div className="concluir-resumo">
          <strong>{dados.titulo}</strong>
          <span className="discreto">{dados.tipo}</span>
          <div className={`concluir-resultado ${f.resultado}`} role="status">
            {f.resultado === 'atingido' && (
              <>
                <IconeCheck /> Objetivo atingido
              </>
            )}
            {f.resultado === 'parcial' && <>Parcial: {minutos} de {dados.metaMin} min da meta</>}
            {f.resultado === 'sem-tempo' && <>Sem tempo de estudo</>}
          </div>
          <div className="concluir-tempos">
            <span>
              Estudo <b>{dados.estudoMin} min</b>
            </span>
            <span>
              Pausa <b>{dados.pausaMin} min</b> <small className="discreto">(fora do tempo da matéria)</small>
            </span>
          </div>
          {f.resultado === 'parcial' && <p className="discreto concluir-passo">Dá para parar aqui: o que você fez fica registrado e o Próximo mostra só o que falta ({f.faltam} min).</p>}
          {dados.feitoAntes > 0 && f.resultado !== 'sem-tempo' && (
            <p className="discreto concluir-passo">
              Hoje neste objetivo: {dados.feitoAntes} min antes + {minutos} agora = {f.somaHoje} min.
            </p>
          )}
        </div>

        {!ehErros && !materiaDoPreset && (
          <label className="campo">
            <span>Em qual matéria?</span>
            <select value={materiaId} onChange={(e) => setMateriaId(e.target.value)}>
              {linhas.map((l) => (
                <option key={l.materia.id} value={l.materia.id}>
                  {l.materia.nome}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="campo">
          <span>Tempo de estudo a salvar</span>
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
          </div>
          {muitoLongo && <p className="discreto">Parece muito tempo para esta sessão. Se esqueceu o relógio rodando, ajuste aqui.</p>}
        </div>

        {!ehErros && frente !== 'revisao' && (
          <div className="folha-questoes">
            <label className="alternar">
              <input type="checkbox" checked={comQuestoes} onChange={(e) => setComQuestoes(e.target.checked)} />
              <span>
                Lançar as questões no Log <small className="discreto">(opcional)</small>
              </span>
            </label>
            {comQuestoes && (
              <>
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
                    <span>Erros</span>
                    <output className="pct grande">{erros ?? '—'}</output>
                  </div>
                  <div className="campo previa">
                    <span>Acerto</span>
                    <output className="pct grande">{fmtPct(acerto)}</output>
                  </div>
                </div>
                <div className="linha-campos numeros">
                  <label className="campo">
                    <span>Acertos no chute</span>
                    <input type="number" inputMode="numeric" min={0} value={chutes} onChange={(e) => { setChutes(e.target.value); setErro(null) }} />
                  </label>
                  <label className="campo">
                    <span>Refeitas</span>
                    <input type="number" inputMode="numeric" min={0} value={refeitas} onChange={(e) => { setRefeitas(e.target.value); setErro(null) }} />
                  </label>
                  {refeitas !== '' && Number(refeitas) > 0 && (
                    <label className="campo">
                      <span>Acertos nas refeitas</span>
                      <input type="number" inputMode="numeric" min={0} value={acertosRefeitas} onChange={(e) => { setAcertosRefeitas(e.target.value); setErro(null) }} />
                    </label>
                  )}
                </div>
                <p className="discreto">Vão para o Log que já existe, uma vez só. Quem não informa chute ou refeitas não tem nada suposto.</p>
              </>
            )}
          </div>
        )}

        {!ehErros && frente !== 'revisao' && (
          <label className="alternar folha-agendar">
            <input type="checkbox" checked={agendar} onChange={(e) => setAgendar(e.target.checked)} />
            <span>
              Agendar revisões <small className="discreto">(as datas saem do seu desempenho e da prova)</small>
            </span>
          </label>
        )}

        <div className="folha-detalhes">
          <button type="button" className="folha-detalhes-botao" aria-expanded={detalhes} onClick={() => setDetalhes((v) => !v)}>
            <span>Onde parei e comentário</span>
            <small className="discreto">opcional</small>
          </button>
          {detalhes && (
            <>
              {!ehErros && (
                <label className="campo">
                  <span>Tópico</span>
                  <input value={topico} onChange={(e) => setTopico(e.target.value)} placeholder="Opcional" autoComplete="off" />
                </label>
              )}
              {!ehErros && materiaId && (
                <label className="campo">
                  <span>Parei em</span>
                  <input
                    value={parei ?? pareiEmDe(estado, materiaId)?.texto ?? ''}
                    maxLength={MAX_PAREI_EM}
                    onChange={(e) => setParei(e.target.value)}
                    placeholder="Ex.: cap. 3, art. 54, questão 12"
                    autoComplete="off"
                  />
                </label>
              )}
              <label className="campo">
                <span>Comentário</span>
                <textarea rows={2} value={obs} maxLength={500} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: travei em prazos, rever o art. 54" />
              </label>
            </>
          )}
        </div>

        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button type="button" className="botao largo grande-botao" onClick={salvar}>
          {minutos > 0 ? `Salvar ${minutos} min` : 'Lançar questões'}
        </button>
        <button type="button" className="link-discreto folha-mudar" onClick={voltar}>
          Voltar ao relógio
        </button>
      </div>
    </div>
  )
}
