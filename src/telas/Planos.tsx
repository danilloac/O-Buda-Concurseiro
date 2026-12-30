import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { estadoInicial } from '../dados/inicial'
import { IntroTela } from '../componentes/Ajuda'
import { contagemRegressiva } from '../dominio/datas'
import { hojeDoApp } from '../dados/hoje'
import { CORTE_FACILIDADE } from '../dominio/giro'
import {
  apagarPlano,
  baseHistorica,
  colocarEmEspera,
  planoNovo,
  renomearPlano,
  resumoDoPlano,
  retomarPlano,
  todosOsPlanos,
  trocarPlano,
  type UsoHistorico,
} from '../dominio/planos'

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

/** Planos de estudo: um por edital, cada um com matérias, giro e histórico próprios. */
export function Planos() {
  const { cofre, atualizarCofre } = useEstado()
  const hoje = hojeDoApp()
  const todos = todosOsPlanos(cofre).map((e, i) => resumoDoPlano(e, i === 0, hoje))
  const planos = [...todos.filter((p) => !p.emEspera), ...todos.filter((p) => p.emEspera)]
  // Para pôr o plano ativo em espera é preciso outro plano que não esteja em espera para ficar no lugar.
  const substitutos = todos.filter((p) => !p.ativo && !p.emEspera)
  const [criando, setCriando] = useState(false)
  const [apagar, setApagar] = useState<string | null>(null)
  const [renomear, setRenomear] = useState<{ id: string; nome: string } | null>(null)
  const [pausar, setPausar] = useState<{ id: string; novoAtivo: string } | null>(null)
  const ir = useNavigate()

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Um plano para cada edital</div>
          <h1>Planos de estudo</h1>
        </div>
        {!criando && (
          <button type="button" className="botao" onClick={() => setCriando(true)}>
            + Novo plano
          </button>
        )}
      </header>
      <IntroTela id="planos" titulo="Estudando mais de um edital?">
        <p>
          Cada plano tem as próprias matérias, ciclo, edital, histórico e metas. O app mostra sempre o plano ativo; troque aqui ou no seletor do menu. As
          leituras do Tec entram no plano ativo e também nos outros, nas matérias que eles já têm.
        </p>
        <p>
          <b>Em espera</b> guarda um plano sem misturar: ele não aparece no Hoje, não conta no foco de vários concursos e não pode ser o ativo. Nada é apagado, e ao retomar ele volta como estava. Para
          editar um plano em espera, retome-o primeiro.
        </p>
      </IntroTela>

      {criando && <NovoPlano fechar={() => setCriando(false)} criado={(emEspera, paraEdital) => (setCriando(false), emEspera ? undefined : ir(paraEdital ? '/importar?ia=1&novo=1' : '/materias'))} />}

      <div className="planos-lista">
        {planos.map((p) => (
          <section key={p.id} className={`cartao plano-cartao${p.ativo ? ' ativo' : ''}${p.emEspera ? ' em-espera' : ''}`}>
            <div className="mc-topo">
              {renomear?.id === p.id ? (
                <form
                  className="cfg-add"
                  style={{ margin: 0, padding: 0, border: 0, flex: 1 }}
                  onSubmit={(ev) => {
                    ev.preventDefault()
                    if (renomear.nome.trim()) atualizarCofre((c) => renomearPlano(c, p.id, renomear.nome.trim()))
                    setRenomear(null)
                  }}
                >
                  <input className="filtro" autoFocus value={renomear.nome} onChange={(ev) => setRenomear({ ...renomear, nome: ev.target.value })} aria-label="Nome do plano" />
                  <button className="botao pequeno">Salvar</button>
                </form>
              ) : (
                <b>{p.nome}</b>
              )}
              {p.ativo && <span className="chip primaria">ativo</span>}
              {p.emEspera && <span className="chip">Em espera</span>}
            </div>
            <span className="discreto">
              Ciclo {p.giro}
              {p.proximaProva ? ` · ${p.proximaProva.nome} em ${dm(p.proximaProva.data)} (${contagemRegressiva(p.proximaProva.data, hoje).dias} dias)` : ' · sem prova marcada'}
            </span>
            <span className="mc-numeros">
              <span>
                <b>{p.noGiro}</b>
                <small>no ciclo</small>
              </span>
              <span>
                <b>{p.itensEdital}</b>
                <small>tópicos</small>
              </span>
              <span>
                <b>{p.questoes}</b>
                <small>questões</small>
              </span>
              <span>
                <b>{p.sessoes}</b>
                <small>sessões</small>
              </span>
            </span>
            {p.emEspera && <span className="discreto">Guardado sem mexer nos outros planos. As leituras do Tec continuam entrando nas matérias dele para não se perderem.</span>}
            {pausar?.id === p.id ? (
              <div className="plano-acoes">
                <label className="eg-select">
                  <span>Qual plano fica ativo no lugar de “{p.nome}”?</span>
                  <select value={pausar.novoAtivo} onChange={(ev) => setPausar({ id: p.id, novoAtivo: ev.target.value })} aria-label="Plano que fica ativo">
                    {substitutos.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="botao secundario pequeno" onClick={() => setPausar(null)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="botao pequeno"
                  onClick={() => {
                    atualizarCofre((c) => colocarEmEspera(c, p.id, pausar.novoAtivo))
                    setPausar(null)
                  }}
                >
                  Pôr em espera
                </button>
              </div>
            ) : apagar === p.id ? (
              <div className="plano-acoes">
                <span>Apagar “{p.nome}” com tudo que tem? Não dá para desfazer.</span>
                <button type="button" className="botao secundario pequeno" onClick={() => setApagar(null)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="botao perigo pequeno"
                  onClick={() => {
                    atualizarCofre((c) => apagarPlano(c, p.id))
                    setApagar(null)
                  }}
                >
                  Apagar plano
                </button>
              </div>
            ) : (
              <div className="plano-acoes">
                {!p.ativo && !p.emEspera && (
                  <button type="button" className="botao pequeno" onClick={() => (atualizarCofre((c) => trocarPlano(c, p.id)), ir('/'))}>
                    Usar este plano
                  </button>
                )}
                {p.emEspera && (
                  <>
                    <button type="button" className="botao pequeno" onClick={() => atualizarCofre((c) => retomarPlano(c, p.id))}>
                      Retomar
                    </button>
                    <button
                      type="button"
                      className="botao secundario pequeno"
                      onClick={() => (atualizarCofre((c) => trocarPlano(retomarPlano(c, p.id), p.id)), ir('/'))}
                    >
                      Retomar e usar
                    </button>
                  </>
                )}
                {!p.emEspera && (
                  <button
                    type="button"
                    className="botao secundario pequeno"
                    disabled={p.ativo && substitutos.length === 0}
                    title={p.ativo && substitutos.length === 0 ? 'Precisa haver outro plano, fora da espera, para ficar ativo' : 'Guardar sem misturar com os outros'}
                    onClick={() => (p.ativo ? setPausar({ id: p.id, novoAtivo: substitutos[0]?.id ?? '' }) : atualizarCofre((c) => colocarEmEspera(c, p.id)))}
                  >
                    Pôr em espera
                  </button>
                )}
                <button type="button" className="botao secundario pequeno" onClick={() => setRenomear({ id: p.id, nome: p.nome })}>
                  Renomear
                </button>
                {planos.length > 1 && !(p.ativo && substitutos.length === 0) ? (
                  <button type="button" className="link-discreto perigo-link" onClick={() => setApagar(p.id)}>
                    Apagar
                  </button>
                ) : (
                  <span className="discreto" style={{ fontSize: 12 }}>
                    {planos.length > 1 ? 'Plano ativo: deixe outro ativo antes de apagar este.' : 'Único plano: crie outro antes de apagar este.'}
                  </span>
                )}
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  )
}

const OPCOES_HISTORICO: { valor: UsoHistorico; titulo: string; texto: string }[] = [
  {
    valor: 'balancear',
    titulo: 'Usar meu histórico só para balancear',
    texto: `O acerto de cada matéria já define Facilidade ou Dificuldade (corte de ${Math.round(CORTE_FACILIDADE * 100)}%) desde o primeiro dia. O Log do plano novo começa vazio.`,
  },
  {
    valor: 'trazer',
    titulo: 'Trazer meu histórico de questões',
    texto: 'Copia todas as questões resolvidas para o plano novo: balanceia as matérias e aparece no Painel, no Raio-X e nos tópicos.',
  },
  {
    valor: 'nao',
    titulo: 'Começar sem histórico',
    texto: 'Toda matéria começa como Facilidade até ter questões no plano novo.',
  },
]

const SEM_DADOS = '__sem_dados__'

function NovoPlano({ fechar, criado }: { fechar: () => void; criado: (emEspera: boolean, paraEdital: boolean) => void }) {
  const { cofre, atualizarCofre } = useEstado()
  const planos = todosOsPlanos(cofre)
  const [nome, setNome] = useState('')
  const [origemId, setOrigemId] = useState(SEM_DADOS)
  const [copiarMaterias, setCopiarMaterias] = useState(false)
  const [copiarParametros, setCopiarParametros] = useState(true)
  const [deixarEmEspera, setDeixarEmEspera] = useState(false)
  const semDados = origemId === SEM_DADOS
  // Sem aproveitar dados: o plano nasce a partir de um estado vazio, sem nada de outro plano.
  const origem = semDados ? estadoInicial() : (planos.find((p) => p.planoId === origemId) ?? cofre.atual)
  const base = baseHistorica(origem)
  const temHistorico = !semDados && base.length > 0
  const [historico, setHistorico] = useState<UsoHistorico>(temHistorico ? 'balancear' : 'nao')
  const resolvidas = base.reduce((s, b) => s + b.resolvidas, 0)
  const acertos = base.reduce((s, b) => s + b.acertos, 0)

  const caixa = (ativo: boolean, muda: () => void, texto: string) => (
    <button type="button" className={`check${ativo ? ' feito' : ''}`} aria-pressed={ativo} onClick={muda}>
      <span className="caixa">{ativo ? '✓' : ''}</span> {texto}
    </button>
  )

  const criar = () => {
    const novo = planoNovo(origem, { nome, origemId, copiarMaterias: !semDados && copiarMaterias, copiarParametros: !semDados && copiarParametros, historico: temHistorico ? historico : 'nao' }, hojeDoApp(), estadoInicial().parametros)
    if (deixarEmEspera) {
      // Entra guardado: o plano ativo continua o mesmo e o novo não se mistura com nada.
      atualizarCofre((c) => ({ ...c, outros: [...c.outros, { ...novo, emEspera: true }] }))
      criado(true, false)
    } else {
      atualizarCofre((c) => ({ ...c, atual: novo, outros: [...c.outros, c.atual] }))
      criado(false, semDados)
    }
  }

  return (
    <section className="cartao formulario novo-plano" style={{ marginBottom: 16 }}>
      <h2>Novo plano de estudo</h2>
      <label className="campo">
        <span>Nome do concurso ou edital</span>
        <input autoFocus value={nome} onChange={(ev) => setNome(ev.target.value)} placeholder="Ex.: TRF 3 – Analista de TI" />
      </label>
      {(
        <label className="campo">
          <span>Aproveitar dados de</span>
          <select value={origemId} onChange={(ev) => setOrigemId(ev.target.value)}>
            <option value={SEM_DADOS}>Não aproveitar dados</option>
            {planos.map((p) => (
              <option key={p.planoId} value={p.planoId}>
                {p.parametros.concurso}
              </option>
            ))}
          </select>
        </label>
      )}
      {semDados ? (
        <p className="discreto cfg-nota">O plano nasce vazio e abre direto no assistente do edital por IA externa: sem edital, matérias, registros, erros, revisões, provas nem fontes de outro plano. Os outros planos não mudam.</p>
      ) : (<>
      <div className="checks">
        {caixa(copiarParametros, () => setCopiarParametros((v) => !v), 'Mesmas horas por dia e divisão do tempo')}
        {caixa(copiarMaterias, () => setCopiarMaterias((v) => !v), `Copiar as ${origem.materias.length} matérias de “${origem.parametros.concurso}”`)}
      </div>
      {!copiarMaterias && <p className="discreto cfg-nota">Sem copiar, o plano começa sem matérias: importe o edital ou cadastre na tela Matérias.</p>}

      <div className="campo">
        <span>Seu histórico de resolução de questões</span>
        {temHistorico ? (
          <>
            <p className="discreto cfg-nota" style={{ margin: '0 0 6px' }}>
              “{origem.parametros.concurso}” tem {resolvidas} questões em {base.length} matérias ({Math.round((acertos / resolvidas) * 100)}% de acerto). As matérias do plano
              novo com o mesmo nome aproveitam esse acerto.
            </p>
            <div className="opcoes-historico" role="radiogroup" aria-label="O que fazer com o histórico">
              {OPCOES_HISTORICO.map((o) => (
                <button key={o.valor} type="button" role="radio" aria-checked={historico === o.valor} className="opcao-radio" onClick={() => setHistorico(o.valor)}>
                  <span className="bolinha" aria-hidden="true" />
                  <span>
                    <b>{o.titulo}</b>
                    <small>{o.texto}</small>
                  </span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="discreto cfg-nota">Ainda não há questões registradas para aproveitar. As matérias começam como Facilidade até ter questões.</p>
        )}
      </div>
      </>)}

      <div className="checks">
        {caixa(deixarEmEspera, () => setDeixarEmEspera((v) => !v), 'Deixar em espera (não vira o plano ativo)')}
      </div>
      {deixarEmEspera && <p className="discreto cfg-nota">O plano fica guardado e o ativo continua o mesmo. Para montar o edital e as matérias dele, retome-o quando for a hora.</p>}

      <div className="acoes-form">
        <button type="button" className="botao secundario" onClick={fechar}>
          Cancelar
        </button>
        <button type="button" className="botao" disabled={!nome.trim()} onClick={criar}>
          {deixarEmEspera ? 'Criar em espera' : 'Criar e abrir'}
        </button>
      </div>
    </section>
  )
}
