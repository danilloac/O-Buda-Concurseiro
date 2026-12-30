import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { faixaAcerto, fmtPct } from '../dominio/log'
import { ondeGanhoMaisPontos, topicosSemLigacao, MINIMO_QUESTOES_PONTOS, type LinhaPontos } from '../dominio/pontos'
import type { Assunto } from '../dominio/dominioAssunto'
import { assuntosQueMaisElevam, projetarNota, type Cenario, type Projecao } from '../dominio/projecaoNota'
import { adicionarNaRevisao, estaNaRevisao } from '../dominio/revisao'
import { EstrategiaDeTempoProva } from '../componentes/EstrategiaDeTempoProva'
import { alterarRegras, calcularNota, COBERTURA_CONCLUSIVA, estruturaDaProva, fmtNota, fmtQ, notasPorGiro, ondeRendeMais, regrasDe, type BlocoNota, type LinhaNota, type NotaDoGiro } from '../dominio/notaSimulada'
import type { RegraBloco, RegrasNota } from '../dominio/tipos'
import { IntroTela } from '../componentes/Ajuda'
import { EstadoDominio } from '../componentes/EstadoDominio'
import { GraficoLinha, type Ponto } from '../componentes/Graficos'
import { IconeConfig } from '../componentes/Icones'
import { useAoAbrir } from '../componentes/useAoAbrir'
import { RegrasPorPrompt } from '../componentes/RegrasPorPrompt'
import { PorConcurso } from '../componentes/PorConcurso'
import { concursosDoPlano } from '../dominio/quadroConcurso'

const ddmm = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '')
const COTAS = ['PcD', 'Negros(as)', 'Indígenas', 'Quilombolas']

