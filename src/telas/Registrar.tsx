import { Link } from 'react-router-dom'
import { ItemEquivalente } from '../componentes/TopicoTec'
import { sugestoesDeTopico } from '../dominio/edital'
import { BotaoTec } from '../componentes/BotaoTec'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { IntroTela } from '../componentes/Ajuda'
import { useEstado } from '../dados/Estado'
import { useRegistrarSessao } from '../componentes/RegistrarSessao'
import { ExemploVazio } from '../componentes/ExemploVazio'
import { dataCurta } from '../dominio/datas'
import { hojeDoApp } from '../dados/hoje'
import {
  daSemana,
  doDia,
  editar,
  faixaAcerto,
  fmtPct,
  porDia,
  registrar,
  remover,
  totais,
  validar,
  type Rascunho,
} from '../dominio/log'
import { resumoDoGiro } from '../dominio/giro'
import { SeletorCausa } from '../componentes/CausasErros'
import { marcarCausa } from '../dominio/causasErros'
import type { CausaErro } from '../dominio/tipos'
import { CartaoEtapas } from '../componentes/EtapasCadernos'
import { useLembrado } from '../componentes/lembrarDaTela'

const DIAS_POR_PAGINA = 3

interface Campos {
  data: string
  materiaId: string
  topico: string
  resolvidas: string
  acertos: string
  obs: string
  parte: 'nucleo' | 'cauda'
  /** Opcionais: vazio = não informado. */
  refeitas: string
  acertosRef: string
  chutes: string
  banca: string
  foraDoTec: boolean
}

const paraRascunho = (c: Campos, temCauda: boolean): Rascunho => {
  const { refeitas, acertosRef, chutes, banca, foraDoTec, ...resto } = c
  const informou = refeitas.trim() !== ''
  return {
    ...resto,
    parte: temCauda ? c.parte : undefined,
    resolvidas: c.resolvidas === '' ? NaN : Number(c.resolvidas),
    acertos: c.acertos === '' ? NaN : Number(c.acertos),
    refeitas: informou ? Number(refeitas) : undefined,
    acertosRefeitas: informou ? (Number(refeitas) > 0 ? Number(acertosRef === '' ? 0 : acertosRef) : 0) : undefined,
    chutes: chutes.trim() === '' ? undefined : Number(chutes),
    banca: banca.trim() || undefined,
    foraDoTec: foraDoTec || undefined,
  }
}

