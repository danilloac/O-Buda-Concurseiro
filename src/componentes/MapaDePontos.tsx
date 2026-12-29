import { useRef, useState } from 'react'
import type { MapaPontos, MateriaPontos, TopicoPrevisto } from '../dominio/mapaPontos'
import { useAoAbrir } from './useAoAbrir'
import { chaveItem } from '../dominio/provasAnteriores'
import type { TendenciaDoAssunto } from '../dominio/tendencia'
import { ChipTendencia } from './Tendencia'

/** Tendência de cada tópico (chave = chaveItem(matéria, tópico)) e o filtro escolhido ('' = todos). */
export type TendenciasDosTopicos = Record<string, TendenciaDoAssunto>
const passa = (t: TendenciaDoAssunto | undefined, filtro: string) => !filtro || (filtro === 'sem' ? !t || t.estado === 'inconclusiva' : t?.estado === filtro)

/** De quais provas veio a incidência de cada tópico (chave = chaveItem(matéria, tópico)). */
export type OrigensDosTopicos = Record<string, string>

/** 0,234 → "23%"; abaixo de 10%, uma casa: "4,5%". */
const pct = (v: number) => {
  const p = v * 100
  if (p > 0 && p < 10) return `${p.toFixed(1).replace('.', ',')}%`
  return `${Math.round(p)}%`
}
const umaCasa = (v: number) => v.toFixed(1).replace('.', ',').replace(',0', '')

const FONTE: Record<MateriaPontos['fonte'], string> = {
  incidencia: 'pelas provas anteriores',
  relevancia: 'pela relevância 0 a 5',
  igual: 'sem provas: dividido por igual',
}

/** "3 questões"; quando a conta dá menos de 1 mas não zero: "0 a 1". */
function Previstas({ t }: { t: TopicoPrevisto }) {
  if (t.previstas === null) return <span className="mp-prev discreto">{pct(t.parte)}</span>
  if (t.previstas === 0) return <span className="mp-prev discreto">{t.esperado && t.esperado >= 0.15 ? '0 a 1' : '0'}</span>
  return (
    <span className="mp-prev" title={t.esperado !== null ? `${umaCasa(t.esperado)} pela conta` : undefined}>
      <b>{t.previstas}</b> {t.previstas === 1 ? 'questão' : 'questões'}
    </span>
  )
}

function LinhaMateria({ m, maior }: { m: MateriaPontos; maior: number }) {
  return (
    <li className={m.dinheiro ? 'dinheiro' : ''}>
      <div className="mp-materia-cab">
        <span className="mp-nome">
          {m.nome}
          {m.dinheiro && <span className="chip mp-chip">Zona de pontos</span>}
        </span>
        <b className="mp-parte">{m.indisponivel ? '—' : pct(m.parte)}</b>
      </div>
      <div className="barra mp-barra" aria-hidden="true">
        <span style={{ width: `${maior ? (m.pontos / maior) * 100 : 0}%` }} />
      </div>
      <span className="discreto mp-detalhe">
        {m.indisponivel === 'conflito'
          ? 'bloco em conflito com o total oficial: sem pontos até corrigir o quadro'
          : m.indisponivel === 'sem-total' || m.questoes === null
            ? `sem número de questões (sem total oficial nem previsão): pontos indisponíveis; ${m.itens} ${m.itens === 1 ? 'item entra' : 'itens entram'} só como peso de tempo de estudo`
            : `${umaCasa(m.questoes)} questões × peso ${m.peso}`}
        {m.bloco ? ` · ${m.bloco}` : ''}
      </span>
    </li>
  )
}

function MateriaPrevisao({ m, origens, tendencias, filtro }: { m: MateriaPontos; origens?: OrigensDosTopicos; tendencias?: TendenciasDosTopicos; filtro: string }) {
  const comQuestao = m.topicos.filter((t) => (t.previstas ?? 0) > 0).length
  return (
    <details className="eg mp-prevmateria">
      <summary>
        <span className="eg-nome">{m.nome}</span>
        <span className="eg-conta">{m.questoes !== null ? `${m.questoes} q.` : 'sem quadro'}</span>
        <span className="eg-log discreto">
          {m.questoes !== null && m.fonte !== 'igual' ? `${comQuestao} de ${m.topicos.length} tópicos com questão prevista · ` : ''}
          {FONTE[m.fonte]}
          {m.contadas ? ` (${umaCasa(m.contadas)} contadas)` : ''}
        </span>
      </summary>
      <ol className="mp-topicos">
        {m.topicos.filter((t) => passa(tendencias?.[chaveItem(t.materia, t.texto)], filtro)).map((t, k) => (
          <li key={k} className={t.dinheiro ? 'dinheiro' : ''}>
            <span className="mp-texto" style={{ paddingLeft: (t.nivel - 1) * 12 }}>
              {t.texto}
              <ChipTendencia t={tendencias?.[chaveItem(t.materia, t.texto)]} curto />
              {origens?.[chaveItem(t.materia, t.texto)] && <span className="discreto mp-de">{origens[chaveItem(t.materia, t.texto)]}</span>}
            </span>
            <Previstas t={t} />
          </li>
        ))}
      </ol>
    </details>
  )
}

