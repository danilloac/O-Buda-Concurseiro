import { useMemo, useRef, useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { fmtNota, fmtQ, notasPorGiro, ondeRendeMais } from '../dominio/notaSimulada'
import { NOME_PRIORIDADE } from '../dominio/pesoConcurso'
import {
  concluirConcurso,
  concursosDoPlano,
  definirDataDoConcurso,
  definirQuestoesDaMateria,
  definirRegrasDoConcurso,
  estadoDoConcurso,
  notaDoConcurso,
  salvarQuadro,
  trazerDoPlano,
  type NotaDoConcurso,
  type OrigemQuestoes,
} from '../dominio/quadroConcurso'
import type { PrioridadeConcurso } from '../dominio/tipos'
import { ComoFoiCalculado } from './ComoFoiCalculado'
import { RegrasPorPrompt } from './RegrasPorPrompt'
import { useAoAbrir } from './useAoAbrir'

const ddmmaaaa = (iso: string) => (iso ? iso.split('-').reverse().join('/') : 'sem data')

const ROTULO_ORIGEM: Record<OrigemQuestoes, string> = {
  oficial: 'oficial (informado por você como do edital)',
  estimado: 'ajuste manual seu',
  plano: 'número antigo do plano, origem desconhecida (não confirmado)',
  provas: 'previsto pelas provas anteriores completas',
  restante: 'provisório: divisão igual do que sobra, nenhuma prova completa comprova (baixa confiança)',
  desconhecido: 'sem total oficial do bloco: nenhuma quantidade é inventada',
  itens: 'legado: pelos itens do edital (não é mais usado)',
}

const lerNumero = (v: string): number | null => {
  const t = v.replace(',', '.').trim()
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? n : null
}

const TEXTO_SITUACAO: Record<string, string> = {
  habilitado: 'Acima do corte, se o quadro e as regras estiverem certos',
  abaixo: 'Abaixo do corte',
  'eliminado-bloco': 'Um bloco abaixo da nota mínima',
  'sem-dados': 'Sem dados',
}

/**
 * Nota e lacunas de cada concurso do plano, cada um com o quadro, a regra, a data e a nota próprios. Só aparece quando o
 * edital tem itens marcados para dois ou mais concursos. O Ciclo, o tempo e o Log continuam únicos.
 */
export function PorConcurso() {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const nomes = useMemo(() => concursosDoPlano(estado), [estado])
  const notas = useMemo(() => nomes.map((n) => notaDoConcurso(estado, n, hoje)), [estado, nomes, hoje])
  const [aberto, setAberto] = useState<string | null>(null)
  if (!nomes.length) return null
  return (
    <section className="cartao por-concurso" aria-label="Nota por concurso">
      <h2>Por concurso</h2>
      <p className="discreto">
        Cada concurso tem o seu quadro de questões, as suas regras de pontuação, a sua data e a sua nota. O acerto é o mesmo (você estuda uma vez só), mas a prova de cada um cobra
        de um jeito. O que não foi informado aparece como estimado, e a nota só fala em corte quando o quadro, as regras e a cobertura permitem.
      </p>
      <div className="pc-grade">
        {notas.map((n) => (
          <CartaoDoConcurso key={n.concurso} n={n} abrir={() => setAberto(n.concurso)} concluir={(v) => atualizar((e) => concluirConcurso(e, n.concurso, v ? hoje : null))} />
        ))}
      </div>
      {aberto && <FolhaDoConcurso concurso={aberto} fechar={() => setAberto(null)} />}
    </section>
  )
}

function CartaoDoConcurso({ n, abrir, concluir }: { n: NotaDoConcurso; abrir: () => void; concluir: (v: boolean) => void }) {
  const { estado } = useEstado()
  const hoje = hojeDoApp()
  const { res, quadro, prova } = n
  const rende = useMemo(() => (res.nota !== null ? ondeRendeMais(res, 3) : []), [res])
  const giros = useMemo(() => notasPorGiro(estadoDoConcurso(estado, n.concurso, hoje), hoje).filter((g) => g.res.nota !== null).slice(-4), [estado, n.concurso, hoje])
  const versao = quadro.quadro?.versao ?? 0
  return (
    <article className={`pc-cartao ${prova.encerrado ? 'encerrado' : ''}`} aria-label={n.concurso}>
      <header>
        <h3>{n.concurso}</h3>
        <div className="pc-chips">
          {prova.encerrado ? (
            <span className="chip">{prova.por === 'manual' ? 'Prova concluída' : 'Prova já passou'}</span>
          ) : (
            <span className="chip primaria">{prova.data ? `${ddmmaaaa(prova.data)} · ${prova.dias === 0 ? 'hoje' : `em ${prova.dias} dias`}` : 'Data não informada'}</span>
          )}
          {!prova.encerrado && <span className="chip">peso {n.peso.toFixed(2).replace('.', ',')}</span>}
        </div>
      </header>

      {prova.encerrado && <p className="discreto">Este concurso já não influencia as prioridades do plano. O histórico e os registros continuam guardados.</p>}

      <div className="pc-nota">
        <b>{fmtNota(res.nota)}</b>
        <span>{n.leitura === 'parcial' ? 'nota parcial' : n.leitura === 'conflito' ? 'indisponível' : 'de 10'}</span>
      </div>
      {res.cobertas > 0 ? (
        <p className="discreto">
          {fmtQ(res.cobertas)} de {fmtQ(res.questoes)} questões medidas ({Math.round(res.cobertura * 100)}% da prova).
          {res.semDados.length > 0 && (
            <>
              {' '}
              Para a prova completa há cenários, não um intervalo: sem pontuar nada no que falta, {fmtNota(res.notaPior)}; se o que falta render como o medido, {fmtNota(res.nota)} (suposição, não previsão); acertando tudo o que falta,{' '}
              {fmtNota(res.notaTeto)} (teto teórico).
            </>
          )}
        </p>
      ) : (
        <p className="discreto">Nenhuma matéria deste concurso tem questões feitas.</p>
      )}
      {n.leitura === 'conflito' && (
        <div className="pc-parcial" role="alert">
          <p>
            <b>Nota indisponível:</b> o quadro de questões não fecha com o total oficial. Nada foi redistribuído sozinho.
          </p>
          <ul>
            {n.motivoParcial.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
          <p className="discreto">Corrija o total do bloco ou o número da matéria abaixo, ou deixe a matéria como estimada para o app recalcular. O estudo continua, mas sem promessa de nota nem de pontos por hora.</p>
        </div>
      )}
      {n.leitura === 'conclusiva' ? (
        <p className={`pc-situacao ${res.situacao}`}>
          <b>{TEXTO_SITUACAO[res.situacao]}</b>
          {res.corte !== null && <> (corte {fmtNota(res.corte, 1)})</>}
        </p>
      ) : (
        n.leitura === 'parcial' && (
          <div className="pc-parcial">
            <p>
              <b>Leitura parcial:</b> não dá para dizer se passaria.
            </p>
            <ul>
              {n.motivoParcial.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )
      )}

      {rende.length > 0 && (
        <div className="pc-lacunas">
          <h4>Onde mais rende neste concurso</h4>
          <ul>
            {rende.map((l) => (
              <li key={l.materia.id}>
                <span>{l.materia.nome}</span>
                <span className="discreto">
                  {l.pct === null ? 'sem dados' : `${Math.round(l.pct * 100)}% de acerto`} · +{fmtNota(l.valor10)} na nota com +10 p.p.
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {quadro.conflitos.map((c) => (
        <p key={c} className="erro" role="alert">
          {c}
        </p>
      ))}
      {quadro.pendencias.length > 0 && (
        <details className="pc-pendencias">
          <summary>
            {quadro.pendencias.length} {quadro.pendencias.length === 1 ? 'dado não informado' : 'dados não informados'}
          </summary>
          <ul>
            {quadro.pendencias.map((p) => (
              <li key={p.texto}>
                {p.texto}{' '}
                <button type="button" className="link-discreto botao-link" onClick={abrir}>
                  {p.acao === 'regras' ? 'Informar as regras (com prompt)' : p.acao === 'data' ? 'Informar a data' : p.acao === 'edital' ? 'Informar a versão' : 'Informar o quadro'}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {giros.length > 1 && (
        <p className="discreto pc-giros">
          Ciclos: {giros.map((g) => `${g.numero}: ${fmtNota(g.res.nota, 1)}`).join(' · ')}. Calculadas com o quadro v{versao} e as regras de hoje; mudar o quadro refaz todos os ciclos.
        </p>
      )}

      <div className="acoes-form">
        <button type="button" className="botao secundario pequeno" onClick={abrir}>
          Quadro e regras
        </button>
        <button type="button" className="botao secundario pequeno" onClick={() => concluir(!(prova.encerrado && prova.por === 'manual'))} disabled={prova.encerrado && prova.por === 'data'}>
          {prova.encerrado && prova.por === 'manual' ? 'Reabrir prova' : 'Marcar prova concluída'}
        </button>
      </div>
    </article>
  )
}

function FolhaDoConcurso({ concurso, fechar }: { concurso: string; fechar: () => void }) {
  const { estado, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const caixa = useRef<HTMLDivElement>(null)
  useAoAbrir(caixa, fechar)
  const [porPrompt, setPorPrompt] = useState(false)
  const [trouxe, setTrouxe] = useState<string[] | null>(null)
  const temDoPlano = useMemo(() => trazerDoPlano(estado, concurso).trouxe.length > 0, [estado, concurso])
  const n = useMemo(() => notaDoConcurso(estado, concurso, hoje), [estado, concurso, hoje])
  const q = n.quadro
  const quadro = q.quadro
  const prova = n.prova
  const mudarBloco = (nome: string, campo: 'questoes' | 'peso' | 'minimo', v: number | null) =>
    atualizar((e) => definirRegrasDoConcurso(e, concurso, { blocos: { [nome]: { ...(q.regras.blocos[nome] ?? { questoes: null, peso: null, minimo: null }), [campo]: v } } }, quadro?.regrasConfirmadas ?? false, `${nome}: ${campo === 'questoes' ? 'total de questões' : campo === 'peso' ? 'peso' : 'nota mínima'} ${v ?? 'em branco'}`))
  const prioridade: PrioridadeConcurso = quadro?.prioridade ?? 'normal'

  return (
    <div className="folha-fundo centro" onClick={fechar}>
      <div className="folha folha-larga" role="dialog" aria-modal="true" aria-labelledby="pc-titulo" tabIndex={-1} ref={caixa} onClick={(e) => e.stopPropagation()}>
        <div className="folha-cabeca">
          <h2 id="pc-titulo">Quadro e regras do {concurso}</h2>
          <button type="button" className="fechar" aria-label="Fechar" onClick={fechar}>
            ×
          </button>
        </div>
        <p className="discreto folha-situacao">Vale só para o {concurso} e salva na hora. O que você deixar em branco continua estimado, e fica marcado assim.</p>

        <div className="grade-campos pc-campos">
          <label className="campo">
            <span>Data da prova</span>
            <input type="date" value={prova.data ?? ''} onChange={(ev) => atualizar((e) => definirDataDoConcurso(e, concurso, ev.target.value))} />
          </label>
          <label className="campo">
            <span>Versão do edital que vale</span>
            <input
              key={quadro?.versaoEdital ?? ''}
              defaultValue={quadro?.versaoEdital ?? ''}
              placeholder="Ex.: Edital original, Retificação 2"
              onBlur={(ev) => ev.target.value.trim() !== (quadro?.versaoEdital ?? '') && atualizar((e) => salvarQuadro(e, concurso, { versaoEdital: ev.target.value.trim() }, `Versão do edital: ${ev.target.value.trim() || 'em branco'}`))}
            />
          </label>
          <div className="campo">
            <span id="pc-prio">Importância para você</span>
            <div className="segmentado mini" role="radiogroup" aria-labelledby="pc-prio">
              {(['baixa', 'normal', 'alta'] as const).map((p) => (
                <button key={p} role="radio" aria-checked={prioridade === p} className={prioridade === p ? 'ativo' : ''} onClick={() => atualizar((e) => salvarQuadro(e, concurso, { prioridade: p }, `Importância: ${NOME_PRIORIDADE[p]}`))}>
                  {NOME_PRIORIDADE[p]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {(temDoPlano || trouxe) && (
          <div className="acoes-form">
            {temDoPlano && (
              <button
                type="button"
                className="botao secundario pequeno"
                onClick={() => atualizar((e) => { const r = trazerDoPlano(e, concurso); setTrouxe(r.trouxe); return r.estado })}
              >
                Usar o que o edital importado já trouxe para o {concurso}
              </button>
            )}
            {trouxe && <span className="discreto">Trazido como hipótese (confira e marque “Conferi estas regras no edital”): {trouxe.join('; ')}.</span>}
          </div>
        )}
        <h3>Questões da prova</h3>
        <p className="discreto">
          Você não precisa digitar as questões por matéria. Use <b>Preencher por prompt (IA)</b> em Regras de pontuação: o que o edital informar (total de cada bloco e, se houver, o número por matéria) entra como oficial. O que o edital não disser, o app prevê pelas provas anteriores já importadas (as do mesmo órgão, banca e cargo pesam mais), sempre fechando no total do bloco, e marca como previsão. Matéria que nenhuma prova cobriu, ou sem provas, fica com uma divisão provisória igual entre as matérias do bloco, indicada ao lado (os itens do edital nunca viram questões). Digitar um número só serve para corrigir: vale o seu e o resto do bloco se ajusta. Apague o número para voltar à previsão.
        </p>
        {q.blocos.map((b) => (
          <fieldset key={b.nome} className="pc-bloco">
            <legend>{b.nome}</legend>
            <div className="pc-bloco-campos">
              <label className="campo">
                <span>Total oficial do bloco</span>
                <input
                  key={`t-${b.nome}-${b.total ?? ''}-${b.totalOrigem}`}
                  inputMode="numeric"
                  defaultValue={b.totalOrigem === 'informado' ? String(b.total) : ''}
                  placeholder={b.totalOrigem === 'plano' ? `${b.total} (do plano)` : 'não informado'}
                  onBlur={(ev) => {
                    const v = lerNumero(ev.target.value)
                    if (v !== (b.totalOrigem === 'informado' ? b.total : null)) mudarBloco(b.nome, 'questoes', v === null ? null : Math.round(v))
                  }}
                />
              </label>
              <label className="campo">
                <span>Peso</span>
                <input
                  key={`p-${b.nome}-${q.regras.blocos[b.nome]?.peso ?? ''}`}
                  inputMode="decimal"
                  defaultValue={q.regras.blocos[b.nome]?.peso ?? ''}
                  placeholder="automático"
                  onBlur={(ev) => {
                    const v = lerNumero(ev.target.value)
                    if (v !== (q.regras.blocos[b.nome]?.peso ?? null)) mudarBloco(b.nome, 'peso', v)
                  }}
                />
              </label>
              <label className="campo">
                <span>Nota mínima do bloco</span>
                <input
                  key={`m-${b.nome}-${q.regras.blocos[b.nome]?.minimo ?? ''}`}
                  inputMode="decimal"
                  defaultValue={q.regras.blocos[b.nome]?.minimo ?? ''}
                  placeholder="sem mínimo"
                  onBlur={(ev) => {
                    const v = lerNumero(ev.target.value)
                    if (v !== (q.regras.blocos[b.nome]?.minimo ?? null)) mudarBloco(b.nome, 'minimo', v)
                  }}
                />
              </label>
            </div>
            <ul className="pc-materias">
              {b.materias.map((m) => {
                const informado = quadro?.materias[m.materia.id]
                return (
                  <li key={m.materia.id}>
                    <span className="pc-mat-nome">{m.materia.nome}</span>
                    <input
                      aria-label={`Questões de ${m.materia.nome}`}
                      key={`${m.materia.id}-${informado?.questoes ?? ''}-${informado?.origem ?? ''}`}
                      inputMode="numeric"
                      defaultValue={informado ? String(informado.questoes) : ''}
                      placeholder={m.origem === 'desconhecido' ? '?' : fmtQ(m.questoes)}
                      onBlur={(ev) => {
                        const v = lerNumero(ev.target.value)
                        if (v === (informado?.questoes ?? null)) return
                        atualizar((e) => definirQuestoesDaMateria(e, concurso, m.materia.id, v === null ? null : Math.round(v), informado?.origem ?? 'oficial'))
                      }}
                    />
                    {informado ? (
                      <select
                        aria-label={`Origem do número de ${m.materia.nome}`}
                        value={informado.origem}
                        onChange={(ev) => atualizar((e) => definirQuestoesDaMateria(e, concurso, m.materia.id, informado.questoes, ev.target.value as 'oficial' | 'estimado' | 'manual'))}
                      >
                        <option value="oficial">oficial</option>
                        <option value="estimado">estimado por mim (o app pode recalcular)</option>
                        <option value="manual">travado por mim (o app não muda)</option>
                      </select>
                    ) : (
                      <span className="discreto pc-origem">
                        {ROTULO_ORIGEM[m.origem]}
                        {m.esperado != null && ` · expectativa ${m.esperado.toFixed(2).replace('.', ',')}`}
                        {m.participacao != null && m.esperado == null && ` · participação ${Math.round(m.participacao * 100)}%`}
                        {m.confianca && ` · confiança ${m.confianca === 'media' ? 'média' : m.confianca === 'provisoria' ? 'provisória' : m.confianca === 'nenhuma' ? 'sem base' : m.confianca}`}
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
            <p className="discreto">
              Matérias somam {fmtQ(b.somaTudo)}
              {b.total !== null && <> de {fmtQ(b.total)} do bloco</>}.
            </p>
            {b.conflito && (
              <p className="erro" role="alert">
                {b.conflito}
              </p>
            )}
            {b.dpq && <ComoFoiCalculado dpq={b.dpq} titulo={`(${b.nome})`} />}
          </fieldset>
        ))}

        <h3>Regras de pontuação</h3>
        <p className="discreto">
          {q.regrasOrigem === 'informadas' && 'Conferidas no edital.'}
          {q.regrasOrigem === 'hipotese' && 'Hipótese: ainda não conferidas no edital.'}
          {q.regrasOrigem === 'plano' && 'Ainda não informadas para este concurso: vale a regra do plano.'}
        </p>
        <div className="acoes-form">
          <button type="button" className="botao pequeno" onClick={() => setPorPrompt(true)}>
            Preencher por prompt (IA)
          </button>
        </div>
        {porPrompt && (
          <RegrasPorPrompt
            regras={q.regras}
            blocos={q.blocos.map((b) => b.nome)}
            materias={q.blocos.flatMap((b) => b.materias.map((m) => ({ id: m.materia.id, nome: m.materia.nome })))}
            fechar={() => setPorPrompt(false)}
            aplicar={(p, ms) =>
              atualizar((e) => {
                let x = Object.keys(p).length ? definirRegrasDoConcurso(e, concurso, p, true, 'Regras lidas do prompt e conferidas na prévia') : e
                for (const m of ms ?? []) x = definirQuestoesDaMateria(x, concurso, m.id, m.questoes, 'oficial')
                return x
              })
            }
          />
        )}
        <div className="campo">
          <span id="pc-formula">Como a nota é calculada</span>
          <div className="segmentado mini" role="radiogroup" aria-labelledby="pc-formula">
            {(
              [
                ['blocos', 'Média dos blocos pelo peso'],
                ['pontos', 'Soma de acertos × peso'],
              ] as const
            ).map(([v, t]) => (
              <button key={v} role="radio" aria-checked={q.regras.formula === v} className={q.regras.formula === v ? 'ativo' : ''} onClick={() => atualizar((e) => definirRegrasDoConcurso(e, concurso, { formula: v }, quadro?.regrasConfirmadas ?? false, `Fórmula: ${t}`))}>
                {t}
              </button>
            ))}
          </div>
        </div>
        <label className="check-simples">
          <input type="checkbox" checked={q.regras.anulaErrada} onChange={(ev) => atualizar((e) => definirRegrasDoConcurso(e, concurso, { anulaErrada: ev.target.checked }, quadro?.regrasConfirmadas ?? false, `Errada anula certa: ${ev.target.checked ? 'sim' : 'não'}`))} /> Uma errada anula uma certa
        </label>
        <label className="campo">
          <span>Nota mínima geral (0 a 10)</span>
          <input
            key={`nm-${q.regras.notaMinima ?? ''}`}
            inputMode="decimal"
            defaultValue={q.regras.notaMinima ?? ''}
            placeholder="sem corte"
            onBlur={(ev) => {
              const v = lerNumero(ev.target.value)
              if (v !== q.regras.notaMinima) atualizar((e) => definirRegrasDoConcurso(e, concurso, { notaMinima: v }, quadro?.regrasConfirmadas ?? false, `Nota mínima: ${v ?? 'sem'}`))
            }}
          />
        </label>
        <label className="check-simples">
          <input type="checkbox" checked={quadro?.regrasConfirmadas ?? false} disabled={!quadro?.regras} onChange={(ev) => atualizar((e) => salvarQuadro(e, concurso, { regrasConfirmadas: ev.target.checked }, ev.target.checked ? 'Regras conferidas no edital' : 'Regras voltaram a hipótese'))} /> Conferi estas regras no edital
        </label>

        {quadro && quadro.historico.length > 0 && (
          <details className="pc-historico">
            <summary>Histórico do quadro (versão {quadro.versao})</summary>
            <ol>
              {quadro.historico.slice(0, 10).map((h) => (
                <li key={h.versao}>
                  <b>v{h.versao}</b> · {ddmmaaaa(h.em.slice(0, 10))} · {h.resumo}
                </li>
              ))}
            </ol>
          </details>
        )}
        <div className="acoes-form">
          <button type="button" className="botao" onClick={fechar}>
            Pronto
          </button>
        </div>
      </div>
    </div>
  )
}
