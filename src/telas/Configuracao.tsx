import { diasParada } from '../dominio/ritmoMaterias'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { Numero } from '../componentes/CamposMateria'
import { alterarLembrete, alterarParametros, novoLembrete, removerLembrete, removerProva, salvarProva, validarDivisao } from '../dominio/config'
import { faixaAutomatica, faixaDeErros, faixaDeRevisao, metasDoGiro, PASSADAS_CURTAS, ritmoEstimado, tamanhoDaPassada, tempoDoGiro } from '../dominio/giro'
import { TresTempos } from '../componentes/TresTempos'
import type { FaixaMeta, Materia, NivelExperiencia, Parametros } from '../dominio/tipos'
import { provasDoPlano } from '../dominio/cartaoProva'

const NIVEIS: NivelExperiencia[] = ['Iniciante', 'Intermediário', 'Avançado']
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const virgula = (v: number, casas = 1) => String(Math.round(v * 10 ** casas) / 10 ** casas).replace('.', ',')

/** Mínimo, ideal e máximo da semana de uma frente (caderno de erros ou revisão): automático ou à mão. */
function MetaDaFrente({
  nome,
  auto,
  atual,
  manual,
  onManual,
}: {
  nome: string
  auto: FaixaMeta
  atual: FaixaMeta
  manual: FaixaMeta | null
  onManual: (f: FaixaMeta | null) => void
}) {
  const campo = (q: keyof FaixaMeta, rotulo: string) => (
    <Numero rotulo={rotulo} valor={manual![q]} passo={5} max={6000} onValor={(v) => onManual({ ...manual!, [q]: v })} sufixo="min" />
  )
  return (
    <div className="cfg-meta-frente">
      <div className="cfg-meta-cabeca">
        <strong>{nome}</strong>
        <TresTempos faixa={atual} destaque="ideal" />
      </div>
      <button className={`check${manual ? ' feito' : ''}`} aria-pressed={!!manual} onClick={() => onManual(manual ? null : atual)}>
        <span className="caixa">{manual ? '✓' : ''}</span> Definir à mão
      </button>
      {manual ? (
        <div className="linha-campos">
          {campo('minimo', 'Mínimo')}
          {campo('ideal', 'Ideal')}
          {campo('maximo', 'Máximo')}
        </div>
      ) : (
        <p className="discreto cfg-nota">
          Automático pelo % da divisão: ideal {auto.ideal} min na semana, mínimo 60% e máximo 140%.
        </p>
      )}
    </div>
  )
}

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
      <header className="topo">
        <div>
          <div className="sobre">Formulário e configuração inicial</div>
          <h1>Configuração</h1>
        </div>
        <span className="chip primaria">1 giro = {virgula(tempo.total / 60)}h{p.tempoGiroManual === null ? ' (uma semana das suas horas)' : ''}</span>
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
          <Numero rotulo="Avisar matéria parada depois de" valor={diasParada(p)} passo={1} min={2} max={30} onValor={(v) => par({ diasMateriaParada: v })} sufixo="dias" />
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
          <div className="campo">
            <span id="cfg-tamanho-giro">Tamanho do giro</span>
            <div className="segmentado" role="radiogroup" aria-labelledby="cfg-tamanho-giro">
              <button role="radio" aria-checked={p.tempoGiroManual === null} className={p.tempoGiroManual === null ? 'ativo' : ''} onClick={() => par({ tempoGiroManual: null })}>
                Pelas horas da semana
              </button>
              <button
                role="radio"
                aria-checked={p.tempoGiroManual !== null}
                className={p.tempoGiroManual !== null ? 'ativo' : ''}
                onClick={() => par({ tempoGiroManual: p.tempoGiroManual ?? tempo.semanalAuto })}
              >
                Horas totais do giro
              </button>
            </div>
          </div>
          {p.tempoGiroManual !== null ? (
            <>
              <Numero
                rotulo="Horas para fechar o giro"
                valor={Math.round((p.tempoGiroManual / 60) * 100) / 100}
                passo={1}
                min={1}
                max={200}
                onValor={(v) => par({ tempoGiroManual: Math.round(v * 60) })}
                sufixo="h"
              />
              <p className="discreto cfg-nota">
                Sem horas fixas por semana? Informe o tempo aproximado que você quer para fechar o giro, em qualquer ritmo. Cada matéria recebe a sua fatia pelo
                peso, e o giro fecha quando você cumpre as metas, seja em 4 dias ou em 12. As horas de cada dia acima servem só para o plano de Hoje.
              </p>
            </>
          ) : (
            <p className="discreto cfg-nota">
              O giro tem o tamanho das horas da semana acima ({virgula(tempo.semanalAuto / 60)}h). Se você não tem horas definidas por semana, escolha &quot;Horas
              totais do giro&quot; e diga quanto tempo quer para fechá-lo.
            </p>
          )}
          <p className="discreto cfg-nota">
            Por giro: {tempo.ineditas} min de inéditas (repartidos pelo peso e pela dificuldade de cada matéria), {tempo.revisao} min de revisão e {tempo.erros} min de
            caderno de erros. No dia, a mesma divisão vale para as horas de hoje.
          </p>
        </section>
      </div>

      <section className="cartao formulario" style={{ marginTop: 14 }}>
        <div className="secao-titulo">
          <h2>Metas da semana: caderno de erros e revisão</h2>
        </div>
        <p className="discreto cfg-nota">
          Como as matérias, cada um tem mínimo, ideal e máximo. Batidos todos os mínimos, o Próximo passa a sugerir as matérias mais difíceis rumo ao
          ideal, alternando com caderno de erros e revisão; depois, rumo ao máximo. Tudo no máximo, ele sugere descanso.
        </p>
        <div className="cfg-metas-frentes">
          <MetaDaFrente
            nome="Caderno de erros"
            auto={faixaAutomatica(tempo.erros)}
            atual={faixaDeErros(p)}
            manual={p.metasErros ?? null}
            onManual={(f) => par({ metasErros: f })}
          />
          <MetaDaFrente
            nome="Revisão"
            auto={faixaAutomatica(tempo.revisao)}
            atual={faixaDeRevisao(p)}
            manual={p.metasRevisao ?? null}
            onManual={(f) => par({ metasRevisao: f })}
          />
        </div>
      </section>

      <CiclosCurtos />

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
              <li key={pr.id}>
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

