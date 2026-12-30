import { useMemo, useRef, useState } from 'react'
import { IntroTela } from '../componentes/Ajuda'
import { Recolhivel } from '../componentes/Recolhivel'
import { Numero } from '../componentes/CamposMateria'
import { LinhaDeMaterial, NovoMaterial } from '../componentes/MateriaisDoAssunto'
import { useEstado } from '../dados/Estado'
import { usePerfil } from '../dados/perfil'
import { hojeDoApp } from '../dados/hoje'
import { FAMILIAS, type FamiliaMetodo } from '../dominio/aprendizado/metodos'
import { hipoteseDeFabrica } from '../dominio/aprendizado/escolha'
import {
  ESTADOS_PREFERENCIA,
  PERGUNTAS,
  PRESETS,
  adicionarMetodo,
  adequacaoDaPessoa,
  definirAdequacao,
  aplicarAjustesDasRespostas,
  aplicarPreset,
  aplicarSugestoes,
  arquivarMetodo,
  ajustarMetodo,
  definirExperimentacao,
  definirLimiteTeoria,
  definirPreferencia,
  definirTempoPadrao,
  estadoDoMetodo,
  exportarPreferencias,
  importarPreferencias,
  lerPreferencias,
  metodoPorId,
  metodosPorFamilia,
  preverPreset,
  redefinirQuestionario,
  responder,
  sugestaoMarcadaPorPadrao,
  sugestoesDoQuestionario,
  todosOsMetodos,
  type ArquivoDePreferencias,
  type EstadoPreferencia,
  type PerguntaQuestionario,
  type RespostaQuestionario,
} from '../dominio/aprendizado/perfil'

const nomeDoEstado = (e: EstadoPreferencia) => ESTADOS_PREFERENCIA.find((x) => x.id === e)?.nome ?? e

function baixarJson(nome: string, dados: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  URL.revokeObjectURL(url)
}

function Pergunta({ q }: { q: PerguntaQuestionario }) {
  const { perfil, alterar } = usePerfil()
  const { estado } = useEstado()
  const r = perfil.respostas[q.id]
  const grava = (nova: RespostaQuestionario | null) => alterar((p, agora) => responder(p, q.id, nova, agora))
  const limpa = (x: RespostaQuestionario): RespostaQuestionario | null => (x.opcoes.length || x.outro || x.nenhuma || x.naoSei || x.materias?.length ? x : null)
  const alterna = (id: string) => {
    const atual = r?.opcoes ?? []
    const opcoes = atual.includes(id) ? atual.filter((x) => x !== id) : q.efeito === 'limite-teoria' ? [id] : [...atual, id]
    grava(limpa({ ...r, opcoes, nenhuma: false, naoSei: false }))
  }
  return (
    <fieldset className="pergunta-perfil">
      <legend>{q.texto}</legend>
      <div className="atalhos-selos" role="group" aria-label="Respostas">
        {q.opcoes.map((o) => {
          const marcado = !!r?.opcoes.includes(o.id)
          return (
            <button key={o.id} type="button" className={`chip${marcado ? ' primaria' : ''}`} aria-pressed={marcado} onClick={() => alterna(o.id)}>
              {o.rotulo}
            </button>
          )
        })}
        <button type="button" className={`chip${r?.nenhuma ? ' primaria' : ''}`} aria-pressed={!!r?.nenhuma} onClick={() => grava(r?.nenhuma ? null : { opcoes: [], nenhuma: true })}>
          Nenhuma
        </button>
        <button type="button" className={`chip${r?.naoSei ? ' primaria' : ''}`} aria-pressed={!!r?.naoSei} onClick={() => grava(r?.naoSei ? null : { opcoes: [], naoSei: true })}>
          Não sei
        </button>
      </div>
      {q.porMateria && (
        <div className="atalhos-selos" role="group" aria-label="Matérias">
          {estado.materias.map((m) => {
            const marcado = !!r?.materias?.includes(m.id)
            return (
              <button key={m.id} type="button" className={`chip${marcado ? ' acento' : ''}`} aria-pressed={marcado} onClick={() => grava(limpa({ ...(r ?? { opcoes: [] }), materias: marcado ? (r?.materias ?? []).filter((x) => x !== m.id) : [...(r?.materias ?? []), m.id] }))}>
                {m.nome}
              </button>
            )
          })}
        </div>
      )}
      <label className="campo">
        <span>Outro (opcional)</span>
        <input type="text" value={r?.outro ?? ''} placeholder="Escreva se não estiver na lista" onChange={(ev) => grava(limpa({ ...(r ?? { opcoes: [] }), outro: ev.target.value || undefined }))} />
      </label>
    </fieldset>
  )
}