/** Número de um campo (vírgula ou ponto); vazio = null. */
const lerNumero = (v: string): number | null => {
  const t = v.replace(',', '.').trim()
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

export function NotaSimulada() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const [eSe, setESe] = useState<Record<string, number>>({})
  const [regrasAbertas, setRegrasAbertas] = useState(false)
  const regras = regrasDe(estado)
  const res = useMemo(() => calcularNota(estado, hoje, eSe), [estado, hoje, eSe])
  const estrutura = useMemo(() => estruturaDaProva(estado, hoje), [estado, hoje])
  const simulando = Object.keys(eSe).length > 0
  const real = useMemo(() => (simulando ? calcularNota(estado, hoje) : null), [estado, hoje, simulando])
  const meta = estado.parametros.metaAcerto
  const rende = ondeRendeMais(res)
  const historico = useMemo(() => notasPorGiro(estado, hoje), [estado, hoje])
  // O ranking usa sempre o acerto real (sem o "e se"), para não mudar enquanto se simula.
  const pontos = useMemo(() => ondeGanhoMaisPontos(estado, real ?? res), [estado, real, res])
  const semLigacao = useMemo(() => topicosSemLigacao(estado), [estado])
  const doGiro = regras.acertoDe === 'giro'
  const agregado = concursosDoPlano(estado).length >= 2
  const [nMelhorias, setNMelhorias] = useState(0)
  const melhorias = useMemo(() => assuntosQueMaisElevam(estado, hoje, nMelhorias), [estado, hoje, nMelhorias])
  const projecao = useMemo(() => projetarNota(estado, hoje, melhorias), [estado, hoje, melhorias])
  const topAssuntos = useMemo(() => assuntosQueMaisElevam(estado, hoje, 30), [estado, hoje])
  const comCota = regras.cota !== null && regras.notaMinima !== null

  const mudaESe = (id: string, v: number | null) =>
    setESe((x) => {
      const n = { ...x }
      if (v === null) delete n[id]
      else n[id] = Math.min(100, Math.max(0, v)) / 100
      return n
    })

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Projeção da prova objetiva</div>
          <h1>Nota simulada</h1>
        </div>
        <button type="button" className="botao secundario" onClick={() => setRegrasAbertas(true)}>
          <IconeConfig /> Regras do edital
        </button>
      </header>
      <IntroTela id="nota-simulada" titulo="Quanto você tiraria se a prova fosse hoje">
        <p>
          O app pega o seu acerto em cada matéria nas questões feitas neste ciclo, distribui as questões da prova pelo edital e aplica as regras de pontuação (peso de cada bloco, nota mínima e
          corte). Mude o % de uma matéria para simular "e se eu subir para 80%?". Para lançar uma prova que você fez, use{' '}
          <Link to="/simulados">Simulados</Link>.
        </p>
      </IntroTela>

      {res.blocos.length === 0 ? (
        <section className="cartao vazio-grande">
          <h2>Nenhuma matéria da prova objetiva</h2>
          <p className="discreto">Monte o edital com uma IA ou cadastre as matérias com as questões de cada uma para simular a nota.</p>
          <Link className="botao" to="/importar?ia=1">
            Montar o edital com uma IA
          </Link>
        </section>
      ) : (
        <>
          <section className={`cartao ns-hero ${res.situacao}`} aria-label="Nota estimada">
            <div className="ns-nota">
              <span className="kpi-rotulo">{agregado ? `Índice agregado do plano${doGiro ? ` · Ciclo ${estado.giro.numero}` : ''}` : doGiro ? `Nota do Ciclo ${estado.giro.numero}` : 'Nota com todo o histórico'}</span>
              <div className="ns-numero">
                <b>{fmtNota(res.nota)}</b>
                <span>de 10</span>
              </div>
              {real && (
                <span className="ns-real">
                  Com o seu acerto real: <b>{fmtNota(real.nota)}</b>
                </span>
              )}
              {res.pontos !== null && (
                <span className="discreto">
                  ≈ {fmtQ(res.pontos)} de {fmtQ(res.pontosMax)} pontos (acertos × peso)
                </span>
              )}
            </div>
            <div className="ns-situacao">
              <Situacao r={res} />
              <Regua nota={res.nota} corte={res.corte} ampla={comCota ? regras.notaMinima : null} />
              <p className="discreto ns-cobertura">
                {res.cobertas > 0 ? (
                  <>
                    <b>Nota sobre os conteúdos avaliados:</b> {fmtNota(res.nota)}, com {fmtQ(res.cobertas)} de {fmtQ(res.questoes)} questões medidas ({Math.round(res.cobertura * 100)}% da prova).
                    {res.semDados.length > 0 && (
                      <>
                        {' '}
                        <b>Prova completa, em cenários (não é um intervalo):</b> sem pontuar no que falta, {fmtNota(res.notaPior)}; se o que falta render como o medido, {fmtNota(res.nota)} (suposição, não previsão){res.notaTeto !== null && <>; acertando tudo o que falta, {fmtNota(res.notaTeto)} (teto teórico)</>}.
                      </>
                    )}
                    {' '}{agregado ? 'Composição estimada do plano, não é uma prova real:' : 'Total de'} {fmtQ(res.questoes)} questões: {fmtQ(estrutura.informadas)} informadas em Matérias
                    {estrutura.questoes - estrutura.informadas > 0.05 && <> e {fmtQ(estrutura.questoes - estrutura.informadas)} previstas pelas provas anteriores ou ajustadas pelas regras do bloco</>}.
                  </>
                ) : (
                  'Resolva questões no app (ou simule um % abaixo) para ver a projeção.'
                )}
              </p>
            </div>
          </section>

          {concursosDoPlano(estado).length > 0 && (
            <>
              <p className="discreto ns-nota-rodape">
                {agregado ? (<>O número de cima é um <b>índice agregado de estratégia</b> do plano todo, com um quadro único de questões e uma regra só: não é a nota de uma prova real. As prioridades do dia usam o quadro e a regra de cada concurso.</>) : (<>A nota de cima é a do <b>plano todo</b>, com um quadro único de questões e uma regra só.</>)} Cada concurso tem a sua nota, com o quadro e a regra dele, logo abaixo.
              </p>
              <PorConcurso />
            </>
          )}

          <div className="ns-barra">
            <div className="campo">
              <span id="ns-fonte">Acerto das questões de</span>
              <div className="segmentado mini" role="radiogroup" aria-labelledby="ns-fonte">
                {(
                  [
                    ['giro', `Ciclo ${estado.giro.numero} (desde ${ddmm(estado.giro.inicio)})`],
                    ['tudo', 'Todo o histórico'],
                  ] as const
                ).map(([v, t]) => (
                  <button key={v} role="radio" aria-checked={regras.acertoDe === v} className={regras.acertoDe === v ? 'ativo' : ''} onClick={() => atualizar((e) => alterarRegras(e, { acertoDe: v }))}>
                    {t}
                  </button>
                ))}
              </div>
            </div>
            {simulando && (
              <button type="button" className="botao secundario pequeno" onClick={() => setESe({})}>
                Voltar ao acerto real
              </button>
            )}
          </div>

          {projecao && <Cenarios p={projecao} corte={res.corte} corteNome={res.corteNome} n={nMelhorias} setN={setNMelhorias} />}

          <GanhoPorTopico
            assuntos={topAssuntos}
            linhas={pontos}
            rende={res.nota !== null ? rende : []}
            meta={meta}
            semLigacao={semLigacao.length}
            questoesSemLigacao={semLigacao.reduce((t, x) => t + x.resolvidas, 0)}
            simulados={eSe}
            simular={(l) => l.pctMateriaSimulado !== null && mudaESe(l.materiaId, Math.round(l.pctMateriaSimulado * 1000) / 10)}
            naRevisao={(l) => estaNaRevisao(estado.revisao, l.materia, l.topico)}
            mandarParaRevisao={(l) => atualizar((e) => adicionarNaRevisao(e, { materia: l.materia, topico: l.topico, acumulado: l.pct }, hojeDoApp()))}
          />

          {res.blocos.map((b) => (
            <Bloco key={b.nome} b={b} meta={meta} mudaESe={mudaESe} anula={regras.anulaErrada} />
          ))}

          <EstrategiaDeTempoProva blocos={res.blocos} projecao={projecao} />

          <Historico giros={historico} corte={res.corte} />

          {res.semDados.length > 0 && (
            <p className="discreto ns-nota-rodape">
              <b>Sem dados ainda (fora do cálculo):</b> {res.semDados.map((m) => m.nome).join(', ')}. Digite um % nelas para simular.
            </p>
          )}
          <p className="discreto ns-nota-rodape">
            <b>Como é calculado.</b> As questões de cada matéria vêm de "Questões na prova" (em Matérias) ou, sem esse número, da previsão pelas provas anteriores quando o bloco tem total oficial. Sem
            total nem previsão a matéria fica fora da conta (os itens do edital nunca viram questões), e número que contradiz o total oficial bloqueia a nota. É uma estimativa, não a distribuição oficial da banca.{' '}
            {regras.formula === 'blocos'
              ? 'Cada bloco tem nota de 0 a 10, e a nota final é a média dos blocos pelo peso.'
              : 'A nota é a soma de acertos × peso, levada para 0 a 10.'}
            {regras.anulaErrada && ' Cada errada anula uma certa (considera que você responde todas).'}
          </p>
        </>
      )}

      {regrasAbertas && <FolhaRegras blocos={res.blocos} regras={regras} fechar={() => setRegrasAbertas(false)} mudar={(p) => atualizar((e) => alterarRegras(e, p))} />}
    </>
  )
}

