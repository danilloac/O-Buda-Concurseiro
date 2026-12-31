import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { gravarAlvoDaColeta, semelhancaLigada, sugestoesDoAlvo } from '../dominio/fontes/alvoDaColeta'
import { resolverAlvo, textoDaOrigem } from '../dominio/fontes/alvoUnico'

/**
 * Órgão e cargo "desconhecidos" do alvo: preencher ou confirmar aqui mesmo. As sugestões vêm do cadastro e nunca são gravadas sem o seu clique.
 * O valor vale só para o plano ativo e é o mesmo usado em Planejar coleta e nos quadros da Central.
 */
export function PreencherAlvo() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const r = resolverAlvo(estado, hoje)
  const falta = { orgao: !r.orgao.valor.trim(), cargo: !r.cargo.valor.trim() }
  const sug = useMemo(() => sugestoesDoAlvo(estado, r.orgao.valor), [estado, r.orgao.valor])
  const [valor, setValor] = useState({ orgao: '', cargo: '' })
  const [confirmando, setConfirmando] = useState(false)
  const [msg, setMsg] = useState('')
  if (!falta.orgao && !falta.cargo) {
    const dv = [r.orgao, r.cargo].flatMap((c, i) => c.divergentes.map((d) => `${i ? 'cargo' : 'órgão'} “${d.valor}” (${d.fonte})`))
    return (<>
      {msg && <p className="aviso-ok" role="status">{msg}</p>}
      <p className="discreto">Órgão: {r.orgao.valor} ({textoDaOrigem(r.orgao)}). Cargo: {r.cargo.valor} ({textoDaOrigem(r.cargo)}).</p>
      {dv.length > 0 && <p className="aviso" role="status">Outra origem diz algo diferente: {dv.join('; ')}. O valor confirmado prevalece; nada foi alterado.</p>}
    </>)
  }
  const digitado = (falta.orgao && valor.orgao.trim()) || (falta.cargo && valor.cargo.trim())
  const ligada = semelhancaLigada(estado)
  const gravar = () => {
    const campos = { ...(falta.orgao && valor.orgao.trim() ? { orgao: valor.orgao } : {}), ...(falta.cargo && valor.cargo.trim() ? { cargo: valor.cargo } : {}) }
    atualizar((e) => gravarAlvoDaColeta(e, campos, hoje))
    setConfirmando(false)
    setValor({ orgao: '', cargo: '' })
    setMsg(`Gravado em ${r.contexto.nome}. Vale só para este ${r.contexto.efetivo.tipo === 'concurso' ? 'concurso' : 'plano'}; ao trocar, confira o dele.`)
  }
  const campo = (k: 'orgao' | 'cargo', rotulo: string) => !falta[k] ? null : (
    <div className="campo">
      <label>{rotulo}<input value={valor[k]} onChange={(e) => setValor({ ...valor, [k]: e.target.value })} placeholder={k === 'orgao' ? 'Ex.: TRT 8' : 'Ex.: Analista Judiciário – TI'} /></label>
      {sug[k].length > 0 && (
        <p className="discreto">Sugestões do cadastro: {sug[k].map((s) => <button key={s.valor} type="button" className="botao secundario pequeno" onClick={() => setValor({ ...valor, [k]: s.valor })}>{s.valor}</button>)} (de: {[...new Set(sug[k].map((s) => s.origem))].join('; ')}). Nada é gravado até você confirmar.</p>
      )}
    </div>
  )
  return (
    <div className="preencher-alvo" role="group" aria-label="Preencher órgão e cargo do alvo">
      <p className="discreto">Preencha o que faltar; o app não inventa. Aparece em Planejar coleta e no pedido para a IA.</p>
      {(['orgao', 'cargo'] as const).filter((k) => falta[k] && sug[k].length === 1).map((k) => (
        <p key={k}><button type="button" className="botao" onClick={() => { const v = sug[k][0].valor; setValor((x) => ({ ...x, [k]: v })); if (!ligada) atualizar((e) => gravarAlvoDaColeta(e, { [k]: v }, hoje)) }}>Confirmar {k === 'orgao' ? 'órgão' : 'cargo'}: {sug[k][0].valor}</button> <small className="discreto">sugerido de: {sug[k][0].origem}.{ligada ? ' Com “peso às provas parecidas” ligado, revise e confirme abaixo.' : ''}</small></p>
      ))}
      <div className="grade-campos">{campo('orgao', 'Órgão do concurso')}{campo('cargo', 'Cargo do concurso')}</div>
      {ligada
        ? <p className="aviso">Seu plano está com “Dar mais peso às provas parecidas” ligado em Pontos da Prova. Órgão e cargo mudam os pesos das provas e, por isso, a previsão. Confirme para aplicar.</p>
        : <p className="discreto">Isso só identifica o alvo: com “Dar mais peso às provas parecidas” desligado, não muda nenhuma conta nem a previsão.</p>}
      <div className="linha-acoes">
        {!confirmando && <button type="button" className="botao" disabled={!digitado} onClick={() => (ligada ? setConfirmando(true) : gravar())}>{ligada ? 'Revisar e confirmar' : 'Salvar'}</button>}
        {confirmando && (<><span>Aplicar e refazer a previsão com este alvo?</span><button type="button" className="botao" onClick={gravar}>Sim, aplicar</button><button type="button" className="botao secundario" onClick={() => setConfirmando(false)}>Cancelar</button></>)}
      </div>
      {!digitado && <p className="discreto">Escreva ou escolha uma sugestão para habilitar “{ligada ? 'Revisar e confirmar' : 'Salvar'}”.</p>}
      {msg && <p className="aviso-ok" role="status">{msg}</p>}
    </div>
  )
}
