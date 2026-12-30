import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { usePerfil } from '../dados/perfil'
import { hojeDoApp } from '../dados/hoje'
import { adicionarMaterial, editarMaterial, importarMateriais, lerMateriais, materiaisDoAlvo, type PreviaDeMateriais } from '../dominio/aprendizado/materiais'
import { TIPOS_DE_PROMPT, contextoDoPrompt, gerarPrompt, type TipoDePrompt } from '../dominio/aprendizado/promptsExternos'

/** Linha de um material: nome (com link, se houver) e ponto de retomada editável. */
export function LinhaDeMaterial({ id }: { id: string }) {
  const { estado, atualizar } = useEstado()
  const m = (estado.materiais ?? []).find((x) => x.id === id)
  const [editando, setEditando] = useState(false)
  const [retomada, setRetomada] = useState(m?.retomada ?? '')
  if (!m) return null
  return (
    <li>
      {m.link ? (
        <a href={m.link} target="_blank" rel="noopener noreferrer">
          {m.nome}
        </a>
      ) : (
        <b>{m.nome}</b>
      )}
      {m.fonte === 'importado' && <span className="provisorio"> · importado</span>}
      {m.arquivado && <span className="discreto"> · arquivado</span>}
      {!editando ? (
        <>
          {m.retomada && <span className="discreto"> · retomar em: {m.retomada}</span>}{' '}
          <button type="button" className="link-discreto" onClick={() => { setRetomada(m.retomada ?? ''); setEditando(true) }}>
            {m.retomada ? 'Mudar ponto' : 'Marcar onde parei'}
          </button>
        </>
      ) : (
        <span className="linha-campos">
          <input aria-label={`Onde retomar ${m.nome}`} value={retomada} maxLength={200} onChange={(ev) => setRetomada(ev.target.value)} placeholder="cap. 3, p. 40, 12:30…" />
          <button type="button" className="botao pequeno" onClick={() => { atualizar((e) => editarMaterial(e, m.id, { retomada })); setEditando(false) }}>
            Salvar
          </button>
        </span>
      )}{' '}
      <button type="button" className="link-discreto" onClick={() => atualizar((e) => editarMaterial(e, m.id, { arquivado: !m.arquivado }))}>
        {m.arquivado ? 'Restaurar' : 'Arquivar'}
      </button>
    </li>
  )
}

