import { useEffect, useRef, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import {
  alterarProgresso,
  cadernosComEtapas,
  ETAPA_PADRAO,
  etapaSemTotal,
  etapasDoCaderno,
  marcoPendente,
  nomeDaParte,
  partesDaMateria,
  PORTE_MARCO,
  recompensaDoMarco,
  registrarMarcosVistos,
  resgatarMarco,
  type EtapasDoCaderno,
} from '../dominio/marcos'
import { fmtPct } from '../dominio/log'
import type { Materia, ParteCaderno } from '../dominio/tipos'
import { useAoAbrir } from './useAoAbrir'

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Barra do caderno com os quatro marcos (25, 50, 75 e 100%). */
export function BarraMarcos({ c, mini }: { c: EtapasDoCaderno; mini?: boolean }) {
  return (
    <div className={`marcos-barra${mini ? ' mini' : ''}`} role="img" aria-label={`${c.feitas} de ${c.total} questões, ${Math.round(c.pct * 100)}%`}>
      <div className="marcos-trilho">
        <i style={{ width: `${Math.min(100, c.pct * 100)}%` }} />
      </div>
      {c.marcos.map((m) => (
        <span key={m.pct} className={`marcos-pino${m.alcancado ? ' feito' : ''}`} style={{ left: `${m.pct}%` }}>
          <b aria-hidden="true">{m.alcancado ? '✓' : m.pct === 100 ? '★' : ''}</b>
          {!mini && <small>{m.questoes}</small>}
        </span>
      ))}
    </div>
  )
}

/** "Etapa 3 de 10: faltam 12 questões", na fila do Hoje. Sem total informado, não aparece. */
export function EtapaDoItem({ materiaId, parte }: { materiaId: string | null | undefined; parte: ParteCaderno }) {
  const { estado } = useEstado()
  const m = estado.materias.find((x) => x.id === materiaId)
  const pt = m ? (m.temCauda ? parte : 'nucleo') : 'nucleo'
  const c = m ? etapasDoCaderno(m, pt, estado.log) : null
  if (m && !c) {
    const s = etapaSemTotal(m, pt, estado.log)
    if (!s) return null
    return (
      <div className="etapa-item">
        <p>
          <b>Etapa {s.etapaAtual}</b>: faltam {plural(s.faltamNaEtapa, 'questão', 'questões')}
        </p>
        <div className="etapa-barra" aria-hidden="true">
          <i style={{ width: `${(s.feitasNaEtapa / s.tamanho) * 100}%` }} />
        </div>
        <small className="discreto">Informe o total do caderno na tela Matérias para ver os marcos.</small>
      </div>
    )
  }
  if (!c) return null
  if (c.concluido) return <p className="etapa-item feita">Caderno concluído: {c.total} questões. Parabéns!</p>
  const prox = c.proximo
  return (
    <div className="etapa-item">
      <p>
        <b>
          Etapa {c.etapaAtual} de {c.nEtapas}
        </b>
        : faltam {plural(c.faltamNaEtapa, 'questão', 'questões')}
      </p>
      <div className="etapa-barra" aria-hidden="true">
        <i style={{ width: `${(c.feitasNaEtapa / c.tamanhoDaEtapaAtual) * 100}%` }} />
      </div>
      <BarraMarcos c={c} mini />
      {prox && (
        <small className="discreto">
          Marco de {prox.pct}%: faltam {prox.questoes - c.feitas} · {prox.recompensa}
        </small>
      )}
    </div>
  )
}

/** Tela Ciclo: uma linha compacta por caderno da matéria, com a etapa, o avanço e o próximo marco. */
export function EtapasDaMateria({ m }: { m: Materia }) {
  const { estado } = useEstado()
  const lista = cadernosComEtapas(m, estado.log)
  if (!lista.length) return null
  return (
    <div className="etapas-materia">
      {lista.map((c) => (
        <div key={c.parte} className="etapas-linha">
          <span className="etapas-nome">{m.temCauda ? nomeDaParte(m, c.parte) : 'Caderno'}</span>
          <span className="etapas-texto">
            {c.concluido ? (
              <b>Concluído</b>
            ) : (
              <>
                <b>
                  Etapa {c.etapaAtual}/{c.nEtapas}
                </b>{' '}
                · {c.feitas}/{c.total}
                {c.proximo && <> · marco {c.proximo.pct}% em {c.proximo.questoes - c.feitas}</>}
              </>
            )}
          </span>
          <BarraMarcos c={c} mini />
        </div>
      ))}
    </div>
  )
}

/** Campos do total, da etapa e das recompensas de um caderno. */
function Editor({ m, parte, fechar }: { m: Materia; parte: ParteCaderno; fechar: () => void }) {
  const { atualizar } = useEstado()
  const p = m.progresso?.[parte]
  const [total, setTotal] = useState(p?.total ? String(p.total) : '')
  const [etapa, setEtapa] = useState(String(p?.etapa ?? ETAPA_PADRAO))
  const [rec, setRec] = useState<string[]>([0, 1, 2, 3].map((i) => p?.recompensas?.[i] ?? ''))
  const salvar = () => {
    atualizar((e) => alterarProgresso(e, m.id, parte, { total: Number(total) || null, etapa: Number(etapa) === ETAPA_PADRAO ? null : Number(etapa) || null, recompensas: rec }))
    fechar()
  }
  const n = Number(total)
  const t = Number(etapa)
  return (
    <div className="etapas-editor">
      <div className="linha-campos">
        <label className="campo">
          <span>Total de questões do caderno</span>
          <input type="number" inputMode="numeric" min={1} value={total} onChange={(ev) => setTotal(ev.target.value)} placeholder="Ex.: 300" />
        </label>
        <label className="campo">
          <span>Questões por etapa</span>
          <input type="number" inputMode="numeric" min={5} value={etapa} onChange={(ev) => setEtapa(ev.target.value)} />
        </label>
      </div>
      <div className="etapas-atalhos">
        {[20, 30, 40].map((v) => (
          <button key={v} type="button" className={`botao pequeno ${t === v ? '' : 'secundario'}`} onClick={() => setEtapa(String(v))}>
            {v}
          </button>
        ))}
      </div>
      {n >= 1 && t >= 1 && (
        <p className="discreto">
          {n} questões viram {Math.ceil(n / t)} etapas de {t}.
        </p>
      )}
      <fieldset className="etapas-recompensas">
        <legend>Recompensa de cada marco (vazio usa a sugerida)</legend>
        {[25, 50, 75, 100].map((pct, i) => (
          <label key={pct} className="campo">
            <span>
              {pct}% · {PORTE_MARCO[i].toLowerCase()}
            </span>
            <input
              value={rec[i]}
              placeholder={i === 3 ? 'Escolha a sua antes de começar' : recompensaDoMarco(undefined, i)}
              onChange={(ev) => setRec((r) => r.map((x, j) => (j === i ? ev.target.value : x)))}
            />
          </label>
        ))}
      </fieldset>
      <div className="etapas-acoes">
        <button type="button" className="botao" onClick={salvar}>
          Salvar
        </button>
        <button type="button" className="botao secundario" onClick={fechar}>
          Cancelar
        </button>
      </div>
    </div>
  )
}

function Caderno({ m, parte }: { m: Materia; parte: ParteCaderno }) {
  const { estado, atualizar } = useEstado()
  const [editando, setEditando] = useState(false)
  const c = etapasDoCaderno(m, parte, estado.log)
  const sem = c ? null : etapaSemTotal(m, parte, estado.log)
  const nome = `${m.nome}${m.temCauda ? ` · ${nomeDaParte(m, parte)}` : ''}`
  if (editando) {
    return (
      <div className="etapas-caderno">
        <h3>{nome}</h3>
        <Editor m={m} parte={parte} fechar={() => setEditando(false)} />
      </div>
    )
  }
  if (!c) {
    return (
      <div className="etapas-caderno vazio">
        <div className="etapas-cab">
          <h3>{nome}</h3>
          <button type="button" className="botao secundario pequeno" onClick={() => setEditando(true)}>
            Informar o total
          </button>
        </div>
        {sem && sem.feitas > 0 && (
          <p className="discreto etapas-resumo">
            Etapa {sem.etapaAtual}: faltam {plural(sem.faltamNaEtapa, 'questão', 'questões')}. Com o total, aparecem os marcos.
          </p>
        )}
      </div>
    )
  }
  const pendentes = c.marcos.filter((x) => x.batido && !x.batido.resgatado)
  return (
    <div className="etapas-caderno">
      <div className="etapas-cab">
        <h3>{nome}</h3>
        <span className={`selo ${c.concluido ? 'bem' : 'neutro'}`}>{c.concluido ? 'Concluído' : `Etapa ${c.etapaAtual} de ${c.nEtapas}`}</span>
      </div>
      <BarraMarcos c={c} />
      <p className="discreto etapas-resumo">
        {c.feitas} de {c.total} questões
        {c.feitas > 0 && ` · ${fmtPct(c.acertos / c.feitas)} de acerto`}
        {c.proximo && ` · próximo marco em ${plural(c.proximo.questoes - c.feitas, 'questão', 'questões')}`}
      </p>
      {c.nEtapas <= 24 && (
        <ol className="etapas-lista" aria-label="Etapas">
          {Array.from({ length: c.nEtapas }, (_, i) => {
            const n = i + 1
            const estado2 = c.concluido || n < c.etapaAtual ? 'feita' : n === c.etapaAtual ? 'atual' : ''
            return (
              <li key={n} className={estado2} aria-current={estado2 === 'atual' ? 'step' : undefined}>
                {estado2 === 'feita' ? `${n} ✓` : n}
              </li>
            )
          })}
        </ol>
      )}
      <ul className="etapas-recomp">
        {c.marcos.map((x, i) => (
          <li key={x.pct} className={x.alcancado ? 'feito' : ''}>
            <span>
              <b>{x.pct}%</b> · {x.recompensa}
              {i === 3 && !m.progresso?.[parte]?.recompensas?.[3]?.trim() && <small className="discreto"> (escolha a sua)</small>}
            </span>
            {x.batido?.resgatado ? (
              <span className="selo bem">Resgatada</span>
            ) : x.batido ? (
              <button type="button" className="botao pequeno" onClick={() => atualizar((e) => resgatarMarco(e, m.id, parte, x.pct))}>
                Resgatar
              </button>
            ) : (
              <span className="discreto">{x.alcancado ? 'Batido' : `faltam ${x.questoes - c.feitas}`}</span>
            )}
          </li>
        ))}
      </ul>
      {pendentes.length > 0 && <p className="discreto">Marque “Resgatar” depois de aproveitar a recompensa.</p>}
      <button type="button" className="link-discreto" onClick={() => setEditando(true)}>
        Mudar total, etapa ou recompensas
      </button>
    </div>
  )
}

/** Tela Questões: etapas e marcos de cada caderno das matérias do ciclo. */
export function CartaoEtapas() {
  const { estado } = useEstado()
  const ordem = new Map(estado.giro.ordem.map((id, i) => [id, i]))
  const materias = estado.materias.filter((m) => m.entraNoGiro).sort((a, b) => (ordem.get(a.id) ?? 999) - (ordem.get(b.id) ?? 999))
  const [aberto, setAberto] = useState(false)
  if (!materias.length) return null
  const comEtapas = materias.reduce((s, m) => s + cadernosComEtapas(m, estado.log).length, 0)
  const todos = materias.reduce((s, m) => s + partesDaMateria(m).length, 0)
  const ativos = materias.flatMap((m) => cadernosComEtapas(m, estado.log).map((c) => ({ m, c })))
  const emAndamento = ativos.filter((x) => !x.c.concluido)
  const lista = aberto ? materias.flatMap((m) => partesDaMateria(m).map((p) => ({ m, p }))) : emAndamento.map((x) => ({ m: x.m, p: x.c.parte }))
  return (
    <section className="cartao etapas-cartao" id="etapas" aria-label="Etapas e marcos dos cadernos">
      <div className="secao-titulo">
        <h2>Etapas e marcos</h2>
        <button type="button" className="botao secundario pequeno" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
          {aberto ? 'Só os em andamento' : 'Todos os cadernos'}
        </button>
      </div>
      <p className="discreto">
        Cada caderno vira etapas curtas e quatro marcos (25, 50, 75 e 100%) com recompensa. O avanço sai das questões que você registra; a leitura do Tec acerta o
        número. {comEtapas}/{todos} cadernos com total informado.
      </p>
      {lista.length === 0 ? (
        <p className="discreto">
          {comEtapas ? 'Todos os cadernos com total foram concluídos.' : 'Informe o total de questões de um caderno para ver as etapas. Toque em “Todos os cadernos”.'}
        </p>
      ) : (
        <div className="etapas-lista-cadernos">
          {lista.map(({ m, p }) => (
            <Caderno key={`${m.id}-${p}`} m={m} parte={p} />
          ))}
        </div>
      )}
    </section>
  )
}

const dosPorcentos = (v: number | null) => (v === null ? null : fmtPct(v))

/** Aviso ao bater um marco: mostra a recompensa e o acerto do trecho. Fecha no X. */
export function AvisoMarco() {
  const { estado, atualizar } = useEstado()
  const p = marcoPendente(estado)
  // Esconde o aviso na hora, sem esperar a gravação voltar.
  const chave = p ? `${p.materia.id}|${p.parte}|${p.pcts.join(',')}` : ''
  const [escondido, setEscondido] = useState('')
  useEffect(() => {
    if (!chave) setEscondido('')
  }, [chave])
  if (!p || chave === escondido) return null
  const fechar = (resgatou: boolean) => {
    setEscondido(chave)
    atualizar((e) => registrarMarcosVistos(e, p, resgatou, hojeDoApp()))
  }
  return <FolhaMarco p={p} fechar={fechar} />
}

function FolhaMarco({ p, fechar }: { p: NonNullable<ReturnType<typeof marcoPendente>>; fechar: (resgatou: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useAoAbrir(ref, () => fechar(false), true)
  const pct = p.pcts[p.pcts.length - 1]
  const total = p.materia.progresso?.[p.parte]?.total ?? 0
  const questoes = Math.ceil((total * pct) / 100)
  const nome = `${p.materia.nome}${p.materia.temCauda ? ` · ${nomeDaParte(p.materia, p.parte)}` : ''}`
  const final = pct === 100
  const trecho = dosPorcentos(p.acertoTrecho)
  const antes = dosPorcentos(p.acertoAnterior)
  return (
    <div className="folha-fundo centro">
      <div className="folha marco-aviso" role="dialog" aria-modal="true" aria-labelledby="marco-titulo" tabIndex={-1} ref={ref}>
        <div className="folha-cabeca">
          <div>
            <div className="discreto">{nome}</div>
            <h2 id="marco-titulo">{final ? 'Caderno concluído' : `Marco de ${pct}% do caderno`}</h2>
          </div>
          <button type="button" className="fechar" aria-label="Fechar" onClick={() => fechar(false)}>
            ×
          </button>
        </div>
        <p className="marco-numero">
          <b>{questoes}</b> questões
        </p>
        <p className="discreto marco-frase">{final ? 'Você terminou o caderno inteiro.' : pct === 50 ? 'Metade do caminho.' : pct === 25 ? 'Primeiro quarto feito.' : 'Falta pouco para terminar.'}</p>
        {trecho && (
          <div className="marco-trecho">
            {antes ? (
              <>
                <span>
                  <small>Trecho anterior</small>
                  <b>{antes}</b>
                </span>
                <span aria-hidden="true">→</span>
              </>
            ) : null}
            <span>
              <small>Este trecho</small>
              <b>{trecho}</b>
            </span>
          </div>
        )}
        <div className="marco-recompensa">
          <small className="discreto">Sua recompensa</small>
          <b>{p.recompensa}</b>
        </div>
        <div className="etapas-acoes">
          <button type="button" className="botao" onClick={() => fechar(true)}>
            Resgatar
          </button>
          <button type="button" className="botao secundario" onClick={() => fechar(false)}>
            Guardar para depois
          </button>
        </div>
      </div>
    </div>
  )
}
