import type { ConfiancaDpq, LinhaDpq, OrigemDpq, SaidaDpq, TendenciaDpq } from '../dominio/dpq'

export const ROTULO_ORIGEM_DPQ: Record<OrigemDpq, string> = {
  oficial: 'oficial (você informou como do edital)',
  manual: 'ajuste manual confirmado',
  legado: 'origem desconhecida (número antigo)',
  previsto: 'previsto pelas provas',
  provisorio: 'provisório (divisão igual, sem prova completa)',
  desconhecido: 'desconhecido (sem total oficial)',
}

export const ROTULO_CONFIANCA: Record<ConfiancaDpq, string> = { alta: 'alta', media: 'média', baixa: 'baixa', provisoria: 'provisória', nenhuma: 'sem base' }
const ROTULO_TENDENCIA: Record<TendenciaDpq, string> = { alta: 'em alta', queda: 'em queda', estavel: 'estável', inconclusiva: 'inconclusiva' }

const num = (v: number, casas = 1) => v.toFixed(casas).replace('.', ',')
const pct = (v: number | null) => (v === null ? '—' : `${num(v * 100, 0)}%`)

function Faixa({ l }: { l: LinhaDpq }) {
  if (!l.faixa) return <>sem faixa (poucas provas)</>
  return <>{l.faixa.unidade === 'questoes' ? `${num(l.faixa.min)} a ${num(l.faixa.max)} questões` : `${pct(l.faixa.min)} a ${pct(l.faixa.max)}`} entre as provas</>
}

/**
 * "Como foi calculado?": provas usadas (peso = semelhança × qualidade × recência), as que ficaram de fora e por quê, e o resultado
 * por matéria com expectativa fracionária, participação, tendência e confiança. Só aparece sob demanda.
 */
export function ComoFoiCalculado({ dpq, titulo }: { dpq: SaidaDpq; titulo: string }) {
  const materias = dpq.linhas
  return (
    <details className="como-calculado">
      <summary>Como foi calculado? {titulo}</summary>
      <p className="discreto">
        Total oficial do bloco: <b>{dpq.total ?? 'desconhecido'}</b>
        {dpq.saldo !== null && <> · a distribuir: <b>{dpq.saldo}</b></>} · provas completas e independentes: <b>{dpq.provasCompletas}</b> (n efetivo {num(dpq.provasEfetivas)}) · confiança: <b>{ROTULO_CONFIANCA[dpq.confianca]}</b> · motor {dpq.versao}
        {dpq.tendenciaAplicada ? ' · ajuste de tendência aplicado (validado fora da amostra)' : ' · sem ajuste de tendência (não validado)'}.
      </p>
      {dpq.faltas.length > 0 && <p className="aviso-ok" role="note">Falta: {dpq.faltas.join(' ')}</p>}
      <div className="tabela-dpq" role="region" aria-label="Previsão por matéria" tabIndex={0}>
        <table>
          <caption className="sr-only">Previsão de questões por matéria</caption>
          <thead>
            <tr>
              <th scope="col">Matéria</th>
              <th scope="col">Origem</th>
              <th scope="col">Sugerida</th>
              <th scope="col">Expectativa</th>
              <th scope="col">Participação</th>
              <th scope="col">Tendência</th>
              <th scope="col">Confiança</th>
              <th scope="col">Faixa</th>
            </tr>
          </thead>
          <tbody>
            {materias.map((l) => (
              <tr key={l.id}>
                <th scope="row">{l.nome}</th>
                <td title={l.porque}>{ROTULO_ORIGEM_DPQ[l.origem]}</td>
                <td>{l.inteiro ?? '—'}</td>
                <td>{l.esperado === null ? '—' : num(l.esperado, 2)}</td>
                <td>{pct(l.participacao)}</td>
                <td>{ROTULO_TENDENCIA[l.tendencia]}</td>
                <td>{ROTULO_CONFIANCA[l.confianca]}</td>
                <td>{l.origem === 'previsto' || l.origem === 'provisorio' || l.origem === 'desconhecido' ? <Faixa l={l} /> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h4>Provas consideradas</h4>
      {dpq.provas.length === 0 ? (
        <p className="discreto">Nenhuma prova anterior importada. A divisão é provisória e não é previsão empírica.</p>
      ) : (
        <div className="tabela-dpq" role="region" aria-label="Provas consideradas" tabIndex={0}>
          <table>
            <caption className="sr-only">Provas anteriores e o peso de cada uma</caption>
            <thead>
              <tr>
                <th scope="col">Prova</th>
                <th scope="col">Data</th>
                <th scope="col">Semelhança</th>
                <th scope="col">Qualidade</th>
                <th scope="col">Recência</th>
                <th scope="col">Peso</th>
                <th scope="col">Situação</th>
              </tr>
            </thead>
            <tbody>
              {dpq.provas.map((p) => (
                <tr key={p.id} className={p.usada ? '' : 'discreto'}>
                  <th scope="row">{p.rotulo}</th>
                  <td>{p.data || 'sem data'}</td>
                  <td>{p.usada ? num(p.similaridade, 2) : '—'}</td>
                  <td>{p.usada ? num(p.qualidade, 2) : '—'}</td>
                  <td>{p.usada ? num(p.recencia, 2) : '—'}</td>
                  <td>{p.usada ? num(p.peso, 2) : '—'}</td>
                  <td>{p.usada ? `usada: ${p.motivo}` : `fora: ${p.motivo}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dpq.validacao && (
        <>
          <h4>Teste contra o passado (backtest)</h4>
          <p className="discreto">
            {dpq.validacao.provasTestadas} prova(s) prevista(s) só com exames anteriores. {dpq.validacao.motivo}
          </p>
          {dpq.validacao.provasTestadas > 0 && (
            <div className="tabela-dpq" role="region" aria-label="Erro dos modelos no backtest" tabIndex={0}>
              <table>
                <caption className="sr-only">Erro médio de cada modelo</caption>
                <thead>
                  <tr>
                    <th scope="col">Modelo</th>
                    <th scope="col">Erro em questões</th>
                    <th scope="col">Erro em pontos percentuais</th>
                  </tr>
                </thead>
                <tbody>
                  {dpq.validacao.modelos.map((m) => (
                    <tr key={m.nome}>
                      <th scope="row">{m.nome}</th>
                      <td>{num(m.maeQuestoes, 2)}</td>
                      <td>{num(m.maePontos, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <p className="discreto">
        Peso da prova = semelhança × qualidade × 2^(−idade ÷ meia-vida de 2 anos). Participação = questões da matéria ÷ questões do bloco, só em provas completas. Os parâmetros são iniciais e
        calibráveis. A quantidade de itens do edital nunca entra na conta, e uma matéria sem registro não vira zero.
      </p>
    </details>
  )
}
