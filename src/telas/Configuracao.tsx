import { useState, type FormEvent } from 'react'
import { AbasAjustes } from '../componentes/AbasAjustes'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { Numero } from '../componentes/CamposMateria'
import { alterarLembrete, alterarParametros, novoLembrete, removerLembrete, removerProva, salvarProva, validarDivisao } from '../dominio/config'
import { ritmoEstimado, tempoDoGiro } from '../dominio/giro'
import type { Materia, NivelExperiencia, Parametros } from '../dominio/tipos'
import { provaNaHoje, provasDoPlano } from '../dominio/cartaoProva'

const NIVEIS: NivelExperiencia[] = ['Iniciante', 'Intermediário', 'Avançado']
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const virgula = (v: number, casas = 1) => String(Math.round(v * 10 ** casas) / 10 ** casas).replace('.', ',')

export function Configuracao() {
  const { estado, atualizar } = useEstado()
  const p = estado.parametros
  const par = (patch: Partial<Parametros>) => atualizar((e) => alterarParametros(e, patch))
  const tempo = tempoDoGiro(p)
  const erroDivisao = validarDivisao(p)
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
    if (!prova.nome.trim()) return
    atualizar((e) => salvarProva(e, prova))
    setProva({ nome: '', banca: '', data: '' })
  }

  return (
    <>
      <AbasAjustes />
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
          <span className="discreto">
            {doGiro.length} no giro · {fora.length} fora
          </span>
        </div>
        <p className="discreto cfg-nota">
          Nome, nível, peso no edital, tópicos e registros de cada matéria agora ficam na tela Matérias. As metas saem sozinhas do peso no edital e da
          dificuldade; a ordem do ciclo muda na tela do Giro.
        </p>
        <Link className="botao secundario" to="/materias">
          Abrir Matérias
        </Link>
      </section>

      <div className="grade duas" style={{ marginTop: 14 }}>
        <section className="cartao">
          <div className="secao-titulo">
            <h2>Provas</h2>
          </div>
          <p className="discreto">Ainda sem edital? Cadastre a prova sem data: ela fica como pré-edital na tela Hoje até você marcar o dia.</p>
          <ProvasNaTelaHoje />
          <ul className="cfg-lista">
            {estado.provas.map((pr) => (
              <li key={pr.id} className="prova-cfg">
                <input className="filtro" value={pr.nome} aria-label="Nome da prova" onChange={(ev) => atualizar((e) => salvarProva(e, { ...pr, nome: ev.target.value }))} />
                <input className="filtro curto" value={pr.banca} aria-label="Banca" onChange={(ev) => atualizar((e) => salvarProva(e, { ...pr, banca: ev.target.value }))} />
                <input
                  className="filtro"
                  type="date"
                  value={pr.data}
                  aria-label="Data da prova (vazia = pré-edital)"
                  title="Deixe sem data enquanto o edital não sai (pré-edital)"
                  onChange={(ev) => atualizar((e) => salvarProva(e, { ...pr, data: ev.target.value }))}
                />
                <label className="alternar prova-na-hoje" title="Mostrar a contagem desta prova na tela Hoje">
                  <input
                    type="checkbox"
                    checked={provaNaHoje(pr, estado.parametros.concurso)}
                    onChange={(ev) => atualizar((e) => salvarProva(e, { ...pr, naHoje: ev.target.checked }))}
                  />
                  <span>na Hoje</span>
                </label>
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
            <input className="filtro" type="date" value={prova.data} onChange={(ev) => setProva({ ...prova, data: ev.target.value })} aria-label="Data da nova prova (vazia = pré-edital)" title="Deixe sem data enquanto o edital não sai (pré-edital)" />
            <button className="botao pequeno" disabled={!prova.nome.trim()}>
              +
            </button>
          </form>
        </section>

        <section className="cartao">
          <div className="secao-titulo">
            <h2>Lembretes do giro</h2>
          </div>
          <p className="discreto">Tarefas fora das matérias, marcadas na tela Hoje. Voltam desmarcadas quando você fecha o giro.</p>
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
      <section className="cartao" style={{ marginTop: 14 }}>
        <div className="secao-titulo">
          <h2>Outro edital?</h2>
        </div>
        <p className="discreto cfg-nota">
          Cada edital pode ter o seu plano de estudo, com matérias, giro e histórico separados. Crie, troque ou apague planos na tela Planos.
        </p>
        <Link className="botao secundario" to="/planos">
          Abrir Planos
        </Link>
      </section>
    </>
  )
}

/** Explica a caixa "na Hoje" das provas. */
function ProvasNaTelaHoje() {
  const { estado } = useEstado()
  if (estado.provas.length === 0) return null
  const na = provasDoPlano(estado.provas, estado.parametros.concurso)
  return (
    <p className="discreto">
      Marque <b>na Hoje</b> nas provas que devem aparecer na tela Hoje.{' '}
      {na.length ? (
        <>
          Hoje aparecem: <b>{na.map((p) => p.nome).join(', ')}</b>.
        </>
      ) : (
        'Nenhuma marcada: o plano aparece como pré-edital.'
      )}
    </p>
  )
}