export function Registrar() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const meta = estado.parametros.metaAcerto
  const nomes = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])

  // Matérias do giro primeiro, na ordem do ciclo; depois as outras.
  const opcoes = useMemo(() => {
    const doGiro = estado.giro.ordem.map((id) => estado.materias.find((m) => m.id === id)).filter(Boolean)
    const outras = estado.materias.filter((m) => !estado.giro.ordem.includes(m.id))
    return { doGiro, outras }
  }, [estado.giro.ordem, estado.materias])

  const proxima = resumoDoGiro(estado).proxima
  const vazio = (materiaId = proxima?.id ?? opcoes.doGiro[0]?.id ?? ''): Campos => ({
    data: hoje,
    materiaId,
    topico: '',
    resolvidas: '',
    acertos: '',
    obs: '',
    parte: 'nucleo',
    refeitas: '',
    chutes: '',
    banca: '',
    acertosRef: '',
    foraDoTec: false,
  })

  const [campos, setCampos] = useState<Campos>(() => vazio())
  const [causa, setCausa] = useState<CausaErro | ''>('')
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [filtro, setFiltro] = useLembrado('registrar:filtro', '')
  const [paginas, setPaginas] = useState(1)
  const { comDesfazer } = useRegistrarSessao()
  const topicoRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (!aviso) return
    const t = window.setTimeout(() => setAviso(null), 2500)
    return () => window.clearTimeout(t)
  }, [aviso])

  const sugestoes = useMemo(() => sugestoesDeTopico(estado, campos.materiaId), [estado, campos.materiaId])
  const temCauda = estado.materias.find((m) => m.id === campos.materiaId)?.temCauda ?? false
  const rascunho = paraRascunho(campos, temCauda)
  const previa =
    Number.isFinite(rascunho.resolvidas) && rascunho.resolvidas > 0 && Number.isFinite(rascunho.acertos)
      ? Math.min(1, rascunho.acertos / rascunho.resolvidas)
      : null

  const muda = (k: keyof Campos) => (ev: { target: { value: string } }) => {
    setCampos((c) => ({ ...c, [k]: ev.target.value }))
    setErro(null)
  }

  const enviar = (ev: FormEvent) => {
    ev.preventDefault()
    const r = paraRascunho(campos, temCauda)
    const problema = validar(r)
    if (problema) {
      setErro(problema)
      return
    }
    if (editandoId) {
      atualizar((e) => editar(e, editandoId, r))
      setAviso('Alteração salva')
      setEditandoId(null)
      setCampos(vazio(r.materiaId))
    } else {
      const causaDosErros = causa
      atualizar((e) => {
        const n = registrar(e, r)
        const erros = r.resolvidas - r.acertos
        if (!causaDosErros || erros < 1) return n
        return marcarCausa(n, { data: r.data, materiaId: r.materiaId, topico: r.topico, causa: causaDosErros, qtd: erros, logId: n.log[n.log.length - 1].id })
      })
      setCausa('')
      setAviso(`${r.resolvidas} ${r.resolvidas === 1 ? 'questão registrada' : 'questões registradas'}`)
      // Mantém data e matéria para lançar o próximo tópico em seguida.
      setCampos((c) => ({ ...c, topico: '', resolvidas: '', acertos: '', obs: '', refeitas: '', acertosRef: '', chutes: '' }))
      topicoRef.current?.focus()
    }
  }

  const comecarEdicao = (id: string) => {
    const l = estado.log.find((x) => x.id === id)
    if (!l) return
    setEditandoId(id)
    setErro(null)
    setCampos({
      data: l.data,
      materiaId: l.materiaId,
      topico: l.topico,
      resolvidas: String(l.resolvidas),
      acertos: String(l.acertos),
      obs: l.obs,
      parte: l.parte ?? 'nucleo',
      refeitas: l.refeitas === undefined ? '' : String(l.refeitas),
      acertosRef: l.refeitas ? String(l.acertosRefeitas ?? 0) : '',
      chutes: l.chutes === undefined ? '' : String(l.chutes),
      banca: l.banca ?? '',
      foraDoTec: l.foraDoTec ?? false,
    })
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const cancelarEdicao = () => {
    setEditandoId(null)
    setErro(null)
    setCampos(vazio(campos.materiaId))
  }

  const tHoje = totais(doDia(estado.log, hoje))
  const tSemana = totais(daSemana(estado.log, hoje))
  const tTotal = totais(estado.log)

  const filtrado = filtro ? estado.log.filter((l) => l.materiaId === filtro) : estado.log
  const dias = porDia(filtrado)
  const visiveis = dias.slice(0, paginas * DIAS_POR_PAGINA)

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Log de questões</div>
          <h1>Questões</h1>
        </div>
        <BotaoTec />
      </header>
      <IntroTela id="registrar" titulo="Questões resolvidas (Log)">
        <p>Aqui fica cada bloco de questões: matéria, tópico do Tec, quantas resolveu e quantas acertou. É daqui que saem o Painel, o Raio-X e a fila de revisão. A leitura do Tec lança sozinha; use o formulário para o que fez fora dele. Para somar <b>minutos</b> no ciclo, use o botão <b>Registrar</b>.</p>
      </IntroTela>


      <section className="kpis" aria-label="Resumo do Log">
        {[
          { rotulo: 'Hoje', t: tHoje },
          { rotulo: 'Esta semana', t: tSemana },
          { rotulo: 'Total', t: tTotal },
        ].map(({ rotulo, t }) => (
          <div key={rotulo} className="kpi">
            <span className="kpi-rotulo">{rotulo}</span>
            <b>{t.resolvidas}</b>
            <span className={`pct ${t.pct === null ? '' : faixaAcerto(t.pct, meta)}`}>{fmtPct(t.pct)} de acerto</span>
          </div>
        ))}
      </section>

      <CartaoEtapas />

      <div className="grade duas">
        <form ref={formRef} className="cartao formulario" onSubmit={enviar} noValidate>
          <div className="secao-titulo">
            <h2>{editandoId ? 'Editar registro' : 'Lançar questões'}</h2>
            {editandoId && (
              <button type="button" className="botao secundario pequeno" onClick={cancelarEdicao}>
                Cancelar
              </button>
            )}
          </div>

          <div className="linha-campos">
            <label className="campo">
              <span>Data</span>
              <input id="log-data" type="date" value={campos.data} max={hoje} onChange={muda('data')} />
            </label>
            <label className="campo cresce">
              <span>Matéria</span>
              <select id="log-materia" value={campos.materiaId} onChange={muda('materiaId')}>
                <optgroup label="No ciclo">
                  {opcoes.doGiro.map((m) => (
                    <option key={m!.id} value={m!.id}>
                      {m!.nome}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Fora do ciclo">
                  {opcoes.outras.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome}
                    </option>
                  ))}
                </optgroup>
              </select>
            </label>
          </div>

          {temCauda && (
            <label className="campo">
              <span>Caderno</span>
              <select id="log-parte" value={campos.parte} onChange={muda('parte')}>
                <option value="nucleo">Raiz</option>
                <option value="cauda">Ramos</option>
              </select>
            </label>
          )}

          <label className="campo">
            <span>Tópico (nome do filtro do Tec)</span>
            <input
              id="log-topico"
              ref={topicoRef}
              list="log-topicos"
              value={campos.topico}
              onChange={muda('topico')}
              placeholder={sugestoes[0] ? `Ex.: ${sugestoes[0]}` : 'Opcional'}
              autoComplete="off"
            />
            <datalist id="log-topicos">
              {sugestoes.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>

          <div className="linha-campos numeros">
            <label className="campo">
              <span>Resolvidas</span>
              <input
                id="log-resolvidas"
                type="number"
                inputMode="numeric"
                min={1}
                value={campos.resolvidas}
                onChange={muda('resolvidas')}
              />
            </label>
            <label className="campo">
              <span>Acertos</span>
              <input
                id="log-acertos"
                type="number"
                inputMode="numeric"
                min={0}
                value={campos.acertos}
                onChange={muda('acertos')}
              />
            </label>
            <div className="campo previa" aria-live="polite">
              <span>Acerto</span>
              <output className={`pct grande ${previa === null ? '' : faixaAcerto(previa, meta)}`}>
                {fmtPct(previa)}
              </output>
            </div>
          </div>

          {Number.isFinite(rascunho.resolvidas) && Number.isFinite(rascunho.acertos) && rascunho.resolvidas > rascunho.acertos && !editandoId && (
            <SeletorCausa valor={causa} escolher={setCausa} rotulo={`Causa dos ${rascunho.resolvidas - rascunho.acertos} erros (opcional)`} />
          )}

          <details className="refeitas-opcional" open={campos.refeitas !== '' || campos.chutes !== '' || campos.banca !== ''}>
            <summary>Inéditas, chutes e banca (opcional)</summary>
            <div className="linha-campos numeros">
              <label className="campo">
                <span>Refeitas</span>
                <input id="log-refeitas" type="number" inputMode="numeric" min={0} value={campos.refeitas} onChange={muda('refeitas')} placeholder="vazio = não informar" />
              </label>
              {Number(campos.refeitas) > 0 && (
                <label className="campo">
                  <span>Acertos nas refeitas</span>
                  <input id="log-acertos-refeitas" type="number" inputMode="numeric" min={0} value={campos.acertosRef} onChange={muda('acertosRef')} />
                </label>
              )}
              <button type="button" className="botao secundario" onClick={() => setCampos((c) => ({ ...c, refeitas: '0', acertosRef: '' }))}>
                Todas inéditas
              </button>
            </div>
            <div className="linha-campos numeros">
              <label className="campo">
                <span>Acertos que foram chute</span>
                <input id="log-chutes" type="number" inputMode="numeric" min={0} value={campos.chutes} onChange={muda('chutes')} placeholder="vazio = não informar" />
              </label>
              <label className="campo">
                <span>Banca</span>
                <input id="log-banca" value={campos.banca} onChange={muda('banca')} placeholder="Ex.: FCC, Cebraspe" list="bancas-do-log" />
              </label>
              <datalist id="bancas-do-log">
                {[...new Set([...estado.provas.map((p) => p.banca), ...estado.log.map((l) => l.banca ?? '')].map((b) => b.trim()).filter(Boolean))].map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
            <button
              type="button"
              className={`check${campos.foraDoTec ? ' feito' : ''}`}
              aria-pressed={campos.foraDoTec}
              onClick={() => setCampos((c) => ({ ...c, foraDoTec: !c.foraDoTec }))}
            >
              <span className="caixa">{campos.foraDoTec ? '✓' : ''}</span> Feito fora do Tec (a leitura do Tec não desconta estas questões)
            </button>
            <p className="discreto">Serve para separar o acerto em questões novas do acerto em refeitas, descontar o que foi chute do domínio e comparar a evolução por banca. Sem preencher, o app não supõe nada.</p>
          </details>

          <label className="campo">
            <span>Observações</span>
            <input id="log-obs" value={campos.obs} onChange={muda('obs')} placeholder="Banca, simulado, revisão…" />
          </label>

          {erro && (
            <p className="erro" role="alert">
              {erro}
            </p>
          )}
          <div className="acoes-form">
            <button type="submit" className="botao">
              {editandoId ? 'Salvar alteração' : 'Lançar no Log'}
            </button>
            {aviso && (
              <span className="aviso-ok" role="status">
                ✓ {aviso}
              </span>
            )}
          </div>
        </form>

        <section className="cartao">
          <div className="secao-titulo">
            <h2>Já lançadas</h2>
            <select
              id="log-filtro"
              className="filtro"
              value={filtro}
              onChange={(e) => {
                setFiltro(e.target.value)
                setPaginas(1)
              }}
              aria-label="Filtrar por matéria"
            >
              <option value="">Todas as matérias</option>
              {estado.materias
                .filter((m) => estado.log.some((l) => l.materiaId === m.id))
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nome}
                  </option>
                ))}
            </select>
          </div>

          {visiveis.length === 0 && (
            <>
              <p className="vazio">Nenhuma questão lançada ainda. Use o formulário ao lado ou rode a leitura do Tec.</p>
              <ExemploVazio
                linhas={[
                  { nome: 'Atos administrativos', detalhe: 'Direito Administrativo', valor: '18/24 · 75%' },
                  { nome: 'Crase', detalhe: 'Português', valor: '9/12 · 75%' },
                ]}
              />
            </>
          )}
          <div className="dias">
            {visiveis.map((d) => (
              <div key={d.data} className="dia">
                <div className="dia-cabeca">
                  <strong>{d.data === hoje ? 'Hoje' : dataCurta(d.data)}</strong>
                  <span className="discreto">
                    {d.totais.resolvidas} questões ·{' '}
                    <span className={`pct ${faixaAcerto(d.totais.pct ?? 0, meta)}`}>{fmtPct(d.totais.pct)}</span>
                  </span>
                </div>
                <ul className="registros">
                  {d.linhas.map((l) => {
                    const pct = l.acertos / l.resolvidas
                    return (
                      <li key={l.id} className={editandoId === l.id ? 'editando' : ''}>
                        <button className="registro" onClick={() => comecarEdicao(l.id)} aria-label={`Editar ${l.topico || nomes.get(l.materiaId)}`}>
                          <span className="registro-texto">
                            <span className="registro-topico">{l.topico || 'Sem tópico'}</span>
                            {l.topico && <ItemEquivalente materiaId={l.materiaId} topico={l.topico} />}
                            <span className="discreto">
                              {nomes.get(l.materiaId) ?? l.materiaId}
                              {l.obs ? ` · ${l.obs}` : ''}
                            </span>
                          </span>
                          <span className="registro-num">
                            {l.acertos}/{l.resolvidas}
                          </span>
                          <span className={`pct ${faixaAcerto(pct, meta)}`}>{fmtPct(pct)}</span>
                        </button>
                        <button
                          className="apagar"
                          aria-label="Apagar registro"
                          onClick={() => {
                            if (editandoId === l.id) cancelarEdicao()
                            comDesfazer('Registro apagado', (e) => remover(e, l.id))
                          }}
                        >
                          ×
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
          {dias.length > visiveis.length && (
            <button className="botao secundario largo" onClick={() => setPaginas((p) => p + 1)}>
              Mostrar dias anteriores ({dias.length - visiveis.length})
            </button>
          )}
        </section>
      </div>

      <p className="discreto zerar-link">
        Lançou questões por engano? <Link to="/conta#zerar-questoes">Zerar questões fica na Conta</Link>.
      </p>
    </>
  )
}
