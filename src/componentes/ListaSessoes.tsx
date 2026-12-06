import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeISO } from '../dominio/datas'
import { fmtMin, NOME_FRENTE } from '../dominio/evolucao'
import { editar as editarLinha, remover as removerLinha, validar } from '../dominio/log'
import { editarSessao, removerSessao } from '../dominio/sessoes'
import type { FrenteSessao, LogQuestao, SessaoEstudo } from '../dominio/tipos'
import { IconeRelogio } from './Icones'
import { ItemEquivalente } from './TopicoTec'

const FRENTES = Object.keys(NOME_FRENTE) as FrenteSessao[]

/** Sessões de estudo tocáveis: um toque abre a correção (matéria, frente, minutos, data, tópico, comentário) ou apaga. */
export function ListaSessoes({ sessoes, mostrarData = false }: { sessoes: SessaoEstudo[]; mostrarData?: boolean }) {
  const { estado, atualizar } = useEstado()
  const [editando, setEditando] = useState<string | null>(null)
  const nome = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const titulo = (s: SessaoEstudo) => (s.materiaId ? (nome.get(s.materiaId) ?? s.materiaId) : 'Caderno de erros')
  return (
    <ul className="sessoes">
      {sessoes.map((s) =>
        editando === s.id ? (
          <EditarSessao
            key={s.id}
            s={s}
            fechar={() => setEditando(null)}
            salvar={(m) => {
              atualizar((e) => editarSessao(e, s.id, m))
              setEditando(null)
            }}
            apagar={() => {
              atualizar((e) => removerSessao(e, s.id))
              setEditando(null)
            }}
          />
        ) : (
          <li key={s.id}>
            <button type="button" className="sessao" onClick={() => setEditando(s.id)} aria-label={`Corrigir sessão de ${titulo(s)}`}>
              <span className={`sessao-ponto ${s.frente}`} aria-hidden="true" />
              <span className="sessao-txt">
                <b>{titulo(s)}</b>
                <small>
                  {mostrarData ? (s.semDia ? 'sem dia · ' : `${s.data.slice(8, 10)}/${s.data.slice(5, 7)} · `) : ''}
                  {NOME_FRENTE[s.frente]}
                  {s.topico ? ` · ${s.topico}` : ''}
                </small>
                {s.topico && s.materiaId && <ItemEquivalente materiaId={s.materiaId} topico={s.topico} />}
                {s.obs && <small className="sessao-obs">“{s.obs}”</small>}
              </span>
              {s.origem === 'foco' && (
                <span className="sessao-foco" title="Cronometrado no modo foco">
                  <IconeRelogio />
                </span>
              )}
              <span className="sessao-min">{fmtMin(s.minutos)}</span>
              {s.giro === 0 && <span className="chip">fora do giro</span>}
              <span className="sessao-editar" aria-hidden="true">
                Editar
              </span>
            </button>
          </li>
        ),
      )}
    </ul>
  )
}