/** Uma nota simulada por giro, cada uma só com as questões feitas nele. */
function Historico({ giros, corte }: { giros: NotaDoGiro[]; corte: number | null }) {
  const pontos: Ponto[] = giros.map((g) => ({
    rotulo: `G${g.numero}`,
    valor: g.res.nota === null ? null : g.res.nota / 10,
    dica: (
      <>
        <b>
          Ciclo {g.numero}
          {g.emAndamento ? ' (em andamento)' : ''}
        </b>
        <br />
        Nota {fmtNota(g.res.nota)} · {g.resolvidas} questões
      </>
    ),
  }))
  const comNota = giros.filter((g) => g.res.nota !== null)
  return (
    <section className="cartao ns-historico" aria-label="Histórico das notas simuladas">
      <div className="secao-titulo">
        <h2>Histórico por ciclo</h2>
        <span className="discreto">cada ciclo só com as questões feitas nele</span>
      </div>
      {comNota.length >= 2 && (
        <GraficoLinha
          pontos={pontos}
          formato={(v) => fmtNota(v * 10, 1)}
          rotuloEixo="Nota simulada em cada ciclo"
          referencia={corte !== null ? { valor: corte / 10, rotulo: `corte ${fmtNota(corte)}` } : undefined}
        />
      )}
      <div className="tabela-rolagem" tabIndex={0} role="region" aria-label="Histórico de notas por ciclo">
        <table className="tabela ns-tabela-hist">
          <thead>
            <tr>
              <th scope="col">Ciclo</th>
              <th scope="col" className="num">Questões</th>
              {giros[0]?.res.blocos.map((b) => (
                <th key={b.nome} scope="col" className="num">
                  {b.nome.replace(/^Conhecimentos /, '')}
                </th>
              ))}
              <th scope="col" className="num">Nota</th>
              <th scope="col" className="num">Variação</th>
            </tr>
          </thead>
          <tbody>
            {[...giros].reverse().map((g, i, lista) => {
              const anterior = lista.slice(i + 1).find((x) => x.res.nota !== null)
              const dif = g.res.nota !== null && anterior ? g.res.nota - anterior.res.nota! : null
              return (
                <tr key={g.numero} className={g.emAndamento ? 'atual' : ''}>
                  <th scope="row">
                    Ciclo {g.numero}
                    <small className="discreto ns-hist-datas">
                      {g.inicio ? `${ddmm(g.inicio)} a ${ddmm(g.fim)}` : `até ${ddmm(g.fim)}`}
                      {g.emAndamento ? ' · em andamento' : ''}
                    </small>
                  </th>
                  <td className="num">{g.resolvidas || '—'}</td>
                  {g.res.blocos.map((b) => (
                    <td key={b.nome} className="num">
                      {fmtNota(b.nota)}
                    </td>
                  ))}
                  <td className="num">
                    <b className={g.res.nota === null ? '' : `pct ${corte !== null && g.res.nota < corte ? 'fraco' : 'bom'}`}>{fmtNota(g.res.nota)}</b>
                  </td>
                  <td className="num">{dif === null ? '—' : <span className={`pct ${dif >= 0 ? 'bom' : 'fraco'}`}>{`${dif >= 0 ? '+' : '−'}${fmtNota(Math.abs(dif))}`}</span>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="discreto ns-cobertura">Calculado com as regras do edital de agora. Matérias sem questões no ciclo ficam fora da nota daquele ciclo.</p>
    </section>
  )
}

function Situacao({ r }: { r: ReturnType<typeof calcularNota> }) {
  if (r.situacao === 'sem-dados') return <span className="selo neutro">Aguardando dados</span>
  if (r.situacao === 'eliminado-bloco') {
    const b = r.blocos.find((x) => x.abaixoDoMinimo)!
    return (
      <div className="ns-status">
        <span className="selo alerta">Eliminado(a) no bloco</span>
        <span>
          {b.nome}: {fmtNota(b.nota)}, abaixo do mínimo de {fmtNota(b.minimo)}.
        </span>
      </div>
    )
  }
  if (r.corte === null)
    return (
      <div className="ns-status">
        <span className="selo neutro">Sem nota de corte</span>
        <span>Informe a nota mínima nas regras do edital.</span>
      </div>
    )
  if (r.situacao === 'abaixo')
    return (
      <div className="ns-status">
        <span className="selo alerta">{r.conclusiva ? 'Abaixo do corte' : 'Abaixo do corte (parcial)'}</span>
        <span>
          Faltam <b>{fmtNota(r.falta)}</b> para o corte de {fmtNota(r.corte)} ({r.corteNome}).
        </span>
      </div>
    )
  if (!r.conclusiva)
    return (
      <div className="ns-status">
        <span className="selo neutro">Parcial, sem conclusão</span>
        <span>
          Só {Math.round(r.cobertura * 100)}% da prova tem desempenho medido. Nesses conteúdos a nota está {fmtNota((r.nota ?? 0) - r.corte)} acima do corte de {fmtNota(r.corte)}, mas isso não diz que você
          estaria habilitado(a): faltam dados das outras matérias (precisa de {Math.round(COBERTURA_CONCLUSIVA * 100)}%).
        </span>
      </div>
    )
  return (
    <div className="ns-status">
      <span className="selo bem">Habilitado(a)</span>
      <span>
        {fmtNota((r.nota ?? 0) - r.corte)} acima do corte de {fmtNota(r.corte)} ({r.corteNome}).
      </span>
    </div>
  )
}

/** Régua de 0 a 10 com a nota e as marcas de corte. */
function Regua({ nota, corte, ampla }: { nota: number | null; corte: number | null; ampla: number | null }) {
  const pos = (v: number) => `${Math.min(100, Math.max(0, v * 10))}%`
  return (
    <div className="ns-regua" role="img" aria-label={`Nota ${fmtNota(nota)} de 10${corte !== null ? `, corte ${fmtNota(corte)}` : ''}`}>
      <div className="ns-trilho">
        {nota !== null && <span className={`ns-preenche ${corte !== null && nota < corte ? 'abaixo' : ''}`} style={{ width: pos(nota) }} />}
        {ampla !== null && ampla !== corte && <span className="ns-marca ampla" style={{ left: pos(ampla) }} title={`Ampla concorrência: ${fmtNota(ampla)}`} />}
        {corte !== null && <span className="ns-marca" style={{ left: pos(corte) }} />}
      </div>
      <div className="ns-escala" aria-hidden="true">
        <span>0</span>
        {corte !== null && (
          <span className="ns-escala-corte" style={{ left: pos(corte) }}>
            corte {fmtNota(corte)}
          </span>
        )}
        {ampla !== null && ampla !== corte && (
          <span className="ns-escala-corte ampla" style={{ left: pos(ampla) }}>
            ampla {fmtNota(ampla)}
          </span>
        )}
        <span>10</span>
      </div>
    </div>
  )
}

function Bloco({ b, meta, mudaESe, anula }: { b: BlocoNota; meta: number; mudaESe: (id: string, v: number | null) => void; anula: boolean }) {
  return (
    <section className="cartao ns-bloco" aria-label={b.nome}>
      <div className="ns-bloco-cabeca">
        <div>
          <h2>{b.nome}</h2>
          <span className="discreto">
            {fmtQ(b.questoes)} questões · peso {fmtQ(b.peso)} · cada questão vale {fmtNota(b.valorQuestao)} na nota final
            {b.questoesAuto && ' · total estimado, confira nas regras'}
          </span>
        </div>
        <div className="ns-bloco-nota">
          <b className={b.abaixoDoMinimo ? 'baixo' : ''}>{fmtNota(b.nota)}</b>
          <small>
            {b.cobertas > 0 ? `${fmtQ(b.acertos)} de ${fmtQ(b.cobertas)} certas` : 'sem dados'}
            {b.minimo !== null && ` · mín. ${fmtNota(b.minimo)}`}
          </small>
        </div>
      </div>
      <ul className="ns-linhas">
        {b.linhas.map((l) => (
          <Linha key={l.materia.id} l={l} meta={meta} mudaESe={mudaESe} anula={anula} />
        ))}
      </ul>
    </section>
  )
}

function Linha({ l, meta, mudaESe, anula }: { l: LinhaNota; meta: number; mudaESe: (id: string, v: number | null) => void; anula: boolean }) {
  const calculado = l.pct === null ? '' : String(Math.round(l.pct * 100))
  // Enquanto digita, mostra o que foi digitado; fora disso, o valor calculado.
  const [texto, setTexto] = useState<string | null>(null)
  const faixa = l.pct === null ? '' : faixaAcerto(l.pct, meta)
  return (
    <li className={`ns-linha${l.simulado ? ' simulado' : ''}${l.pct === null ? ' sem' : ''}`}>
      <div className="ns-linha-nome">
        <b>{l.materia.nome}</b>
        <small>
          {l.indisponivel === 'conflito'
            ? 'sem número confiável: o bloco contradiz o total oficial'
            : l.indisponivel === 'sem-total'
              ? 'sem número de questões (sem total oficial nem previsão): fora da conta'
              : `${fmtQ(l.questoes)} ${Math.round(l.questoes) === 1 ? 'questão' : 'questões'} na prova${l.baseEhItens ? ' (prevista pelas provas anteriores)' : ''}`}{' '}
          ·{' '}
          {l.simulado ? `real: ${l.pctMedido === null ? 'sem dados' : `${Math.round(l.pctMedido * 100)}%`}` : l.resolvidas ? `${l.resolvidas} resolvidas` : 'sem questões ainda'}
        </small>
        <span className="ns-trilho fino" aria-hidden="true">
          {l.pct !== null && <span className={`ns-preenche ${faixa}`} style={{ width: `${l.pct * 100}%` }} />}
          <span className="ns-marca meta" style={{ left: `${meta * 100}%` }} />
        </span>
      </div>
      <label className="ns-pct">
        <span className="sr-only">Acerto em {l.materia.nome} (%)</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          step={1}
          value={texto ?? calculado}
          placeholder="—"
          onFocus={() => setTexto(calculado)}
          onBlur={() => setTexto(null)}
          onChange={(e) => {
            setTexto(e.target.value)
            const v = lerNumero(e.target.value)
            if (v === null) mudaESe(l.materia.id, null)
            else mudaESe(l.materia.id, v)
          }}
        />
        <span aria-hidden="true">%</span>
        {l.simulado && (
          <button type="button" className="fechar mini" aria-label={`Voltar ao acerto real em ${l.materia.nome}`} title="Voltar ao acerto real" onClick={() => mudaESe(l.materia.id, null)}>
            ↺
          </button>
        )}
      </label>
      <div className="ns-acertos">
        <b>{l.acertos === null ? '—' : fmtQ(Math.max(0, l.acertos))}</b>
        <small>{anula ? 'líquidas' : 'certas'}</small>
      </div>
    </li>
  )
}

function FolhaRegras({ blocos, regras, fechar, mudar }: { blocos: BlocoNota[]; regras: RegrasNota; fechar: () => void; mudar: (p: Partial<RegrasNota>) => void }) {
  const caixa = useRef<HTMLDivElement>(null)
  useAoAbrir(caixa, fechar)
  const [porPrompt, setPorPrompt] = useState(false)
  const mudaBloco = (nome: string, p: Partial<RegraBloco>) => {
    const atual: RegraBloco = regras.blocos[nome] ?? { questoes: null, peso: null, minimo: null }
    mudar({ blocos: { ...regras.blocos, [nome]: { ...atual, ...p } } })
  }
  const cotaNome = regras.cota?.nome ?? ''
  const outraCota = regras.cota !== null && !COTAS.includes(cotaNome)

  return (
    <div className="folha-fundo centro" onClick={fechar}>
      <div className="folha folha-larga" role="dialog" aria-modal="true" aria-labelledby="regras-titulo" tabIndex={-1} ref={caixa} onClick={(e) => e.stopPropagation()}>
        <div className="folha-cabeca">
          <h2 id="regras-titulo">Regras do edital</h2>
          <button type="button" className="fechar" aria-label="Fechar" onClick={fechar}>
            ×
          </button>
        </div>
        <p className="discreto folha-situacao">Copie do edital as regras da prova objetiva. Vale só para este plano e salva na hora.</p>
        <button type="button" className="botao secundario pequeno" onClick={() => setPorPrompt(true)}>
          Preencher por prompt (IA)
        </button>
        {porPrompt && <RegrasPorPrompt regras={regras} blocos={blocos.map((b) => b.nome)} fechar={() => setPorPrompt(false)} aplicar={mudar} />}

        <div className="campo">
          <span id="regra-formula">Como a nota é calculada</span>
          <div className="opcoes-historico" role="radiogroup" aria-labelledby="regra-formula">
            <button type="button" role="radio" aria-checked={regras.formula === 'blocos'} className="opcao-radio" onClick={() => mudar({ formula: 'blocos' })}>
              <span className="bolinha" />
              <span>
                Média dos blocos pelo peso
                <small>Cada bloco vale de 0 a 10 e a nota final é a média ponderada (FCC e a planilha).</small>
              </span>
            </button>
            <button type="button" role="radio" aria-checked={regras.formula === 'pontos'} className="opcao-radio" onClick={() => mudar({ formula: 'pontos' })}>
              <span className="bolinha" />
              <span>
                Soma de pontos
                <small>Cada questão certa vale o peso do bloco; o total vai para 0 a 10.</small>
              </span>
            </button>
          </div>
        </div>

        <label className="alternar">
          <input type="checkbox" checked={regras.anulaErrada} onChange={(e) => mudar({ anulaErrada: e.target.checked })} />
          <span>
            Uma errada anula uma certa
            <small className="discreto" style={{ display: 'block', fontWeight: 400 }}>
              Provas de certo ou errado (Cebraspe).
            </small>
          </span>
        </label>

        <div className="tabela-rolagem" tabIndex={0} role="region" aria-label="Regras de pontuação do edital">
          <table className="tabela ns-tabela-regras">
            <thead>
              <tr>
                <th scope="col">Bloco</th>
                <th scope="col" className="num">Questões</th>
                <th scope="col" className="num">Peso</th>
                <th scope="col" className="num">Nota mínima</th>
              </tr>
            </thead>
            <tbody>
              {blocos.map((b) => {
                const r = regras.blocos[b.nome]
                return (
                  <tr key={b.nome}>
                    <th scope="row">{b.nome}</th>
                    <td className="num">
                      <input
                        aria-label={`Questões em ${b.nome}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={r?.questoes ?? ''}
                        placeholder={fmtQ(b.questoes)}
                        onChange={(e) => mudaBloco(b.nome, { questoes: lerNumero(e.target.value) })}
                      />
                    </td>
                    <td className="num">
                      <input
                        aria-label={`Peso de ${b.nome}`}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step={0.5}
                        value={r?.peso ?? ''}
                        placeholder={fmtQ(b.peso)}
                        onChange={(e) => mudaBloco(b.nome, { peso: lerNumero(e.target.value) })}
                      />
                    </td>
                    <td className="num">
                      <input
                        aria-label={`Nota mínima em ${b.nome} (0 a 10)`}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={10}
                        step={0.1}
                        value={r?.minimo ?? ''}
                        placeholder="—"
                        onChange={(e) => mudaBloco(b.nome, { minimo: lerNumero(e.target.value) })}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="discreto folha-situacao">Em branco, o app usa a soma das matérias e o peso do bloco delas. A nota mínima do bloco elimina quem ficar abaixo.</p>

        <div className="linha-campos">
          <label className="campo">
            <span>Nota mínima geral (0 a 10)</span>
            <input
              type="number"
              inputMode="decimal"
              min={0}
              max={10}
              step={0.1}
              value={regras.notaMinima ?? ''}
              placeholder="sem corte"
              onChange={(e) => mudar({ notaMinima: lerNumero(e.target.value) })}
            />
          </label>
        </div>

        <div className="campo">
          <span id="regra-cota">Sua concorrência</span>
          <div className="segmentado" role="radiogroup" aria-labelledby="regra-cota">
            <button role="radio" aria-checked={regras.cota === null} className={regras.cota === null ? 'ativo' : ''} onClick={() => mudar({ cota: null })}>
              Ampla
            </button>
            {COTAS.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={cotaNome === c}
                className={cotaNome === c ? 'ativo' : ''}
                onClick={() => mudar({ cota: { nome: c, nota: regras.cota?.nota ?? regras.notaMinima ?? 6 } })}
              >
                {c}
              </button>
            ))}
            <button
              role="radio"
              aria-checked={outraCota}
              className={outraCota ? 'ativo' : ''}
              onClick={() => mudar({ cota: { nome: 'Outra', nota: regras.cota?.nota ?? regras.notaMinima ?? 6 } })}
            >
              Outra
            </button>
          </div>
        </div>
        {regras.cota && (
          <div className="linha-campos">
            {outraCota && (
              <label className="campo">
                <span>Nome</span>
                <input value={cotaNome} onChange={(e) => mudar({ cota: { nome: e.target.value, nota: regras.cota!.nota } })} />
              </label>
            )}
            <label className="campo">
              <span>Seu corte (0 a 10)</span>
              <input
                type="number"
                inputMode="decimal"
                min={0}
                max={10}
                step={0.1}
                value={regras.cota.nota}
                onChange={(e) => mudar({ cota: { nome: cotaNome, nota: lerNumero(e.target.value) ?? 0 } })}
              />
            </label>
          </div>
        )}

        <button type="button" className="botao" onClick={fechar}>
          Pronto
        </button>
      </div>
    </div>
  )
}

const fmtGanho = (v: number) => (v >= 0.095 ? `+${fmtNota(v, 1)}` : `+${fmtNota(v, 2)}`)

/** "Onde ganho mais pontos": tópicos do Log pelo quanto a nota sobe se chegarem à meta. */
function GanhoPorTopico({
  assuntos,
  linhas,
  rende,
  meta,
  semLigacao,
  questoesSemLigacao,
  simulados,
  simular,
  naRevisao,
  mandarParaRevisao,
}: {
  assuntos: Assunto[]
  linhas: LinhaPontos[]
  rende: LinhaNota[]
  meta: number
  semLigacao: number
  questoesSemLigacao: number
  simulados: Record<string, number>
  simular: (l: LinhaPontos) => void
  naRevisao: (l: LinhaPontos) => boolean
  mandarParaRevisao: (l: LinhaPontos) => void
}) {
  const [todos, setTodos] = useState(false)
  const [modo, setModo] = useState<'topicos' | 'materias' | 'assuntos'>('topicos')
  const porAssunto = modo === 'assuntos' && assuntos.length > 0
  const porMateria = modo === 'materias' && rende.length > 0
  const N = 8
  const vistos = todos ? linhas : linhas.slice(0, N)
  return (
    <section className="cartao ns-pontos" id="pontos" aria-label="Onde ganho mais pontos">
      <div className="secao-titulo">
        <h2>Onde ganho mais pontos</h2>
        {rende.length > 0 || assuntos.length > 0 ? (
          <div className="seg-modos" role="group" aria-label="Ver por">
            <button type="button" className={!porMateria && !porAssunto ? 'ativo' : ''} aria-pressed={!porMateria && !porAssunto} onClick={() => setModo('topicos')}>
              Tópicos
            </button>
            <button type="button" className={porMateria ? 'ativo' : ''} aria-pressed={porMateria} onClick={() => setModo('materias')}>
              Matérias
            </button>
            <button type="button" className={porAssunto ? 'ativo' : ''} aria-pressed={porAssunto} onClick={() => setModo('assuntos')}>
              Assuntos
            </button>
          </div>
        ) : (
          <span className="discreto">tópicos que mais sobem a nota se chegarem a {Math.round(meta * 100)}%</span>
        )}
      </div>
      {porMateria ? (
        <>
          <p className="discreto">Quanto a nota sobe com +10% de acerto na matéria, pelo número de questões e pelo peso.</p>
          <ol className="ns-rende-lista">
            {rende.map((l) => (
              <li key={l.materia.id}>
                <span>{l.materia.nome}</span>
                <b>+{fmtNota(l.valor10)}</b>
              </li>
            ))}
          </ol>
        </>
      ) : null}
      {porAssunto ? (
        <>
          <p className="discreto">Assuntos do edital que mais elevam a nota projetada se chegarem à meta, mesmo os ainda sem questões (nesses, o domínio é só uma estimativa inicial).</p>
          <ol className="ns-rende-lista">
            {assuntos.slice(0, todos ? 30 : N).map((a) => (
              <li key={`${a.materiaId}-${a.n}`}>
                <span>
                  {a.item}
                  <small className="ns-estado">
                    {' '}
                    <EstadoDominio d={{ ...a.dominio, provisorio: a.dominio.provisorio || a.provisorio }} forma="linha" />
                  </small>
                </span>
                <b title="Quanto a nota final (0 a 10) sobe se o assunto chegar à meta">{fmtGanho(a.ganho)}</b>
              </li>
            ))}
          </ol>
          {assuntos.length > N && (
            <button type="button" className="link-discreto" onClick={() => setTodos((v) => !v)}>
              {todos ? 'Mostrar só os primeiros' : 'Ver mais assuntos'}
            </button>
          )}
        </>
      ) : null}
      {porMateria || porAssunto ? null : linhas.length === 0 ? (
        <p className="vazio">
          Nenhum tópico ligado ao edital abaixo da meta com {MINIMO_QUESTOES_PONTOS} ou mais questões. Lance questões por tópico (pela folha ou pela planilha do Tec) e ligue cada tópico a um item do edital para ver o ranking.
        </p>
      ) : (
        <>
          <ol className="ns-pontos-lista">
            {vistos.map((l) => {
              const jaNaFila = naRevisao(l)
              const simulando = simulados[l.materiaId] !== undefined
              return (
                <li key={l.chave}>
                  <div className="nsp-txt">
                    <b>{l.topico}</b>
                    <small className="discreto">
                      {l.materia} · <span className={`pct ${faixaAcerto(l.pct, meta)}`}>{fmtPct(l.pct)}</span> em {l.resolvidas} questões · ≈ {fmtQ(l.questoes)} questões na prova
                      {l.item ? ` (item ${l.item.n} do edital)` : ''}
                    </small>
                  </div>
                  <span className="nsp-ganho" title="Quanto a nota final (0 a 10) sobe se este tópico chegar à meta">
                    {fmtGanho(l.ganho)}
                  </span>
                  <span className="nsp-acoes">
                    {l.pctMateriaSimulado !== null && (
                      <button type="button" className="botao secundario pequeno" onClick={() => simular(l)} title={`Simula ${l.materia} com ${fmtPct(l.pctMateriaSimulado)}, como se este tópico chegasse a ${Math.round(meta * 100)}%`}>
                        {simulando ? 'Simulando' : 'Simular'}
                      </button>
                    )}
                    {jaNaFila ? (
                      <span className="discreto nsp-fila">na revisão</span>
                    ) : (
                      <button type="button" className="botao secundario pequeno" onClick={() => mandarParaRevisao(l)}>
                        + Revisão
                      </button>
                    )}
                  </span>
                </li>
              )
            })}
          </ol>
          {linhas.length > N && (
            <button type="button" className="link-discreto" onClick={() => setTodos((v) => !v)}>
              {todos ? 'Mostrar só os primeiros' : `Ver todos os ${linhas.length} tópicos`}
            </button>
          )}
          <p className="discreto ns-nota-rodape">
            O peso de cada tópico vem do item do edital ligado a ele (Tec × edital): a parte do item na matéria, ou a incidência nas provas. Vários tópicos do Tec no mesmo item dividem o peso dele por igual.
            Tópico sem item ligado fica de fora: quanto você praticou não diz quanto a banca cobra. <b>Simular</b> põe na matéria o acerto que ela teria com o tópico na meta, para ver a nota mudar acima.
          </p>
        </>
      )}
      {semLigacao > 0 && (
        <p className="discreto ns-nota-rodape">
          {semLigacao} {semLigacao === 1 ? 'tópico praticado ficou' : 'tópicos praticados ficaram'} fora deste ranking por não ter item do edital ({questoesSemLigacao} questões). <Link to="/equivalencias">Ligar em Tec × edital</Link>.
        </p>
      )}
    </section>
  )
}

const OPCOES_MELHORIA = [0, 3, 5, 10]

function textoSituacao(c: Cenario, corte: number | null): string {
  if (c.nota === null) return 'sem dados'
  if (c.res.situacao === 'eliminado-bloco') return `eliminado: abaixo da nota mínima em ${c.blocosAbaixo.join(' e ')}`
  if (c.res.situacao === 'abaixo') return `abaixo do corte (${fmtNota(corte)}), faltam ${fmtNota(c.res.falta)}`
  return c.res.conclusiva ? `acima do corte (${fmtNota(corte)})` : `acima do corte (${fmtNota(corte)}) só nos conteúdos medidos`
}

/** Projeção da nota em três cenários, com faixa de incerteza e simulação de melhorias de domínio. */
function Cenarios({ p, corte, corteNome, n, setN }: { p: Projecao; corte: number | null; corteNome: string; n: number; setN: (v: number) => void }) {
  const pctCob = Math.round(p.cobertura * 100)
  return (
    <section className="cartao ns-cenarios" aria-label="Cenários da nota">
      <div className="secao-titulo">
        <h2>Cenários da nota</h2>
        <span className="discreto">estimativas, não garantias</span>
      </div>
      {p.cenarios[1].nota === null ? (
        <p className="vazio">Resolva questões no app para projetar os cenários.</p>
      ) : (
        <>
          <div className="ns-cen-grade">
            {p.cenarios.map((c) => (
              <div key={c.id} className={`ns-cen ${c.id} ${c.res.situacao}`}>
                <span className="kpi-rotulo">{c.nome}</span>
                <b>{fmtNota(c.nota)}</b>
                <small className={c.res.situacao === 'habilitado' && c.res.conclusiva ? 'discreto' : 'ns-cen-alerta'}>{textoSituacao(c, corte)}</small>
              </div>
            ))}
          </div>
          <p className="discreto ns-nota-rodape">
            A faixa vai de {fmtNota(p.cenarios[0].nota)} a {fmtNota(p.cenarios[2].nota)} (cerca de 80% de confiança no acerto de cada matéria; o corte é de {corteNome}). Confiança dos dados:{' '}
            <b>{p.confianca}</b>, com {p.resolvidas} questões e {pctCob}% da prova coberta.
            {p.provisoria && ' Projeção provisória: poucos dados, a faixa pode mudar bastante.'}
            {p.semDados.length > 0 && ` Fora da conta, sem questões: ${p.semDados.join(', ')}.`} Não é chance de aprovação.
          </p>
          <div className="campo">
            <span id="ns-melhorias">E se eu levar à meta os assuntos que mais elevam a nota</span>
            <div className="segmentado mini" role="radiogroup" aria-labelledby="ns-melhorias">
              {OPCOES_MELHORIA.map((v) => (
                <button key={v} role="radio" aria-checked={n === v} className={n === v ? 'ativo' : ''} onClick={() => setN(v)}>
                  {v === 0 ? 'Nenhum' : `${v} assuntos`}
                </button>
              ))}
            </div>
          </div>
          {p.melhorias.length > 0 && (
            <p className="discreto ns-nota-rodape">
              Cenários já com: {p.melhorias.map((a) => a.item).join('; ')}.
            </p>
          )}
        </>
      )}
    </section>
  )
}