/** Onde estão os pontos da prova e a previsão de questões por tópico. */
export function MapaDePontos({ mapa, compacto = false, origens, tendencias, filtroTendencia = '', agregado = false }: { mapa: MapaPontos; compacto?: boolean; origens?: OrigensDosTopicos; tendencias?: TendenciasDosTopicos; filtroTendencia?: string; agregado?: boolean }) {
  const [todos, setTodos] = useState(false)
  if (!mapa.materias.length) return <p className="discreto">Ainda não há edital com matérias e itens para analisar.</p>
  const maior = mapa.materias[0]?.pontos ?? 0
  const filtrados = mapa.topicosDinheiro.filter((t) => passa(tendencias?.[chaveItem(t.materia, t.texto)], filtroTendencia))
  const topicos = todos ? filtrados : filtrados.slice(0, compacto ? 8 : 12)
  const parteMaterias = mapa.materias.filter((m) => m.dinheiro).reduce((s, m) => s + m.parte, 0)
  const materiasVistas = compacto ? mapa.materias.filter((m) => m.dinheiro) : mapa.materias

  return (
    <div className="mapa-pontos">
      <div className="mp-numeros">
        <div className="mp-numero">
          <b>
            {mapa.materiasDinheiro} de {mapa.materias.length}
          </b>
          <span>matérias valem {pct(parteMaterias)} da nota</span>
        </div>
        <div className="mp-numero">
          {mapa.topicosDinheiro.length ? (
            <>
              <b>
                {mapa.topicosDinheiro.length} de {mapa.totalTopicos}
              </b>
              <span>tópicos valem {pct(mapa.parteTopicosDinheiro)} da nota</span>
            </>
          ) : (
            <>
              <b>—</b>
              <span>tópicos: falta a incidência das provas</span>
            </>
          )}
        </div>
        <div className="mp-numero">
          <b>{mapa.quadroCompleto ? mapa.totalQuestoes : mapa.totalQuestoes || '—'}</b>
          <span>
            {agregado ? 'questões no quadro agregado estimado (não é o total oficial de nenhuma prova)' : mapa.quadroCompleto && !mapa.daEstrutura ? 'questões na prova' : 'questões no quadro estimado'}
            {mapa.contadas ? ` · previsão com ${umaCasa(mapa.contadas)} questões de provas anteriores` : ''}
          </span>
        </div>
      </div>

      {mapa.conflitos.length > 0 && (
        <p className="mp-aviso" role="alert">
          <b>O quadro de questões contradiz o total oficial: nenhum ponto é atribuído às matérias desses blocos.</b> {mapa.conflitos.join(' ')} Corrija o número da matéria ou o total em Nota simulada → Por concurso (ou destrave o número travado); o registro de estudo continua normal.
        </p>
      )}
      {mapa.conflitos.length === 0 && mapa.semNumero > 0 && (
        <p className="mp-aviso">
          {mapa.semNumero} {mapa.semNumero === 1 ? 'matéria está' : 'matérias estão'} sem número de questões, porque não há total oficial do bloco nem previsão: ficam fora da conta, sem pontos. Os itens do edital não viram questões; entram só como peso de tempo de estudo. Informe o total do bloco (por prompt, em Regras de pontuação) para o app prever.
        </p>
      )}
      {((!mapa.quadroCompleto && !mapa.daEstrutura) || (mapa.daEstrutura && mapa.totalQuestoes > mapa.informadas + 0.05) || mapa.semDados > 0) && (
        <p className="mp-aviso">
          {mapa.daEstrutura &&
            `${umaCasa(mapa.totalQuestoes)} questões no quadro: ${umaCasa(mapa.informadas)} informadas no quadro e ${umaCasa(Math.max(0, mapa.totalQuestoes - mapa.informadas))} previstas pelas provas anteriores ou ajustadas pelas regras do bloco, o mesmo total da Nota simulada. ${agregado ? 'Com mais de um concurso no plano, este é um quadro único estimado do plano, e cada concurso tem o seu total em Nota simulada → Por concurso. ' : ''}Não tome este número como o total oficial da prova. `}
          {!mapa.daEstrutura && !mapa.quadroCompleto &&
            (mapa.totalQuestoes
              ? 'Algumas matérias estão sem nº de questões no quadro de provas e ficaram fora da conta. Preencha o quadro no passo Quadro de provas. '
              : 'Sem o número de questões por matéria, os pontos ficam indisponíveis (os itens do edital não viram questões) e a previsão por tópico fica em %. Use o prompt do quadro oficial para preencher. ')}
          {mapa.semDados > 0 &&
            `${mapa.semDados} matéria(s) sem provas anteriores nem relevância: os tópicos foram divididos por igual. Suba as provas da banca para a previsão ficar boa.`}
        </p>
      )}

      {mapa.topicosDinheiro.length > 0 && (
        <section className="mp-bloco">
          <h2>Tópicos da Zona de pontos</h2>
          <p className="discreto">Do que mais vale para o que menos vale: questões previstas × peso da matéria. Juntos, valem pelo menos metade da nota.</p>
          <ol className="mp-topicos mp-ranking">
            {topicos.map((t, k) => (
              <li key={k}>
                <span className="mp-pos">{k + 1}</span>
                <span className="mp-texto">
                  {t.texto}
                  <ChipTendencia t={tendencias?.[chaveItem(t.materia, t.texto)]} curto />
                  <span className="discreto mp-de">{t.materia}</span>
                  {origens?.[chaveItem(t.materia, t.texto)] && <span className="discreto mp-de">{origens[chaveItem(t.materia, t.texto)]}</span>}
                </span>
                <span className="mp-valor">
                  <Previstas t={t} />
                  <span className="discreto">{pct(t.partePontos)} da nota</span>
                </span>
              </li>
            ))}
          </ol>
          {filtrados.length > topicos.length && (
            <button type="button" className="botao secundario pequeno" onClick={() => setTodos(true)}>
              Ver os {filtrados.length} tópicos
            </button>
          )}
        </section>
      )}

      <section className="mp-bloco">
        <h2>{compacto ? 'Matérias da Zona de pontos' : 'Peso de cada matéria na nota'}</h2>
        <ol className="mp-materias">
          {materiasVistas.map((m) => (
            <LinhaMateria key={m.nome} m={m} maior={maior} />
          ))}
        </ol>
        {materiasVistas.length < mapa.materias.length && (
          <p className="discreto">
            {mapa.materias.length - materiasVistas.length === 1
              ? `A outra matéria vale ${pct(1 - parteMaterias)} da nota.`
              : `As outras ${mapa.materias.length - materiasVistas.length} matérias valem ${pct(1 - parteMaterias)} da nota.`}
          </p>
        )}
      </section>

      {!compacto && (
        <section className="mp-bloco">
          <h2>Previsão de questões por tópico</h2>
          <p className="discreto">
            As questões de cada matéria repartidas pela incidência dos tópicos nas provas anteriores. É uma estimativa: tópico com “0 a 1” pode aparecer
            ou não.
          </p>
          <div className="edital">
            {mapa.materias.map((m) => (
              <MateriaPrevisao key={m.nome} m={m} origens={origens} tendencias={tendencias} filtro={filtroTendencia} />
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

/** Janela que aparece ao subir provas ou o edital no assistente. Fecha no X ou no Esc. */
export function JanelaPontos({ mapa, origem, fechar }: { mapa: MapaPontos; origem: string; fechar: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [completo, setCompleto] = useState(false)
  useAoAbrir(ref, fechar, true)
  return (
    <div className="folha-fundo centro" onClick={fechar}>
      <div className="folha janela-pontos" role="dialog" aria-modal="true" aria-labelledby="jp-titulo" tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div className="folha-cabeca">
          <div>
            <div className="discreto">{origem}</div>
            <h2 id="jp-titulo">Onde estão os pontos</h2>
          </div>
          <button type="button" className="fechar" aria-label="Fechar" onClick={fechar}>
            ×
          </button>
        </div>
        <MapaDePontos mapa={mapa} compacto={!completo} />
        <div className="acoes-form">
          {!completo && (
            <button type="button" className="botao secundario" onClick={() => setCompleto(true)}>
              Ver previsão de cada tópico
            </button>
          )}
          <button type="button" className="botao" onClick={fechar}>
            Continuar
          </button>
        </div>
        <p className="discreto">Depois de salvar, esta análise fica em Estratégia › Pontos da prova.</p>
      </div>
    </div>
  )
}
