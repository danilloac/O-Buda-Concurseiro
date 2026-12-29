import { useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { definirTipoDeDia, editarTipoDeDia, minutosDoTipo, NOME_DO_TIPO, tipoDeHoje, TIPOS_DE_DIA } from '../dominio/tiposDeDia'
import type { TipoDeDia } from '../dominio/tipos'

const fmt = (min: number) => (min === 0 ? 'nenhuma atividade' : min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60}` : ''}` : `${min} min`)

/** Tipo de dia só para hoje (cheio, normal, tranquilo ou sem disponibilidade). Os minutos de cada tipo são editáveis. */
export function TiposDeDia() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const atual = tipoDeHoje(estado, hoje)
  const [editando, setEditando] = useState(false)
  const escolher = (t: TipoDeDia) => atualizar((e) => (tipoDeHoje(e, hoje) === t ? { ...e, horasHoje: null } : definirTipoDeDia(e, t, hoje)))
  const editar = (t: Exclude<TipoDeDia, 'sem'>, texto: string) => {
    const v = Number(texto)
    if (!Number.isFinite(v) || v < 5) return
    atualizar((e) => {
      const novo = editarTipoDeDia(e, t, v)
      return tipoDeHoje(e, hoje) === t ? definirTipoDeDia(novo, t, hoje) : novo
    })
  }
  return (
    <div className="tipos-dia">
      <div className="horas">
        <span className="horas-rotulo" id="tipos-dia-rotulo">
          Tipo de dia
        </span>
        <div className="atalhos" role="group" aria-labelledby="tipos-dia-rotulo">
          {TIPOS_DE_DIA.map((t) => (
            <button key={t} type="button" className={atual === t ? 'ativo' : ''} aria-pressed={atual === t} onClick={() => escolher(t)} title={`${NOME_DO_TIPO[t]}: ${fmt(minutosDoTipo(estado.parametros, t))}`}>
              {NOME_DO_TIPO[t]} · {fmt(minutosDoTipo(estado.parametros, t))}
            </button>
          ))}
        </div>
        <button type="button" className="link-discreto" aria-expanded={editando} onClick={() => setEditando((v) => !v)}>
          {editando ? 'Fechar' : 'Editar tempos'}
        </button>
      </div>
      {editando && (
        <div className="tipos-dia-editar">
          {(['cheio', 'normal', 'tranquilo'] as const).map((t) => (
            <label key={t} className="campo">
              <span>{NOME_DO_TIPO[t]} (min)</span>
              <input type="number" min={5} max={960} step={5} defaultValue={minutosDoTipo(estado.parametros, t)} onBlur={(e) => editar(t, e.target.value)} />
            </label>
          ))}
          <p className="discreto">O tipo vale só para hoje. A rotina de cada dia da semana continua a mesma.</p>
        </div>
      )}
    </div>
  )
}
