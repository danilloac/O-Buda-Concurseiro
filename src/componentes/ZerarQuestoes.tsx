import { useState } from 'react'
import { useEstado } from '../dados/Estado'
import { contarQuestoes, zerarQuestoes } from '../dominio/zerar'

const PALAVRA = 'ZERAR'

/** Zera só as questões lançadas no Log (de todas as matérias ou de uma), com confirmação. */
export function ZerarQuestoes() {
  const { estado, atualizar } = useEstado()
  const [aberto, setAberto] = useState(false)
  const [materiaId, setMateriaId] = useState('')
  const [manterBase, setManterBase] = useState(false)
  const [texto, setTexto] = useState('')
  const [feito, setFeito] = useState('')
  const comQuestoes = estado.materias.filter((m) => estado.log.some((l) => l.materiaId === m.id))
  const c = contarQuestoes(estado, materiaId || undefined)
  const nome = estado.materias.find((m) => m.id === materiaId)?.nome
  const temBase = Object.keys(estado.tecBase ?? {}).some((k) => !materiaId || k.startsWith(materiaId + '|'))
  const pode = c.linhas > 0 && texto.trim().toUpperCase() === PALAVRA
  const fechar = () => {
    setAberto(false)
    setTexto('')
    setManterBase(false)
  }

  if (!estado.log.length && !feito) return null
  return (
    <section className="cartao zerar zerar-questoes" id="zerar-questoes">
      <h2>Zerar questões</h2>
      <p className="discreto">
        Apaga as questões lançadas no Log do plano <b>{estado.parametros.concurso || 'atual'}</b>. Estudos, simulados, ciclos, edital e o caderno
        de erros continuam.
      </p>
      {feito && !aberto && (
        <p className="aviso-ok" role="status">
          ✓ {feito}
        </p>
      )}
      {!aberto ? (
        estado.log.length > 0 && (
          <button
            className="botao perigo"
            onClick={() => {
              setFeito('')
              setMateriaId('')
              setAberto(true)
            }}
          >
            Zerar questões…
          </button>
        )
      ) : (
        <div className="zerar-form">
          <label className="campo">
            <span>De quais matérias</span>
            <select value={materiaId} onChange={(ev) => setMateriaId(ev.target.value)}>
              <option value="">Todas as matérias</option>
              {comQuestoes.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          </label>
          <p className="zerar-conta">
            {c.questoes} {c.questoes === 1 ? 'questão' : 'questões'} em {c.linhas} {c.linhas === 1 ? 'lançamento' : 'lançamentos'}
            {nome ? ` de ${nome}` : ''} vão sair do Log.
          </p>
          {temBase && (
            <label className="alternar">
              <input type="checkbox" checked={manterBase} onChange={(ev) => setManterBase(ev.target.checked)} />
              <span>
                Começar do zero daqui para frente
                <small className="discreto" style={{ display: 'block', fontWeight: 400 }}>
                  {manterBase
                    ? 'Marcado: a próxima planilha do Tec lança só o que você resolver depois de hoje. O que já está no Tec não volta.'
                    : 'Desmarcado: a próxima planilha do Tec lança de novo tudo o que você já resolveu lá, sem duplicar.'}
                </small>
              </span>
            </label>
          )}
          <label className="campo">
            Não dá para desfazer. Digite {PALAVRA} para confirmar.
            <input value={texto} onChange={(ev) => setTexto(ev.target.value)} placeholder={PALAVRA} autoComplete="off" autoCapitalize="characters" />
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="botao secundario" onClick={fechar}>
              Cancelar
            </button>
            <button
              className="botao perigo"
              disabled={!pode}
              onClick={() => {
                atualizar((e) => zerarQuestoes(e, { materiaId: materiaId || undefined, tecBase: !manterBase }))
                setFeito(`${c.questoes} ${c.questoes === 1 ? 'questão zerada' : 'questões zeradas'}${nome ? ` de ${nome}` : ''}.`)
                fechar()
              }}
            >
              Zerar agora
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