/** Diz quais provas aparecem na tela Hoje: só as do plano ativo, pelo nome. */
function ProvasNaTelaHoje() {
  const { estado } = useEstado()
  const plano = estado.parametros.concurso.trim()
  if (!plano || estado.provas.length === 0) return null
  const doPlano = provasDoPlano(estado.provas, plano)
  const outras = estado.provas.filter((p) => !doPlano.includes(p))
  if (outras.length === 0) return null
  return (
    <p className="discreto">
      A tela Hoje mostra só as provas do plano <b>{plano}</b>
      {doPlano.length > 0 ? (
        <>
          : <b>{doPlano.map((p) => p.nome).join(', ')}</b>.
        </>
      ) : (
        <>. Nenhuma prova tem esse nome, então o plano aparece como pré-edital.</>
      )}{' '}
      Ficam só aqui: {outras.map((p) => p.nome).join(', ')}. Para uma prova aparecer, use no nome dela o nome do plano (troque o nome do plano em{' '}
      <Link to="/planos">Planos</Link>).
    </p>
  )
}

/** "Prefiro ciclos curtos": passadas de 5, 10 ou 15 min pela matéria, sem mudar as metas. */
function CiclosCurtos() {
  const { estado, atualizar } = useEstado()
  const tamanho = tamanhoDaPassada(estado.parametros)
  const escolher = (n: number | null) => atualizar((e) => alterarParametros(e, { passadaCurta: n }))
  // Exemplo com uma matéria de verdade do giro (a de ideal mais perto de 30 min).
  const metas = metasDoGiro(estado)
  const exemplo = estado.giro.ordem
    .map((id) => ({ m: estado.materias.find((x) => x.id === id), meta: metas.get(id) }))
    .filter((x): x is { m: Materia; meta: NonNullable<typeof x.meta> } => !!x.m && !!x.meta && x.meta.ideal > 0)
    .sort((a, b) => Math.abs(a.meta.ideal - 30) - Math.abs(b.meta.ideal - 30))[0]
  const n = tamanho ?? 10
  return (
    <section className="cartao formulario" style={{ marginTop: 14 }}>
      <div className="secao-titulo">
        <h2>Ciclos curtos</h2>
      </div>
      <p className="discreto cfg-nota">
        Para dias de pequenas brechas: em vez de fazer a matéria de uma vez, o Próximo e o plano de Hoje dividem o tempo dela em passadas curtas e voltam a
        ela mais vezes até fechar o giro. O tempo de cada matéria (mínimo, ideal e máximo) continua o mesmo.
      </p>
      <button className={`check${tamanho ? ' feito' : ''}`} aria-pressed={!!tamanho} onClick={() => escolher(tamanho ? null : 10)}>
        <span className="caixa">{tamanho ? '✓' : ''}</span> Prefiro ciclos curtos
      </button>
      {tamanho && (
        <div className="cfg-passadas">
          <span id="cfg-passada">Cada passada</span>
          <div className="segmentado" role="radiogroup" aria-labelledby="cfg-passada">
            {PASSADAS_CURTAS.map((v) => (
              <button key={v} role="radio" aria-checked={tamanho === v} className={tamanho === v ? 'ativo' : ''} onClick={() => escolher(v)}>
                {v} min
              </button>
            ))}
          </div>
        </div>
      )}
      {exemplo && (
        <p className="discreto cfg-nota">
          Exemplo: {exemplo.m.nome} tem {exemplo.meta.ideal} min de ideal no giro. Com passadas de {n} min, são{' '}
          {Math.ceil(exemplo.meta.ideal / n)} passadas pela matéria
          {exemplo.meta.minimo > 0 ? ` (${Math.ceil(exemplo.meta.minimo / n)} até o mínimo de ${exemplo.meta.minimo} min)` : ''}.
        </p>
      )}
    </section>
  )
}