function Questionario() {
  const { perfil, alterar } = usePerfil()
  const sugestoes = useMemo(() => sugestoesDoQuestionario(perfil), [perfil])
  const [escolhidas, setEscolhidas] = useState<Record<string, boolean>>({})
  const marcada = (chave: string, padrao: boolean) => escolhidas[chave] ?? padrao
  const respondeu = Object.keys(perfil.respostas).length
  return (
    <div>
      <p className="discreto">Opcional. Pule o que quiser: o app funciona com o perfil neutro. As respostas só geram sugestões; nada muda até você confirmar.</p>
      {PERGUNTAS.map((q) => (
        <Pergunta key={q.id} q={q} />
      ))}
      {respondeu > 0 && (
        <div className="cartao" style={{ marginTop: 12 }}>
          <h3>Sugestões a partir das suas respostas</h3>
          {sugestoes.length === 0 ? (
            <p className="discreto">Suas respostas não geraram nenhuma sugestão de método.</p>
          ) : (
            <ul className="lista-sem-marcador">
              {sugestoes.map((s) => {
                const m = metodoPorId(perfil, s.metodoId)
                return (
                  <li key={s.chave}>
                    <label className="check-linha">
                      <input type="checkbox" checked={marcada(s.chave, sugestaoMarcadaPorPadrao(s))} onChange={(ev) => setEscolhidas((x) => ({ ...x, [s.chave]: ev.target.checked }))} />
                      <span>
                        <b>{m?.nome ?? s.metodoId}</b>: {nomeDoEstado(s.estado).toLowerCase()}
                        {s.escopo.tipo === 'materia' ? ' (só nesta matéria)' : ''}
                        {s.conflito && <span className="chip perigo-suave">respostas em conflito</span>}
                        {s.jaDefinido && <span className="chip">hoje está como: {nomeDoEstado(s.jaDefinido).toLowerCase()}</span>}
                        <br />
                        <span className="discreto">{s.porque.join(' · ')}</span>
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              className="botao pequeno"
              onClick={() => {
                const aplicar = sugestoes.filter((s) => marcada(s.chave, sugestaoMarcadaPorPadrao(s)))
                alterar((p, agora) => aplicarAjustesDasRespostas(aplicarSugestoes(p, aplicar, agora), agora))
                setEscolhidas({})
              }}
            >
              Aplicar as marcadas
            </button>
            <button className="botao secundario pequeno" onClick={() => alterar((p, agora) => redefinirQuestionario(p, agora))}>
              Apagar as respostas
            </button>
          </div>
          <p className="discreto">Apagar as respostas não desfaz o que você já confirmou: ajuste direto no catálogo abaixo.</p>
        </div>
      )}
    </div>
  )
}

function LinhaDoMetodo({ id }: { id: string }) {
  const { perfil, alterar } = usePerfil()
  const m = metodoPorId(perfil, id)
  const [editando, setEditando] = useState(false)
  if (!m) return null
  const atual = estadoDoMetodo(perfil, id).estado
  return (
    <li className={`metodo-linha${m.arquivado ? ' arquivado' : ''}`}>
      <div className="metodo-topo">
        <span>
          <b>{m.nome}</b>
          {m.personalizado && <span className="chip">meu</span>}
          {m.arquivado && <span className="chip">arquivado</span>}
          <br />
          <span className="discreto">
            {m.sugMin} min por sessão{m.estrategia ? ' · estratégia de agendamento' : ''}
          </span>
        </span>
        <label className="campo metodo-estado">
          <span className="sr-only">Preferência para {m.nome}</span>
          <select value={atual} onChange={(ev) => alterar((p, agora) => definirPreferencia(p, id, ev.target.value as EstadoPreferencia, agora))}>
            {ESTADOS_PREFERENCIA.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
        </label>
        <button className="botao secundario pequeno" aria-expanded={editando} onClick={() => setEditando((v) => !v)}>
          Editar
        </button>
      </div>
      {editando && (
        <div className="metodo-edicao">
          <p className="discreto">{m.descricao}</p>
          <label className="campo">
            <span>Nome</span>
            <input type="text" defaultValue={m.nome} onBlur={(ev) => alterar((p, agora) => ajustarMetodo(p, id, { nome: ev.target.value.trim() === m.nome ? undefined : ev.target.value.trim() }, agora))} />
          </label>
          <div className="linha-campos">
            <Numero rotulo="Mínimo" valor={m.minMin} min={1} max={240} onValor={(v) => alterar((p, agora) => ajustarMetodo(p, id, { minMin: v }, agora))} sufixo="min" />
            <Numero rotulo="Sugerido" valor={m.sugMin} min={1} max={240} onValor={(v) => alterar((p, agora) => ajustarMetodo(p, id, { sugMin: v }, agora))} sufixo="min" />
          </div>
          <button className="botao secundario pequeno" onClick={() => alterar((p, agora) => arquivarMetodo(p, id, !m.arquivado, agora))}>
            {m.arquivado ? 'Desarquivar' : 'Arquivar (o histórico fica)'}
          </button>
        </div>
      )}
    </li>
  )
}

function Adequacao() {
  const { perfil, alterar } = usePerfil()
  const { estado } = useEstado()
  const [materia, setMateria] = useState(estado.materias[0]?.id ?? '')
  const nome = estado.materias.find((m) => m.id === materia)?.nome ?? ''
  const propria = adequacaoDaPessoa(perfil, materia)
  const fabrica = hipoteseDeFabrica(nome)
  const familias = FAMILIAS.filter((f) => f.id !== 'personalizada')
  const marcadas = new Set(propria ?? [])
  const alternar = (id: FamiliaMetodo) => {
    const prox = new Set(marcadas)
    if (prox.has(id)) prox.delete(id)
    else prox.add(id)
    alterar((p, agora) => definirAdequacao(p, materia, [...prox], agora))
  }
  const comPalpite = Object.keys(perfil.adequacao ?? {}).length
  return (
    <div>
      <p className="discreto">
        Quais tipos de método combinam com cada matéria, segundo você. Isso só desempata entre métodos que já cabem no seu perfil: não libera um método bloqueado. Sem palpite seu, o app usa uma hipótese inicial (quando há) e a troca pelo que você medir.
      </p>
      <label className="campo">
        <span>Matéria</span>
        <select value={materia} onChange={(ev) => setMateria(ev.target.value)}>
          {estado.materias.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
              {perfil.adequacao?.[m.id] ? ' •' : ''}
            </option>
          ))}
        </select>
      </label>
      <p className="discreto">
        {propria ? (propria.length ? 'Seu palpite para esta matéria:' : 'Seu palpite: nenhum tipo em especial.') : fabrica ? fabrica.texto : 'Sem hipótese inicial para esta matéria.'}
      </p>
      <ul className="lista-sem-marcador">
        {familias.map((f) => (
          <li key={f.id}>
            <label className="check-linha">
              <input type="checkbox" checked={marcadas.has(f.id)} onChange={() => alternar(f.id)} /> {f.nome}
            </label>
          </li>
        ))}
      </ul>
      {propria && (
        <button className="botao secundario pequeno" onClick={() => alterar((p, agora) => definirAdequacao(p, materia, null, agora))}>
          Voltar ao padrão desta matéria
        </button>
      )}
      <p className="discreto">{comPalpite} matéria(s) com palpite seu.</p>
    </div>
  )
}

function Materiais() {
  const { estado } = useEstado()
  const { perfil } = usePerfil()
  const [materia, setMateria] = useState('')
  const lista = estado.materiais ?? []
  const nomeMateria = (id?: string) => (id ? (estado.materias.find((m) => m.id === id)?.nome ?? id) : 'Qualquer matéria')
  return (
    <div>
      <p className="discreto">
        Links, apostilas e playlists que você usa, ligados a uma matéria (ou a todas). Totalmente opcional: o app nunca abre nem lê o material e sempre recomenda o tipo de método, com ou sem material. Para ligar a um assunto ou método específico, use "Detalhes" no Hoje.
      </p>
      {lista.length > 0 ? (
        <ul className="lista-sem-marcador">
          {lista.map((m) => (
            <div key={m.id}>
              <LinhaDeMaterial id={m.id} />
              <p className="discreto">
                {nomeMateria(m.materiaId)}
                {m.n !== undefined ? ` · item ${m.n} do edital` : ''}
                {m.metodoIds.length ? ` · ${m.metodoIds.map((id) => metodoPorId(perfil, id)?.nome ?? id).join(', ')}` : ''}
              </p>
            </div>
          ))}
        </ul>
      ) : (
        <p className="discreto">Nenhum material cadastrado.</p>
      )}
      <label className="campo">
        <span>Para qual matéria?</span>
        <select value={materia} onChange={(ev) => setMateria(ev.target.value)}>
          <option value="">Qualquer matéria</option>
          {estado.materias.map((m) => (
            <option key={m.id} value={m.id}>
              {m.nome}
            </option>
          ))}
        </select>
      </label>
      <NovoMaterial materiaId={materia || undefined} />
    </div>
  )
}

function Excecoes() {
  const { perfil, alterar } = usePerfil()
  const { estado } = useEstado()
  const [materia, setMateria] = useState(estado.materias[0]?.id ?? '')
  const [metodo, setMetodo] = useState('')
  const [valor, setValor] = useState<EstadoPreferencia>('bloqueado')
  const exc = perfil.preferencias.filter((x) => x.escopo.tipo !== 'global')
  const nomeMateria = (id: string) => estado.materias.find((m) => m.id === id)?.nome ?? id
  return (
    <div>
      <p className="discreto">Uma regra para uma matéria vale mais do que a regra geral. Útil para "áudio em Direito, diagramas em Redes".</p>
      {exc.length > 0 && (
        <ul className="lista-sem-marcador">
          {exc.map((x) => (
            <li key={`${x.metodoId}|${JSON.stringify(x.escopo)}`}>
              <b>{metodoPorId(perfil, x.metodoId)?.nome ?? x.metodoId}</b>: {nomeDoEstado(x.estado).toLowerCase()} em {x.escopo.tipo === 'materia' ? nomeMateria(x.escopo.materiaId) : 'um assunto'}{' '}
              <button className="botao secundario pequeno" onClick={() => alterar((p, agora) => definirPreferencia(p, x.metodoId, 'neutro', agora, x.escopo))}>
                Remover
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="linha-campos">
        <label className="campo">
          <span>Matéria</span>
          <select value={materia} onChange={(ev) => setMateria(ev.target.value)}>
            {estado.materias.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </select>
        </label>
        <label className="campo">
          <span>Método</span>
          <select value={metodo} onChange={(ev) => setMetodo(ev.target.value)}>
            <option value="">Escolha…</option>
            {todosOsMetodos(perfil)
              .filter((m) => !m.arquivado)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
          </select>
        </label>
        <label className="campo">
          <span>Estado</span>
          <select value={valor} onChange={(ev) => setValor(ev.target.value as EstadoPreferencia)}>
            {ESTADOS_PREFERENCIA.filter((e) => e.id !== 'neutro').map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button className="botao pequeno" disabled={!metodo || !materia} onClick={() => alterar((p, agora) => definirPreferencia(p, metodo, valor, agora, { tipo: 'materia', materiaId: materia }))}>
        Adicionar exceção
      </button>
    </div>
  )
}

function NovoMetodo() {
  const { alterar } = usePerfil()
  const [nome, setNome] = useState('')
  const [familia, setFamilia] = useState<FamiliaMetodo>('personalizada')
  const [sug, setSug] = useState(15)
  return (
    <div>
      <div className="linha-campos">
        <label className="campo">
          <span>Nome do método</span>
          <input type="text" value={nome} onChange={(ev) => setNome(ev.target.value)} />
        </label>
        <label className="campo">
          <span>Família</span>
          <select value={familia} onChange={(ev) => setFamilia(ev.target.value as FamiliaMetodo)}>
            {FAMILIAS.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
        </label>
        <Numero rotulo="Sessão sugerida" valor={sug} min={1} max={240} onValor={setSug} sufixo="min" />
      </div>
      <button
        className="botao pequeno"
        disabled={!nome.trim()}
        onClick={() => {
          alterar((p, agora) => adicionarMetodo(p, { nome, familia, sugMin: sug }, agora).perfil)
          setNome('')
        }}
      >
        Cadastrar método
      </button>
    </div>
  )
}

function Preset() {
  const { perfil, alterar } = usePerfil()
  const [aberto, setAberto] = useState<string | null>(null)
  const [substituir, setSubstituir] = useState(false)
  return (
    <div>
      <p className="discreto">Um ponto de partida que você escolhe aplicar. Ninguém recebe isto sozinho, e o app não o trata de forma especial.</p>
      {PRESETS.map((pr) => {
        const prev = preverPreset(perfil, pr, substituir)
        return (
          <div key={pr.id} className="cartao">
            <h3>{pr.nome}</h3>
            <p className="discreto">{pr.descricao}</p>
            {perfil.presetAplicado?.id === pr.id && <p className="chip primaria">Já aplicado em {perfil.presetAplicado.em}</p>}
            <button className="botao secundario pequeno" onClick={() => setAberto(aberto === pr.id ? null : pr.id)}>
              {aberto === pr.id ? 'Fechar a prévia' : 'Ver o que muda'}
            </button>
            {aberto === pr.id && (
              <div>
                <p>
                  {prev.mudancas.length} método(s) mudam de estado
                  {prev.preservadas.length > 0 && !substituir ? `; ${prev.preservadas.length} que você já definiu ficam como estão` : ''}
                  {prev.limiteTeoriaMin ? `; limite de teoria vai para ${prev.limiteTeoriaMin.para} min` : ''}.
                </p>
                <ul className="lista-sem-marcador">
                  {prev.mudancas.slice(0, 40).map((m) => (
                    <li key={m.metodoId}>
                      {metodoPorId(perfil, m.metodoId)?.nome ?? m.metodoId}: {nomeDoEstado(m.de).toLowerCase()} → <b>{nomeDoEstado(m.para).toLowerCase()}</b>
                    </li>
                  ))}
                </ul>
                <label className="check-linha">
                  <input type="checkbox" checked={substituir} onChange={(ev) => setSubstituir(ev.target.checked)} />
                  <span>Substituir também o que eu já defini</span>
                </label>
                <button className="botao pequeno" onClick={() => alterar((p, agora) => aplicarPreset(p, pr, agora, substituir))}>
                  Aplicar ao meu perfil
                </button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function ExportarImportar() {
  const { perfil, alterar } = usePerfil()
  const entrada = useRef<HTMLInputElement>(null)
  const [lido, setLido] = useState<{ arquivo: ArquivoDePreferencias; avisos: string[] } | null>(null)
  const [msg, setMsg] = useState('')
  return (
    <div>
      <p className="discreto">Leva só as preferências e os métodos que você cadastrou. Nenhum resultado, registro de estudo ou dado do plano sai por aqui.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="botao secundario pequeno" onClick={() => baixarJson(`buda-preferencias-${hojeDoApp()}.json`, exportarPreferencias(perfil, hojeDoApp()))}>
          Exportar preferências
        </button>
        <button className="botao secundario pequeno" onClick={() => entrada.current?.click()}>
          Importar preferências…
        </button>
        <input
          ref={entrada}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (ev) => {
            const f = ev.target.files?.[0]
            ev.target.value = ''
            if (!f) return
            const r = lerPreferencias(await f.text())
            if (r.ok) {
              setLido({ arquivo: r.arquivo, avisos: r.avisos })
              setMsg('')
            } else {
              setLido(null)
              setMsg(r.erro)
            }
          }}
        />
      </div>
      {msg && <p className="erro" role="alert">{msg}</p>}
      {lido && (
        <div className="cartao">
          <p>
            Este arquivo tem {lido.arquivo.preferencias.filter((x) => x.escopo.tipo === 'global').length} preferência(s) gerais e {lido.arquivo.personalizados.length} método(s) próprio(s). Preferências de matérias específicas não são trazidas.
          </p>
          {lido.avisos.map((a) => (
            <p key={a} className="discreto">{a}</p>
          ))}
          <button
            className="botao pequeno"
            onClick={() => {
              alterar((p, agora) => importarPreferencias(p, lido.arquivo, agora))
              setLido(null)
              setMsg('Preferências importadas.')
            }}
          >
            Aplicar ao meu perfil
          </button>{' '}
          <button className="botao secundario pequeno" onClick={() => setLido(null)}>
            Cancelar
          </button>
        </div>
      )}
    </div>
  )
}

/** Configurações → Perfil de aprendizagem. */
export function PerfilAprendizagem() {
  const { perfil, alterar } = usePerfil()
  const { estado } = useEstado()
  const familias = metodosPorFamilia(perfil)
  const definidos = perfil.preferencias.filter((x) => x.escopo.tipo === 'global').length
  const hoje = hojeDoApp()
  return (
    <>
      <header className="topo">
        <div>
          <h1>Perfil de aprendizagem</h1>
          <div className="sobre">Como você prefere estudar. O app usa isto para escolher e desempatar métodos.</div>
        </div>
      </header>
      <IntroTela id="perfil-aprendizagem" titulo="Como funciona o perfil">
        <p>Seu perfil começa neutro: nenhum método é preferido nem bloqueado. Você pode responder ao questionário, ajustar método por método ou aplicar um exemplo.</p>
        <p>Gostar de um método não significa aprender melhor com ele. O perfil só filtra e desempata; o que funciona de verdade o app mede pelas suas questões inéditas, com a incerteza à vista.</p>
        <p>O que você marcar como "Não me adapto" nunca é recomendado sozinho, mesmo que o resultado seja bom. Continua no catálogo para você escolher quando quiser.</p>
      </IntroTela>

      <section className="cartao formulario">
        <h2>Resumo</h2>
        <p className="discreto">
          {definidos === 0 && !perfil.presetAplicado ? 'Perfil neutro: nenhuma preferência definida.' : `${definidos} preferência(s) geral(is) definida(s).`} {perfil.criadoEm ? `Criado em ${perfil.criadoEm}.` : ''}
        </p>
        <div className="linha-campos">
          <Numero rotulo="Limite de teoria seguida (0 = sem limite)" valor={perfil.limiteTeoriaMin ?? 0} min={0} max={240} onValor={(v) => alterar((p, agora) => definirLimiteTeoria(p, v || null, agora))} sufixo="min" />
          <Numero rotulo="Janela de estudo padrão (0 = nenhuma)" valor={perfil.tempoPadraoMin ?? 0} min={0} max={240} onValor={(v) => alterar((p, agora) => definirTempoPadrao(p, v || null, agora))} sufixo="min" />
        </div>
        <label className="check-linha">
          <input type="checkbox" checked={perfil.experimentacao.ativa} onChange={(ev) => alterar((p, agora) => definirExperimentacao(p, ev.target.checked, agora))} />
          <span>
            Permitir experimentar métodos novos
            <br />
            <span className="discreto">Reserva uma pequena parte das oportunidades para testar alternativas. Nunca perto da prova nem em conteúdo crítico. Desligado, nenhum método marcado como "quero experimentar" é sugerido.</span>
          </span>
        </label>
        <p className="discreto" style={{ display: 'none' }}>{hoje}</p>
      </section>

      <Recolhivel id="perfil-questionario" titulo="Questionário" resumo={`${Object.keys(perfil.respostas).length} de ${PERGUNTAS.length} respondidas`}>
        <Questionario />
      </Recolhivel>

      <Recolhivel id="perfil-catalogo" titulo="Catálogo de métodos" resumo={`${familias.reduce((n, f) => n + f.metodos.length, 0)} métodos`}>
        {familias.map((f) => (
          <div key={f.id}>
            <h3>{f.nome}</h3>
            <ul className="lista-sem-marcador metodos-lista">
              {f.metodos.map((m) => (
                <LinhaDoMetodo key={m.id} id={m.id} />
              ))}
            </ul>
          </div>
        ))}
      </Recolhivel>

      <Recolhivel id="perfil-materias" titulo="Exceções por matéria" resumo={`${perfil.preferencias.filter((x) => x.escopo.tipo !== 'global').length} regra(s)`}>
        <Excecoes />
      </Recolhivel>

      <Recolhivel id="perfil-adequacao" titulo="O que combina com cada matéria" resumo={`${Object.keys(perfil.adequacao ?? {}).length} palpite(s)`}>
        <Adequacao />
      </Recolhivel>

      <Recolhivel id="perfil-materiais" titulo="Materiais (opcional)" resumo={`${(estado.materiais ?? []).filter((m) => !m.arquivado).length} material(is)`}>
        <Materiais />
      </Recolhivel>

      <Recolhivel id="perfil-novo" titulo="Cadastrar um método">
        <NovoMetodo />
      </Recolhivel>

      <Recolhivel id="perfil-preset" titulo="Exemplo de perfil (opcional)">
        <Preset />
      </Recolhivel>

      <Recolhivel id="perfil-exportar" titulo="Exportar e importar preferências">
        <ExportarImportar />
      </Recolhivel>
    </>
  )
}
