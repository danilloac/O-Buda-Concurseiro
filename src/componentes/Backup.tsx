import { useRef, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { migrar } from '../dados/migracao'
import { cofreRestaurado, lerBackup, montarBackup, nomeDoArquivo, resumirCofre, type LeituraBackup } from '../dominio/backup'
import type { Cofre } from '../dominio/planos'

function baixar(c: Cofre) {
  const blob = new Blob([JSON.stringify(montarBackup(c), null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeDoArquivo()
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 5000)
}

const dataBr = (iso: string) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '')

/** Conta: baixar um arquivo com todos os dados e restaurar a partir dele. */
export function BackupDados() {
  const { cofre, atualizarCofre } = useEstado()
  const entrada = useRef<HTMLInputElement>(null)
  const [lido, setLido] = useState<(LeituraBackup & { nome: string }) | null>(null)
  const [feito, setFeito] = useState('')
  const planos = resumirCofre(cofre)

  const escolher = async (arquivo: File | undefined) => {
    if (!arquivo) return
    setFeito('')
    setLido({ ...lerBackup(await arquivo.text(), migrar), nome: arquivo.name })
    if (entrada.current) entrada.current.value = ''
  }

  return (
    <section className="cartao conta" id="backup">
      <h2>Backup dos dados</h2>
      <p>
        Baixa um arquivo com tudo: {planos.length === 1 ? 'o plano' : `os ${planos.length} planos`}, os registros, o Log, o edital e os ajustes. Guarde no Drive ou no
        computador. Se algo der errado na sincronização, é só restaurar.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          className="botao"
          onClick={() => {
            baixar(cofre)
            setFeito('Backup baixado. Procure o arquivo na pasta Downloads.')
          }}
        >
          Baixar backup
        </button>
        <button className="botao secundario" onClick={() => entrada.current?.click()}>
          Restaurar de um arquivo…
        </button>
        <input ref={entrada} type="file" accept="application/json,.json" hidden onChange={(ev) => void escolher(ev.target.files?.[0])} />
      </div>
      {feito && <p className="aviso-ok" role="status">{feito}</p>}

      {lido && !lido.ok && (
        <p className="erro" role="alert">
          {lido.erro}
        </p>
      )}
      {lido?.ok && (
        <div className="zerar-form" role="alertdialog" aria-label="Confirmar a restauração">
          <p>
            <b>{lido.nome}</b>
            {lido.resumo.criadoEm ? ` · feito em ${dataBr(lido.resumo.criadoEm)}` : ''}
          </p>
          <ul className="discreto">
            {lido.resumo.planos.map((p) => (
              <li key={p.nome}>
                {p.nome}: {p.sessoes} sessões, {p.questoes} questões no Log, {p.materias} matérias
              </li>
            ))}
          </ul>
          <p className="discreto">
            Restaurar troca <b>todos</b> os planos daqui (também na nuvem, se você está conectado) pelos do arquivo. Antes de trocar, o app baixa um backup do que você tem agora, para
            dar para voltar atrás.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="botao secundario" onClick={() => setLido(null)}>
              Cancelar
            </button>
            <button
              className="botao perigo"
              onClick={() => {
                baixar(cofre)
                atualizarCofre((c) => cofreRestaurado(c, lido))
                setFeito('Backup restaurado. O que havia antes foi baixado como outro arquivo.')
                setLido(null)
              }}
            >
              Restaurar
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
