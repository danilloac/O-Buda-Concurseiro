import type { ResultadoDoBacktest, TendenciaDoAssunto } from '../dominio/tendencia'
import type { ImpactoDaTendencia } from '../dominio/tendenciaImpacto'
import { ROTULO_TENDENCIA } from '../dominio/tendenciaPlano'

const pct = (v: number, casas = 1) => `${(v * 100).toFixed(casas).replace('.', ',')}%`
const um = (v: number) => v.toFixed(1).replace('.', ',')
const dois = (v: number) => v.toFixed(2).replace('.', ',')

/** Seta e nome da tendência. Inconclusiva e sem ocorrência não mostram seta: falta de prova não é queda. */
export function ChipTendencia({ t, curto = false }: { t?: TendenciaDoAssunto; curto?: boolean }) {
  if (!t || t.semOcorrencia || t.historica === null) return null
  const seta = t.estado === 'alta' ? '↑' : t.estado === 'queda' ? '↓' : t.estado === 'estavel' ? '→' : '?'
  const dica = t.estado === 'inconclusiva' ? `Tendência inconclusiva: ${t.motivo}` : `Tendência ${ROTULO_TENDENCIA[t.estado]}, confiança ${t.confianca}`
  return (
    <span className={`chip tendencia-chip ${t.estado}`} title={dica}>
      <span aria-hidden="true">{seta}</span> {curto ? ROTULO_TENDENCIA[t.estado].replace('em ', '') : ROTULO_TENDENCIA[t.estado]}
    </span>
  )
}

/** Taxa por ano (barras) e a previsão para a próxima prova (linha), do assunto. Sem prova datada, não desenha. */
export function GraficoTendencia({ t }: { t: TendenciaDoAssunto }) {
  const pontos = t.serie
  if (!pontos.length) return <p className="discreto">Sem provas com data para desenhar a série.</p>
  const maior = Math.max(0.01, ...pontos.map((p) => p.taxa), t.previsao ?? 0, t.faixa?.[1] ?? 0)
  const L = 280
  const A = 110
  const base = A - 18
  const topo = 10
  const largura = Math.min(46, (L - 20) / (pontos.length + 1) - 10)
  const x = (k: number) => 14 + (k + 0.5) * ((L - 28) / (pontos.length + 1))
  const y = (v: number) => base - (v / maior) * (base - topo)
  const kPrev = pontos.length
  return (
    <figure className="grafico-tendencia">
      <svg viewBox={`0 0 ${L} ${A}`} role="img" aria-label={`Taxa do assunto por ano: ${pontos.map((p) => `${p.ano} ${pct(p.taxa)}`).join(', ')}${t.previsao !== null ? `; previsão ${pct(t.previsao)}` : ''}`}>
        <line x1="10" x2={L - 10} y1={base} y2={base} className="gt-eixo" />
        {pontos.map((p, k) => (
          <g key={p.ano}>
            <rect x={x(k) - largura / 2} y={y(p.taxa)} width={largura} height={Math.max(1, base - y(p.taxa))} className="gt-barra" rx="3" />
            <text x={x(k)} y={y(p.taxa) - 3} textAnchor="middle" className="gt-valor">
              {pct(p.taxa, p.taxa < 0.1 ? 1 : 0)}
            </text>
            <text x={x(k)} y={A - 4} textAnchor="middle" className="gt-ano">
              {p.ano}
            </text>
          </g>
        ))}
        {t.previsao !== null && (
          <g>
            {t.faixa && <line x1={x(kPrev)} x2={x(kPrev)} y1={y(t.faixa[0])} y2={y(t.faixa[1])} className="gt-faixa" />}
            <circle cx={x(kPrev)} cy={y(t.previsao)} r="5" className="gt-previsao" />
            <text x={x(kPrev)} y={A - 4} textAnchor="middle" className="gt-ano">
              previsão
            </text>
          </g>
        )}
      </svg>
      <figcaption className="discreto">
        Questões ÷ oportunidades de cada ano ({pontos.reduce((s, p) => s + p.provas, 0)} provas). A previsão é a taxa ponderada pela recência{t.multiplicador !== 1 ? ' com o ajuste de tendência' : ''}; a barra fina é a faixa de 80%.
      </figcaption>
    </figure>
  )
}