/** Formulário de cadastro manual. O escopo vem de quem chama (assunto do Hoje) ou da escolha da pessoa (tela de perfil). */
export function NovoMaterial({ materiaId, n, metodoIds, rotuloMetodo, aoSalvar }: { materiaId?: string; n?: number; metodoIds?: string[]; rotuloMetodo?: string; aoSalvar?: () => void }) {
  const { atualizar } = useEstado()
  const [nome, setNome] = useState('')
  const [link, setLink] = useState('')
  const [retomada, setRetomada] = useState('')
  const [soDoMetodo, setSoDoMetodo] = useState(false)
  const [erro, setErro] = useState('')
  const salvar = () => {
    let falha = ''
    atualizar((e) => {
      const r = adicionarMaterial(e, { nome, link, retomada, materiaId, n, metodoIds: soDoMetodo ? metodoIds : [] }, hojeDoApp())
      if (!r.ok) {
        falha = r.erro
        return e
      }
      return r.estado
    })
    setErro(falha)
    if (!falha) {
      setNome('')
      setLink('')
      setRetomada('')
      aoSalvar?.()
    }
  }
  return (
    <div className="grade-campos">
      <label className="campo">
        <span>Nome do material</span>
        <input value={nome} maxLength={120} onChange={(ev) => setNome(ev.target.value)} placeholder="Apostila de redes, playlist…" />
      </label>
      <label className="campo">
        <span>Link (opcional)</span>
        <input value={link} inputMode="url" onChange={(ev) => setLink(ev.target.value)} placeholder="https://…" />
      </label>
      <label className="campo">
        <span>Onde parei (opcional)</span>
        <input value={retomada} maxLength={200} onChange={(ev) => setRetomada(ev.target.value)} placeholder="cap. 3, p. 40, 12:30…" />
      </label>
      {metodoIds && metodoIds.length > 0 && (
        <label className="check-linha">
          <input type="checkbox" checked={soDoMetodo} onChange={(ev) => setSoDoMetodo(ev.target.checked)} /> Só para {rotuloMetodo ?? 'este método'}
        </label>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div>
        <button type="button" className="botao pequeno" onClick={salvar} disabled={!nome.trim()}>
          Guardar material
        </button>
      </div>
    </div>
  )
}

/**
 * Materiais de um assunto e prompts opcionais para outra IA. Tudo opcional: o plano funciona sem nada disso, o app não
 * chama IA e o que for colado passa por prévia antes de entrar.
 */
export function MateriaisDoAssunto({ materiaId, n, metodoIds, metodo, minutos }: { materiaId: string; n: number; metodoIds: string[]; metodo?: string; minutos?: number }) {
  const { estado, atualizar } = useEstado()
  const { perfil } = usePerfil()
  const [adicionando, setAdicionando] = useState(false)
  const [ajuda, setAjuda] = useState(false)
  const [tipo, setTipo] = useState<TipoDePrompt>('roteiro-audio')
  const [colado, setColado] = useState('')
  const [previa, setPrevia] = useState<PreviaDeMateriais | null>(null)
  const [aviso, setAviso] = useState('')
  const lista = materiaisDoAlvo(estado, { materiaId, n, metodoIds })
  const ctx = useMemo(() => contextoDoPrompt(estado, { materiaId, n }, { ...(minutos ? { minutos } : {}), ...(metodo ? { metodo } : {}) }), [estado, materiaId, n, minutos, metodo])
  const prompt = ctx ? gerarPrompt(tipo, ctx) : ''
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      setAviso('Prompt copiado. Cole em qualquer IA; o app não envia nada.')
    } catch {
      setAviso('Não consegui copiar sozinho: selecione o texto acima e copie.')
    }
  }
  return (
    <div className="materiais-assunto">
      <h4>Materiais (opcional)</h4>
      {lista.length ? (
        <ul className="lista-sem-marcador">
          {lista.map((m) => (
            <LinhaDeMaterial key={m.id} id={m.id} />
          ))}
        </ul>
      ) : (
        <p className="discreto">Nenhum material ligado. Sem problema: o método vale com qualquer material do tipo certo.</p>
      )}
      <div className="proximo-acoes">
        <button type="button" className="botao secundario pequeno" aria-expanded={adicionando} onClick={() => setAdicionando((v) => !v)}>
          Adicionar material
        </button>
        <button type="button" className="botao secundario pequeno" aria-expanded={ajuda} onClick={() => setAjuda((v) => !v)}>
          Pedir ajuda a outra IA
        </button>
      </div>
      {adicionando && <NovoMaterial materiaId={materiaId} n={n} metodoIds={metodoIds.slice(0, 1)} rotuloMetodo={metodo} aoSalvar={() => setAdicionando(false)} />}
      {ajuda && ctx && (
        <div className="grade-campos">
          <p className="discreto">O app não chama nenhuma IA. Copie o prompt, use onde quiser e, se pedir indicação de materiais, cole a resposta aqui para ver uma prévia.</p>
          <label className="campo">
            <span>O que pedir</span>
            <select value={tipo} onChange={(ev) => { setTipo(ev.target.value as TipoDePrompt); setPrevia(null); setAviso('') }}>
              {TIPOS_DE_PROMPT.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nome}
                </option>
              ))}
            </select>
          </label>
          <textarea readOnly rows={8} value={prompt} aria-label="Prompt para copiar" onFocus={(ev) => ev.currentTarget.select()} />
          <div>
            <button type="button" className="botao pequeno" onClick={copiar}>
              Copiar prompt
            </button>
          </div>
          {aviso && <p className="discreto" role="status">{aviso}</p>}
          {tipo === 'indicar-materiais' && (
            <>
              <label className="campo">
                <span>Cole aqui a resposta da IA (JSON)</span>
                <textarea rows={5} value={colado} onChange={(ev) => { setColado(ev.target.value); setPrevia(null) }} />
              </label>
              <div>
                <button type="button" className="botao secundario pequeno" disabled={!colado.trim()} onClick={() => setPrevia(lerMateriais(colado, estado, perfil))}>
                  Ver prévia
                </button>
              </div>
              {previa && (
                <div role="status">
                  {!previa.ok ? (
                    <p className="erro">{previa.erro}</p>
                  ) : (
                    <>
                      <ul className="lista-sem-marcador">
                        {previa.itens.map((i) => (
                          <li key={i.posicao}>
                            {i.situacao === 'aceito' ? <b>{i.entrada?.nome}</b> : <span>Item {i.posicao}</span>}: {i.situacao === 'aceito' ? (i.repetido ? 'já existe, só junta o método' : 'será adicionado') : `recusado, ${i.motivo}`}
                            {i.avisos.map((a) => (
                              <span key={a} className="provisorio"> · {a}</span>
                            ))}
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        className="botao pequeno"
                        disabled={!previa.itens.some((i) => i.situacao === 'aceito')}
                        onClick={() => {
                          let r = { adicionados: 0, repetidos: 0 }
                          atualizar((e) => {
                            const x = importarMateriais(e, previa, hojeDoApp())
                            r = x
                            return x.estado
                          })
                          setAviso(`${r.adicionados} adicionado(s), ${r.repetidos} já existia(m). Notas, incidências e preferências não foram tocadas.`)
                          setPrevia(null)
                          setColado('')
                        }}
                      >
                        Adicionar os aceitos
                      </button>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