export function EditarSessao({
  s,
  fechar,
  salvar,
  apagar,
}: {
  s: SessaoEstudo
  fechar: () => void
  salvar: (m: Pick<SessaoEstudo, 'minutos' | 'data' | 'topico' | 'obs' | 'materiaId' | 'frente'>) => void
  apagar: () => void
}) {
  const { estado } = useEstado()
  const [minutos, setMinutos] = useState(s.minutos)
  const [data, setData] = useState(s.data)
  const [topico, setTopico] = useState(s.topico)
  const [obs, setObs] = useState(s.obs)
  const [frente, setFrente] = useState<FrenteSessao>(s.frente)
  const [materiaId, setMateriaId] = useState<string>(s.materiaId ?? estado.giro.ordem[0] ?? estado.materias[0]?.id ?? '')
  const [confirmar, setConfirmar] = useState(false)
  const precisaMateria = frente !== 'erros'
  const ok = !!data && minutos > 0 && (!precisaMateria || !!materiaId)
  return (
    <li className="sessao-edicao">
      <strong>Corrigir registro</strong>
      <div className="linha-campos">
        <label className="campo cresce">
          <span>Frente</span>
          <select value={frente} onChange={(e) => setFrente(e.target.value as FrenteSessao)}>
            {FRENTES.map((f) => (
              <option key={f} value={f}>
                {NOME_FRENTE[f]}
              </option>
            ))}
          </select>
        </label>
        {precisaMateria && (
          <label className="campo cresce">
            <span>Matéria</span>
            <select value={materiaId} onChange={(e) => setMateriaId(e.target.value)}>
              {estado.materias.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="linha-campos">
        <div className="campo">
          <span>Minutos</span>
          <div className="passo">
            <button type="button" aria-label="Menos 5 minutos" onClick={() => setMinutos((m) => Math.max(5, m - 5))}>
              −
            </button>
            <output>{minutos}</output>
            <button type="button" aria-label="Mais 5 minutos" onClick={() => setMinutos((m) => m + 5)}>
              +
            </button>
          </div>
        </div>
        <label className="campo">
          <span>Data</span>
          <input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} />
        </label>
      </div>
      {precisaMateria && (
        <label className="campo">
          <span>Tópico</span>
          <input value={topico} onChange={(e) => setTopico(e.target.value)} />
        </label>
      )}
      <label className="campo">
        <span>Comentário</span>
        <textarea rows={2} value={obs} maxLength={500} onChange={(e) => setObs(e.target.value)} />
      </label>
      <p className="discreto" style={{ margin: 0 }}>
        {s.semDia ? 'Este registro veio sem dia: escolha a data certa para ele entrar no dia a dia. ' : ''}
        Mudar matéria, frente, minutos ou data acerta o giro atual sozinho.
      </p>
      <div className="sessao-acoes">
        {confirmar ? (
          <>
            <span>Apagar este registro?</span>
            <button type="button" className="botao secundario pequeno" onClick={() => setConfirmar(false)}>
              Não
            </button>
            <button type="button" className="botao perigo pequeno" onClick={apagar}>
              Apagar
            </button>
          </>
        ) : (
          <>
            <button type="button" className="link-discreto perigo-link" onClick={() => setConfirmar(true)}>
              Apagar
            </button>
            <span style={{ flex: 1 }} />
            <button type="button" className="botao secundario pequeno" onClick={fechar}>
              Cancelar
            </button>
            <button
              type="button"
              className="botao pequeno"
              disabled={!ok}
              onClick={() => salvar({ minutos, data, topico: precisaMateria ? topico : '', obs, frente, materiaId: precisaMateria ? materiaId : null })}
            >
              Salvar
            </button>
          </>
        )}
      </div>
    </li>
  )
}

/** Linhas de questões do Log, tocáveis para corrigir ou apagar. */
export function ListaQuestoes({ linhas, mostrarData = false }: { linhas: LogQuestao[]; mostrarData?: boolean }) {
  const { estado, atualizar } = useEstado()
  const [editando, setEditando] = useState<string | null>(null)
  const nome = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  return (
    <ul className="sessoes">
      {linhas.map((l) =>
        editando === l.id ? (
          <EditarQuestoes
            key={l.id}
            l={l}
            fechar={() => setEditando(null)}
            salvar={(r) => {
              atualizar((e) => editarLinha(e, l.id, r))
              setEditando(null)
            }}
            apagar={() => {
              atualizar((e) => removerLinha(e, l.id))
              setEditando(null)
            }}
          />
        ) : (
          <li key={l.id}>
            <button type="button" className="sessao" onClick={() => setEditando(l.id)} aria-label={`Corrigir questões de ${nome.get(l.materiaId) ?? l.materiaNome ?? ''}`}>
              <span className="sessao-ponto questoes" aria-hidden="true" />
              <span className="sessao-txt">
                <b>{nome.get(l.materiaId) ?? l.materiaNome ?? l.materiaId}</b>
                <small>
                  {mostrarData ? `${l.data.slice(8, 10)}/${l.data.slice(5, 7)} · ` : ''}
                  Questões{l.topico ? ` · ${l.topico}` : ''}
                  {l.obs.startsWith('Tec') ? ' · Tec' : ''}
                </small>
                {l.topico && <ItemEquivalente materiaId={l.materiaId} topico={l.topico} />}
              </span>
              <span className="sessao-min">
                {l.acertos}/{l.resolvidas}
              </span>
              <span className="sessao-editar" aria-hidden="true">
                Editar
              </span>
            </button>
          </li>
        ),
      )}
    </ul>
  )
}

function EditarQuestoes({ l, fechar, salvar, apagar }: { l: LogQuestao; fechar: () => void; salvar: (r: Parameters<typeof validar>[0]) => void; apagar: () => void }) {
  const { estado } = useEstado()
  const [r, setR] = useState({ data: l.data, materiaId: l.materiaId, topico: l.topico, resolvidas: l.resolvidas, acertos: l.acertos, obs: l.obs })
  const [confirmar, setConfirmar] = useState(false)
  const erro = validar(r)
  const num = (v: string) => (v === '' ? 0 : Math.max(0, Math.floor(Number(v)) || 0))
  return (
    <li className="sessao-edicao">
      <strong>Corrigir questões</strong>
      <div className="linha-campos">
        <label className="campo cresce">
          <span>Matéria</span>
          <select value={r.materiaId} onChange={(e) => setR({ ...r, materiaId: e.target.value })}>
            {!estado.materias.some((m) => m.id === r.materiaId) && <option value={r.materiaId}>{l.materiaNome ?? r.materiaId}</option>}
            {estado.materias.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          <span>Data</span>
          <input type="date" value={r.data} max={hojeISO()} onChange={(e) => setR({ ...r, data: e.target.value })} />
        </label>
      </div>
      <label className="campo">
        <span>Tópico</span>
        <input value={r.topico} onChange={(e) => setR({ ...r, topico: e.target.value })} />
      </label>
      <div className="linha-campos">
        <label className="campo">
          <span>Resolvidas</span>
          <input type="number" inputMode="numeric" min={1} value={r.resolvidas} onChange={(e) => setR({ ...r, resolvidas: num(e.target.value) })} />
        </label>
        <label className="campo">
          <span>Acertos</span>
          <input type="number" inputMode="numeric" min={0} value={r.acertos} onChange={(e) => setR({ ...r, acertos: num(e.target.value) })} />
        </label>
      </div>
      {erro && <p className="erro" style={{ margin: 0 }}>{erro}</p>}
      <div className="sessao-acoes">
        {confirmar ? (
          <>
            <span>Apagar estas questões?</span>
            <button type="button" className="botao secundario pequeno" onClick={() => setConfirmar(false)}>
              Não
            </button>
            <button type="button" className="botao perigo pequeno" onClick={apagar}>
              Apagar
            </button>
          </>
        ) : (
          <>
            <button type="button" className="link-discreto perigo-link" onClick={() => setConfirmar(true)}>
              Apagar
            </button>
            <span style={{ flex: 1 }} />
            <button type="button" className="botao secundario pequeno" onClick={fechar}>
              Cancelar
            </button>
            <button type="button" className="botao pequeno" disabled={!!erro} onClick={() => salvar(r)}>
              Salvar
            </button>
          </>
        )}
      </div>
    </li>
  )
}