/** O que a tendência diz sobre o assunto, em números, para o detalhe. */
export function ResumoDaTendencia({ t }: { t: TendenciaDoAssunto }) {
  if (t.historica === null) return <p className="discreto">Sem prova com total de questões: não dá para calcular a taxa.</p>
  return (
    <dl className="tendencia-numeros">
      <div><dt>Histórica simples</dt><dd>{pct(t.historica)}</dd></div>
      <div><dt>Recente (2 anos)</dt><dd>{t.recente === null ? 'sem prova' : pct(t.recente)}</dd></div>
      <div><dt>Anterior</dt><dd>{t.anterior === null ? 'sem prova' : pct(t.anterior)}</dd></div>
      <div><dt>Ponderada</dt><dd>{t.ponderada === null ? '—' : pct(t.ponderada)}</dd></div>
      <div><dt>Variação</dt><dd>{t.deltaPP === null ? 'inconclusiva' : `${t.deltaPP > 0 ? '+' : ''}${um(t.deltaPP)} p.p.`}</dd></div>
      <div><dt>Força · confiança</dt><dd>{t.estado === 'inconclusiva' ? '—' : `${Math.round(t.forca * 100)}% · ${t.confianca}`}</dd></div>
      <div><dt>Amostra efetiva</dt><dd>{Math.round(t.amostraEfetiva)} oportunidades · {t.provasRecentes} recentes, {t.provasAnteriores} anteriores</dd></div>
    </dl>
  )
}

export function ResumoDoBacktest({ b, base }: { b: ResultadoDoBacktest | null; base: string }) {
  if (!b) return <p className="discreto">Backtest: sem base para testar ({base}). Não calibrado.</p>
  if (!b.calibrado)
    return (
      <p className="discreto">
        <b>Backtest: não calibrado.</b> {b.motivo}. Por isso o ajuste de tendência não é aplicado sozinho; vale só o peso da recência (meia-vida de 2 anos).
      </p>
    )
  return (
    <p className="discreto">
      <b>Backtest com {b.testes} provas de teste</b> (cada uma só com provas anteriores). Erro médio por assunto: simples {dois(b.mae.simples!)} p.p., recência {dois(b.mae.recencia!)} p.p.,
      recência com tendência {dois(b.mae.tendencia!)} p.p. {b.validado ? 'O ajuste de tendência melhorou a previsão e está valendo.' : 'O ajuste de tendência não melhorou o bastante e não é aplicado.'}{' '}
      Meia-vida com menor erro: {b.melhorMeiaVida} ano(s).
    </p>
  )
}

/** Aviso da primeira vez: a tendência passou a valer por padrão; mostra o antes e o depois e deixa voltar. */
export function AvisoTendenciaPadrao(p: { impacto: ImpactoDaTendencia | null; provas: number; aoEntender: () => void; aoVoltar: () => void }) {
  const { impacto } = p
  return (
    <section className="cartao aviso-tendencia" aria-label="A tendência das provas passou a valer">
      <h2>A tendência das provas passou a valer</h2>
      <p>
        Com {p.provas} provas datadas, o app agora dá mais peso às provas recentes (o peso cai pela metade a cada 2 anos) e mede, assunto por assunto, se o tema está em alta ou em
        queda. Assunto que subiu ganha previsão de questões; o que caiu perde. Dá para ajustar tudo em “Provas usadas na previsão”, logo abaixo.
      </p>
      {impacto && (impacto.topicos.length > 0 || impacto.sugestoes.length > 0) ? (
        <>
          {impacto.topicos.length > 0 && (
            <>
              <h3>Questões previstas, antes e depois</h3>
              <ul className="tendencia-impacto">
                {impacto.topicos.map((t) => (
                  <li key={`${t.materia}|${t.texto}`}>
                    <span>
                      <b>{t.texto}</b> <span className="discreto">{t.materia}</span>
                    </span>
                    <span className={t.depois > t.antes ? 'sobe' : 'desce'}>
                      {um(t.antes)} → {um(t.depois)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {impacto.sugestoes.length > 0 && (
            <>
              <h3>O que muda no Hoje</h3>
              <ul className="tendencia-impacto">
                {impacto.sugestoes.map((s) => (
                  <li key={s.materia}>
                    <span>
                      <b>{s.materia}</b>
                    </span>
                    <span>
                      {s.antes} → <b>{s.depois}</b>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="discreto">{impacto.mudaram} tópico(s) mudaram a previsão em mais de 0,1 questão. Nenhuma prova, registro ou histórico foi alterado.</p>
        </>
      ) : (
        <p className="discreto">Com as provas de hoje, a previsão quase não muda: nenhum assunto sugerido no Hoje mudou.</p>
      )}
      <div className="acoes-form">
        <button type="button" className="botao" onClick={p.aoEntender}>
          Entendi, manter
        </button>
        <button type="button" className="botao secundario" onClick={p.aoVoltar}>
          Voltar ao critério anterior
        </button>
      </div>
    </section>
  )
}
