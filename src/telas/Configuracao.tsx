import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import {
  alterarLembrete,
  alterarMateria,
  alterarParametros,
  novaMateria,
  novoConcurso,
  novoLembrete,
  removerLembrete,
  removerProva,
  salvarProva,
  validarDivisao,
} from '../dominio/config'
import { estadoInicial } from '../dados/inicial'
import { hojeISO } from '../dominio/datas'
import { CORTE_FACILIDADE, metasDoGiro, pesosDoGiro, ritmoEstimado, tempoDoGiro } from '../dominio/giro'
import type { Materia, NivelExperiencia, NivelMateria, Parametros } from '../dominio/tipos'

const NIVEIS: NivelExperiencia[] = ['Iniciante', 'Intermediário', 'Avançado']
const NIVEIS_MATERIA: NivelMateria[] = ['Facilidade', 'Dificuldade', 'Lei seca']
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const virgula = (v: number, casas = 1) => String(Math.round(v * 10 ** casas) / 10 ** casas).replace('.', ',')

/** Campo numérico que aceita apagar e redigitar: só grava quando o valor é válido. */
function Numero({ rotulo, valor, onValor, min = 0, max, passo = 1, sufixo }: {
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
function NumeroOpcional({ rotulo, valor, onValor, dica }: { rotulo: string; valor: number | null; onValor: (v: number | null) => void; dica?: string }) {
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

function CartaoMateria({ m }: { m: Materia }) {
  const { estado, atualizar } = useEstado()
  const muda = (patch: Partial<Omit<Materia, 'id'>>) => atualizar((e) => alterarMateria(e, m.id, patch))
  const peso = pesosDoGiro(estado).get(m.id)
  const metas = metasDoGiro(estado).get(m.id)
  const nivelSel = m.nivelAuto && m.nivel !== 'Lei seca' ? 'auto' : m.nivel
  return (
    <details className="cfg-materia">
      <summary>
        <span className="cfg-nome">{m.nome}</span>
        <span className="cfg-metas discreto">{metas ? `${metas.minimo} · ${metas.ideal} · ${metas.maximo} min` : 'fora do giro'}</span>
        <span className="chip">{peso?.nivel ?? m.nivel}</span>
      </summary>
      <div className="cfg-corpo">
        <div className="linha-campos">
          <label className="campo cresce">
            <span>Nome</span>
            <input value={m.nome} onChange={(ev) => ev.target.value.trim() && muda({ nome: ev.target.value })} />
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
            <span className="caixa">{m.entraNoGiro ? '✓' : ''}</span> Entra no giro
          </button>
          <button className={`check${m.temCauda ? ' feito' : ''}`} aria-pressed={m.temCauda} onClick={() => muda({ temCauda: !m.temCauda })}>
            <span className="caixa">{m.temCauda ? '✓' : ''}</span> Núcleo + cauda (cadernos separados)
          </button>
        </div>
        <div className="linha-campos cfg-metas-campos">
          <Numero rotulo="Itens no edital" valor={m.itensEdital} onValor={(v) => muda({ itensEdital: v })} />
          <NumeroOpcional rotulo="Questões na prova" valor={m.questoesProva} dica="se souber" onValor={(v) => muda({ questoesProva: v })} />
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
            {m.nivelAuto && m.nivel !== 'Lei seca' ? ` (automático: acerto ${peso.nivel === 'Facilidade' ? '≥' : '<'} ${Math.round(CORTE_FACILIDADE * 100)}% no Log)` : ''}. O giro pede{' '}
            {metas.minimo} · {metas.ideal} · {metas.maximo} min
            {m.temCauda ? `, com núcleo ${metas.nucleoIdeal} + cauda ${metas.caudaIdeal} no ideal` : ''}.
          </p>
        ) : (
          <p className="discreto cfg-nota">Fora do giro: estude por fora (audioaula, leitura) e registre as questões no Log se fizer.</p>
        )}
      </div>
    </details>
  )
}

function NovoConcurso() {
  const { estado, atualizar } = useEstado()
  const [o, setO] = useState({ nome: '', manterMaterias: true, manterParametros: true, manterProvas: false })
  const [confirmar, setConfirmar] = useState(false)
  const [feito, setFeito] = useState(false)
  const caixa = (chave: 'manterMaterias' | 'manterParametros' | 'manterProvas', texto: string) => (
    <button type="button" className={`check${o[chave] ? ' feito' : ''}`} aria-pressed={o[chave]} onClick={() => setO({ ...o, [chave]: !o[chave] })}>
      <span className="caixa">{o[chave] ? '✓' : ''}</span> {texto}
    </button>
  )
  return (
    <section className="cartao formulario novo-concurso" style={{ marginTop: 14 }}>
      <div className="secao-titulo">
        <h2>Começar novo concurso</h2>
      </div>
      <p className="discreto cfg-nota">
        Apaga o Log ({estado.log.length} registros), a fila de revisão, o histórico dos giros, o caderno de erros e o progresso no edital, e abre o
        Giro 1 hoje. Não dá para desfazer: se estiver sincronizado, a nuvem também é zerada.
      </p>
      <label className="campo">
        <span>Nome do novo concurso</span>
        <input value={o.nome} onChange={(ev) => setO({ ...o, nome: ev.target.value })} placeholder={estado.parametros.concurso} />
      </label>
      <div className="checks">
        {caixa('manterMaterias', 'Manter as matérias e metas')}
        {caixa('manterParametros', 'Manter horas, tempos e meta')}
        {caixa('manterProvas', 'Manter as provas')}
      </div>
      {feito && <p className="aviso-ok">Pronto. O app está no Giro 1 do novo concurso.</p>}
      {confirmar ? (
        <div className="confirma">
          <button
            className="botao perigo"
            onClick={() => {
              atualizar((e) => novoConcurso(e, o, hojeISO(), estadoInicial().parametros))
              setConfirmar(false)
              setFeito(true)
              setO((x) => ({ ...x, nome: '' }))
            }}
          >
            Apagar e começar
          </button>
          <button className="botao secundario" onClick={() => setConfirmar(false)}>
            Cancelar
          </button>
        </div>
      ) : (
        <div>
          <button className="botao secundario" onClick={() => (setConfirmar(true), setFeito(false))}>
            Começar novo concurso…
          </button>
        </div>
      )}
    </section>
  )
}

export function Configuracao() {
  const { estado, atualizar } = useEstado()
  const p = estado.parametros
  const par = (patch: Partial<Parametros>) => atualizar((e) => alterarParametros(e, patch))
  const tempo = tempoDoGiro(p)
  const erroDivisao = validarDivisao(p)
  const [novaMat, setNovaMat] = useState('')
  const [prova, setProva] = useState({ nome: '', banca: '', data: '' })
  const [lembrete, setLembrete] = useState({ nome: '', nota: '' })
  const [apagar, setApagar] = useState<string | null>(null)

  const doGiro = estado.giro.ordem.map((id) => estado.materias.find((m) => m.id === id)).filter((m): m is Materia => !!m)
  const fora = estado.materias.filter((m) => !m.entraNoGiro)
  const pct = (chave: 'pctErros' | 'pctIneditas' | 'pctRevisao' | 'pctNucleo', rotulo: string) => (
    <Numero rotulo={rotulo} valor={Math.round(p[chave] * 100)} max={100} onValor={(v) => par({ [chave]: v / 100 })} sufixo="%" />
  )

  const addProva = (ev: FormEvent) => {
    ev.preventDefault()
    if (!prova.nome.trim() || !prova.data) return
    atualizar((e) => salvarProva(e, prova))
    setProva({ nome: '', banca: '', data: '' })
  }

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Formulário e configuração inicial</div>
          <h1>Configuração</h1>
        </div>
        <span className="chip primaria">1 giro = 1 semana · {virgula(tempo.total / 60)}h</span>
      </header>
      <IntroTela id="configuracao" titulo="O que alimenta as metas">
        <p>Horas por dia da semana, matérias do giro, divisão do tempo e provas. Tudo que você muda aqui recalcula as metas do giro e o plano de Hoje.</p>
      </IntroTela>


      <div className="grade duas cfg-grade">
        <section className="cartao formulario">
          <h2>Seu plano</h2>
          <label className="campo">
            <span>Concurso</span>
            <input value={p.concurso} onChange={(ev) => par({ concurso: ev.target.value })} />
          </label>
          <div className="campo">
            <span>Horas disponíveis em cada dia</span>
            <div className="dias-semana">
              {DIAS.map((d, i) => (
                <Numero
                  key={d}
                  rotulo={d}
                  valor={p.horasSemana[i] ?? 0}
                  passo={0.5}
                  max={16}
                  onValor={(v) => par({ horasSemana: p.horasSemana.map((h, j) => (j === i ? v : h)) })}
                />
              ))}
            </div>
          </div>
          <div className="campo">
            <span id="cfg-nivel">Nível em questões</span>
            <div className="segmentado" role="radiogroup" aria-labelledby="cfg-nivel">
              {NIVEIS.map((n) => (
                <button key={n} role="radio" aria-checked={p.nivel === n} className={p.nivel === n ? 'ativo' : ''} onClick={() => par({ nivel: n })}>
                  {n}
                </button>
              ))}
            </div>
          </div>
          <Numero rotulo="Meta de acerto" valor={Math.round(p.metaAcerto * 100)} max={100} onValor={(v) => par({ metaAcerto: v / 100 })} sufixo="%" />
          <Numero rotulo="Dia conta na constância a partir de" valor={p.minConstancia ?? 20} passo={5} min={5} max={240} onValor={(v) => par({ minConstancia: v })} sufixo="min" />
          <p className="discreto cfg-nota">{ritmoEstimado(estado)}.</p>
        </section>

        <section className="cartao formulario">
          <h2>Divisão do tempo</h2>
          <div className="linha-campos">
            {pct('pctIneditas', 'Inéditas')}
            {pct('pctRevisao', 'Revisão')}
            {pct('pctErros', 'Caderno de erros')}
          </div>
          {erroDivisao && <p className="erro">{erroDivisao}</p>}
          <div className="linha-campos">
            {pct('pctNucleo', 'Núcleo nas inéditas')}
            <Numero rotulo="Facilidade ×" valor={p.multFacilidade} passo={0.05} onValor={(v) => par({ multFacilidade: v })} />
            <Numero rotulo="Dificuldade ×" valor={p.multDificuldade} passo={0.05} onValor={(v) => par({ multDificuldade: v })} />
          </div>
          <button
            className={`check${p.tempoGiroManual !== null ? ' feito' : ''}`}
            aria-pressed={p.tempoGiroManual !== null}
            onClick={() => par({ tempoGiroManual: p.tempoGiroManual === null ? tempo.semanalAuto : null })}
          >
            <span className="caixa">{p.tempoGiroManual !== null ? '✓' : ''}</span> Ajustar o tempo do giro à mão
          </button>
          {p.tempoGiroManual !== null && (
            <Numero rotulo="Tempo total do giro" valor={p.tempoGiroManual} passo={30} onValor={(v) => par({ tempoGiroManual: v })} sufixo="min" />
          )}
          <p className="discreto cfg-nota">
            Por giro: {tempo.ineditas} min de inéditas (repartidos pelo peso e pela dificuldade de cada matéria), {tempo.revisao} min de revisão e {tempo.erros} min de
            caderno de erros. No dia, a mesma divisão vale para as horas de hoje.
          </p>
        </section>
      </div>

      <section className="cartao formulario" style={{ marginTop: 14 }}>
        <h2>Tempos e regras</h2>
        <div className="linha-campos">
          <Numero rotulo="Por inédita" valor={p.minPorInedita} passo={0.5} min={0.5} onValor={(v) => par({ minPorInedita: v })} sufixo="min" />
          <Numero rotulo="Por erro" valor={p.minPorErro} passo={0.5} onValor={(v) => par({ minPorErro: v })} sufixo="min" />
          <Numero rotulo="Sessão de revisão" valor={p.minPorRevisao} min={5} onValor={(v) => par({ minPorRevisao: v })} sufixo="min" />
          <Numero rotulo="Revisa a matéria de" valor={p.espacamentoRevisao} min={1} max={20} onValor={(v) => par({ espacamentoRevisao: v })} sufixo="atrás" />
        </div>
        <p className="discreto cfg-nota">
          O tempo por inédita só estima quantas questões cabem nos minutos. A revisão espaçada aponta a matéria que ficou essa quantidade de posições atrás no ciclo.
        </p>
      </section>

      <section className="cartao" style={{ marginTop: 14 }}>
        <div className="secao-titulo">
          <h2>Matérias</h2>
          <span className="discreto">mín · ideal · máx em minutos por giro</span>
        </div>
        <h3 className="cfg-sub">No giro, na ordem do ciclo</h3>
        {doGiro.map((m) => (
          <CartaoMateria key={m.id} m={m} />
        ))}
        {fora.length > 0 && <h3 className="cfg-sub">Fora do giro</h3>}
        {fora.map((m) => (
          <CartaoMateria key={m.id} m={m} />
        ))}
        <form
          className="cfg-add"
          onSubmit={(ev) => {
            ev.preventDefault()
            atualizar((e) => novaMateria(e, novaMat))
            setNovaMat('')
          }}
        >
          <input className="filtro" value={novaMat} onChange={(ev) => setNovaMat(ev.target.value)} placeholder="Nova matéria" aria-label="Nome da nova matéria" />
          <button className="botao" disabled={!novaMat.trim()}>
            Adicionar
          </button>
        </form>
        {estado.materias.length === 0 && <p className="vazio">Nenhuma matéria ainda. Adicione as do novo edital aqui.</p>}
        <p className="discreto cfg-nota">
          As metas saem sozinhas do peso no edital (questões na prova, ou itens do edital, vezes o peso do bloco) e da dificuldade. A ordem do ciclo muda na tela do Giro.
        </p>
      </section>

      <div className="grade duas" style={{ marginTop: 14 }}>
        <section className="cartao">
          <div className="secao-titulo">
            <h2>Provas</h2>
          </div>
          <ul className="cfg-lista">
            {estado.provas.map((pr) => (
              <li key={pr.id}>
                <input className="filtro" value={pr.nome} aria-label="Nome da prova" onChange={(ev) => atualizar((e) => salvarProva(e, { ...pr, nome: ev.target.value }))} />
                <input className="filtro curto" value={pr.banca} aria-label="Banca" onChange={(ev) => atualizar((e) => salvarProva(e, { ...pr, banca: ev.target.value }))} />
                <input
                  className="filtro"
                  type="date"
                  value={pr.data}
                  aria-label="Data da prova"
                  onChange={(ev) => ev.target.value && atualizar((e) => salvarProva(e, { ...pr, data: ev.target.value }))}
                />
                {apagar === pr.id ? (
                  <button className="botao perigo pequeno" onClick={() => atualizar((e) => removerProva(e, pr.id))}>
                    Apagar
                  </button>
                ) : (
                  <button className="apagar" aria-label={`Apagar ${pr.nome}`} onClick={() => setApagar(pr.id)}>
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
          <form className="cfg-lista cfg-nova" onSubmit={addProva}>
            <input className="filtro" value={prova.nome} onChange={(ev) => setProva({ ...prova, nome: ev.target.value })} placeholder="Nova prova" aria-label="Nome da nova prova" />
            <input className="filtro curto" value={prova.banca} onChange={(ev) => setProva({ ...prova, banca: ev.target.value })} placeholder="Banca" aria-label="Banca da nova prova" />
            <input className="filtro" type="date" value={prova.data} onChange={(ev) => setProva({ ...prova, data: ev.target.value })} aria-label="Data da nova prova" />
            <button className="botao pequeno" disabled={!prova.nome.trim() || !prova.data}>
              +
            </button>
          </form>
        </section>

        <section className="cartao">
          <div className="secao-titulo">
            <h2>Lembretes do dia</h2>
          </div>
          <ul className="cfg-lista">
            {estado.lembretes.map((l) => (
              <li key={l.id} className="lembrete-cfg">
                <input className="filtro" value={l.nome} aria-label="Lembrete" onChange={(ev) => atualizar((e) => alterarLembrete(e, l.id, { nome: ev.target.value }))} />
                <input className="filtro" value={l.nota} placeholder="Nota" aria-label={`Nota de ${l.nome}`} onChange={(ev) => atualizar((e) => alterarLembrete(e, l.id, { nota: ev.target.value }))} />
                {apagar === l.id ? (
                  <button className="botao perigo pequeno" onClick={() => atualizar((e) => removerLembrete(e, l.id))}>
                    Apagar
                  </button>
                ) : (
                  <button className="apagar" aria-label={`Apagar ${l.nome}`} onClick={() => setApagar(l.id)}>
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
          <form
            className="cfg-lista cfg-nova lembrete-cfg"
            onSubmit={(ev) => {
              ev.preventDefault()
              atualizar((e) => novoLembrete(e, lembrete.nome, lembrete.nota))
              setLembrete({ nome: '', nota: '' })
            }}
          >
            <input className="filtro" value={lembrete.nome} onChange={(ev) => setLembrete({ ...lembrete, nome: ev.target.value })} placeholder="Novo lembrete" aria-label="Novo lembrete" />
            <input className="filtro" value={lembrete.nota} onChange={(ev) => setLembrete({ ...lembrete, nota: ev.target.value })} placeholder="Nota" aria-label="Nota do novo lembrete" />
            <button className="botao pequeno" disabled={!lembrete.nome.trim()}>
              +
            </button>
          </form>
        </section>
      </div>
      <NovoConcurso />
    </>
  )
}
