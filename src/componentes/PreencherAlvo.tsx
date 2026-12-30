import { useMemo, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { gravarAlvoDaColeta, semelhancaLigada, sugestoesDoAlvo } from '../dominio/fontes/alvoDaColeta'
import { alvoSugerido } from '../dominio/planejarFontes'

/**
 * Órgão e cargo "desconhecidos" do alvo: preencher ou confirmar aqui mesmo. As sugestões vêm do cadastro e nunca são gravadas sem o seu clique.
 * O valor vale só para o plano ativo e é o mesmo usado em Planejar coleta e nos quadros da Central.
 */
export function PreencherAlvo() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const a = alvoSugerido(estado, hoje)
  const falta = { orgao: !a.orgao.trim(), cargo: !a.cargo.trim() }
  const sug = useMemo(() => sugestoesDoAlvo(estado, a.orgao), [estado, a.orgao])
  const [valor, setValor] = useState({ orgao: '', cargo: '' })
  const [confirmando, setConfirmando] = useState(false)
  const [msg, setMsg] = useState('')
  if (!falta.orgao && !falta.cargo) return msg ? <p className="aviso-ok" role="status">{msg}</p> : null
  const digitado = (falta.orgao && valor.orgao.trim()) || (falta.cargo && valor.cargo.trim())
  const ligada = semelhancaLigada(estado)
  const gravar = () => {
    const campos = { ...(falta.orgao && valor.orgao.trim() ? { orgao: valor.orgao } : {}), ...(falta.cargo && valor.cargo.trim() ? { cargo: valor.cargo } : {}) }
    atualizar((e) => gravarAlvoDaColeta(e, campos, hoje))
    setConfirmando(false)
    setValor({ orgao: '', cargo: '' })
    setMsg(`Gravado no plano ${estado.parametros.concurso || 'ativo'}. Vale só para este plano; ao trocar de plano, confira o dele.`)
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
