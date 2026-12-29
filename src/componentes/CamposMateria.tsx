import { useEffect, useState, type ReactNode } from 'react'
import { useEstado } from '../dados/Estado'
import { alterarMateria } from '../dominio/config'
import { renomearMateria } from '../dominio/materias'
import { acertoDaMateria, CORTE_FACILIDADE, metasDoGiro, pesosDoGiro } from '../dominio/giro'
import { TresTempos } from './TresTempos'
import { LinksDaMateria } from './LinksCadernos'
import type { Materia, NivelMateria } from '../dominio/tipos'

const NIVEIS_MATERIA: NivelMateria[] = ['Facilidade', 'Dificuldade', 'Lei seca']
const virgula = (v: number, casas = 1) => String(Math.round(v * 10 ** casas) / 10 ** casas).replace('.', ',')

/** Campo numérico que aceita apagar e redigitar: só grava quando o valor é válido. */
export function Numero({ rotulo, valor, onValor, min = 0, max, passo = 1, sufixo }: {
  rotulo: string
  valor: number
  onValor: (v: number) => void
  min?: number
  max?: number
  passo?: number
  sufixo?: ReactNode
}) {
  const [texto, setTexto] = useState(String(valor))
  useEffect(() => setTexto(String(valor)), [valor])
  return (
    <label className="campo">
      <span>{rotulo}</span>
      <span className="com-sufixo">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={passo}
          value={texto}
          onChange={(ev) => {
            setTexto(ev.target.value)
            const n = Number(ev.target.value.replace(',', '.'))
            if (ev.target.value !== '' && Number.isFinite(n) && n >= min && (max === undefined || n <= max)) onValor(n)
          }}
          onBlur={() => setTexto(String(valor))}
        />
        {sufixo && <span className="sufixo">{sufixo}</span>}
      </span>
    </label>
  )
}

/** Como o Numero, mas vazio = null (ex.: questões na prova ainda desconhecidas). */
export function NumeroOpcional({ rotulo, valor, onValor, dica }: { rotulo: string; valor: number | null; onValor: (v: number | null) => void; dica?: string }) {
  const [texto, setTexto] = useState(valor === null ? '' : String(valor))
  useEffect(() => setTexto(valor === null ? '' : String(valor)), [valor])
  return (
    <label className="campo">
      <span>{rotulo}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        value={texto}
        placeholder={dica}
        onChange={(ev) => {
          setTexto(ev.target.value)
          if (ev.target.value === '') return onValor(null)
          const n = Number(ev.target.value)
          if (Number.isFinite(n) && n >= 0) onValor(n)
        }}
      />
    </label>
  )
}

/** Configuração de uma matéria: nome, nível, giro, cauda e peso no edital, com a conta das metas. */
export function CamposMateria({ m }: { m: Materia }) {
  const { estado, atualizar } = useEstado()
  const muda = (patch: Partial<Omit<Materia, 'id'>>) => atualizar((e) => alterarMateria(e, m.id, patch))
  const peso = pesosDoGiro(estado).get(m.id)
  const metas = metasDoGiro(estado).get(m.id)
  const nivelSel = m.nivelAuto && m.nivel !== 'Lei seca' ? 'auto' : m.nivel
  const hist = acertoDaMateria(m, estado.log, estado.historicoBase)
  const [nome, setNome] = useState(m.nome)
  useEffect(() => setNome(m.nome), [m.nome])
  return (
    <div className="cfg-corpo">
      <div className="linha-campos">
        <label className="campo cresce">
          <span>Nome</span>
          <input
            value={nome}
            onChange={(ev) => setNome(ev.target.value)}
            onBlur={() => (nome.trim() && nome.trim() !== m.nome ? atualizar((e) => renomearMateria(e, m.id, nome)) : setNome(m.nome))}
          />
        </label>
        <label className="campo">
          <span>Nível</span>
          <select
            value={nivelSel}
            onChange={(ev) =>
              ev.target.value === 'auto'
                ? muda({ nivelAuto: true, nivel: m.nivel === 'Lei seca' ? 'Dificuldade' : m.nivel })
                : muda({ nivelAuto: false, nivel: ev.target.value as NivelMateria })
            }
          >
            <option value="auto">Automático (pelo acerto)</option>
            {NIVEIS_MATERIA.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="checks">
        <button className={`check${m.entraNoGiro ? ' feito' : ''}`} aria-pressed={m.entraNoGiro} onClick={() => muda({ entraNoGiro: !m.entraNoGiro })}>
          <span className="caixa">{m.entraNoGiro ? '✓' : ''}</span> Entra no ciclo
        </button>
        <button className={`check${!m.temCauda ? ' feito' : ''}`} aria-pressed={!m.temCauda} onClick={() => muda({ temCauda: !m.temCauda })} title="Marque se a matéria não usa caderno dos ramos: tudo vira um caderno só">
          <span className="caixa">{!m.temCauda ? '✓' : ''}</span> Matéria de caderno único
        </button>
      </div>
      <div className="cfg-links">
        <span>Links dos cadernos</span>
        <LinksDaMateria m={m} />
      </div>
      <div className="linha-campos cfg-metas-campos">
        <Numero rotulo="Itens no edital" valor={m.itensEdital} onValor={(v) => muda({ itensEdital: v })} />
        <NumeroOpcional rotulo="Questões na prova" valor={m.questoesProva} dica="se souber" onValor={(v) => muda({ questoesProva: v, questoesOrigem: v === null ? undefined : 'digitado' })} />
        <div className="campo">
          <span id={`bloco-${m.id}`}>Bloco</span>
          <div className="segmentado" role="radiogroup" aria-labelledby={`bloco-${m.id}`}>
            {[
              [1, 'Gerais'],
              [2, 'Específicos'],
            ].map(([v, t]) => (
              <button key={v} role="radio" aria-checked={m.pesoBloco === v} className={m.pesoBloco === v ? 'ativo' : ''} onClick={() => muda({ pesoBloco: v as number })}>
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>
      {m.entraNoGiro && peso && metas ? (
        <p className="discreto cfg-nota">
          Peso {peso.bruto} ({m.questoesProva !== null ? `${m.questoesProva} questões` : `${m.itensEdital} itens`} × bloco {m.pesoBloco}) → base {peso.baseIdeal}, ×
          {virgula(peso.multiplicador, 2)} por {peso.nivel}
          {m.nivelAuto && m.nivel !== 'Lei seca'
            ? hist.resolvidas
              ? ` (automático: acerto ${peso.nivel === 'Facilidade' ? '≥' : '<'} ${Math.round(CORTE_FACILIDADE * 100)}% em ${hist.resolvidas} questões${estado.historicoBase?.length ? ', somando o histórico trazido' : ''})`
              : ' (automático: ainda sem questões, conta como Facilidade)'
            : ''}. O ciclo pede:
          <span className="linha-tempos cfg-tempos">
            <TresTempos rotulo="por semana" faixa={metas} />
            {m.temCauda && (
              <>
                <TresTempos rotulo="raiz" faixa={{ minimo: metas.nucleoMin, ideal: metas.nucleoIdeal, maximo: metas.nucleoMax }} pequeno />
                <TresTempos rotulo="ramos" faixa={{ minimo: metas.caudaMin, ideal: metas.caudaIdeal, maximo: metas.caudaMax }} pequeno />
              </>
            )}
          </span>
        </p>
      ) : (
        <p className="discreto cfg-nota">Fora do ciclo: estude por fora (audioaula, leitura) e registre as questões no Log se fizer.</p>
      )}
    </div>
  )
}
