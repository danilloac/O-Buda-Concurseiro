import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { dataCurta } from '../dominio/datas'
import { hojeDoApp } from '../dados/hoje'
import { retornoReal } from '../dominio/retornoReal'
import { indicadoresDeEvolucao, LIMITES_INDICADORES, PERIODOS, type Comparacao, type Medida } from '../dominio/indicadores'

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`)
const num = (v: number, casas = 1) => v.toFixed(casas).replace('.', ',')
const pp = (v: number | null) => (v === null ? '' : `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 100))} p.p.`)
const qtd = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Seta e cor da variação; `melhorSobe` = false quando cair é bom (tempo por questão). */
function Variacao({ v, minimo = 0.02, melhorSobe = true, texto }: { v: number | null; minimo?: number; melhorSobe?: boolean; texto: string }) {
  if (v === null) return <span className="discreto">sem comparação</span>
  if (Math.abs(v) < minimo) return <span className="discreto">estável ({texto})</span>
  const bom = melhorSobe ? v > 0 : v < 0
  return (
    <span className={`ind-var ${bom ? 'bom' : 'ruim'}`}>
      {v > 0 ? '▲' : '▼'} {texto}
    </span>
  )
}

function Par({ rotulo, m, formato, sufixo }: { rotulo: string; m: Medida; formato: (v: number) => string; sufixo: string }) {
  return (
    <div className="ind-par">
      <span className="discreto">{rotulo}</span>
      <b>{m.valor === null ? 'sem dados' : formato(m.valor)}</b>
      <span className="discreto">{m.n > 0 ? `${m.n} ${sufixo}` : ''}</span>
    </div>
  )
}

function Cartao({ titulo, children, nota, vazio }: { titulo: string; children?: ReactNode; nota?: string; vazio?: string }) {
  return (
    <article className="cartao ind-card">
      <h2>{titulo}</h2>
      {vazio ? <p className="vazio">{vazio}</p> : children}
      {nota && <p className="discreto ind-nota">{nota}</p>}
    </article>
  )
}

function Comp({ c, titulo, formato, sufixo, variacao, melhorSobe = true, nota, vazio }: { c: Comparacao; titulo: string; formato: (v: number) => string; sufixo: string; variacao: (v: number) => string; melhorSobe?: boolean; nota?: string; vazio?: string }) {
  const semTudo = c.atual.valor === null && c.anterior.valor === null
  return (
    <Cartao titulo={titulo} nota={nota} vazio={semTudo ? vazio ?? 'Sem dados nos dois períodos.' : undefined}>
      <div className="ind-pares">
        <Par rotulo="Agora" m={c.atual} formato={formato} sufixo={sufixo} />
        <Par rotulo="Período anterior" m={c.anterior} formato={formato} sufixo={sufixo} />
      </div>
      {c.variacao !== null && c.aviso === null && <Variacao v={c.variacao} minimo={melhorSobe ? 0.02 : 1} melhorSobe={melhorSobe} texto={variacao(c.variacao)} />}
      {c.aviso && <p className="aviso-ind">{c.aviso}</p>}
    </Cartao>
  )
}

export function Indicadores() {
  const { estado } = useEstado()
  const hoje = hojeDoApp()
  const [dias, setDias] = useState<number>(30)
  const ind = useMemo(() => indicadoresDeEvolucao(estado, hoje, dias), [estado, hoje, dias])
  const retorno = useMemo(() => retornoReal(estado, hoje, dias), [estado, hoje, dias])
  const nomes = useMemo(() => new Map(estado.materias.map((m) => [m.id, m.nome])), [estado.materias])
  const maxSem = Math.max(1, ...ind.acerto.semanas.map((s) => s.resolvidas))
  const cob = ind.cobertura
  const rev = ind.revisoes
  const erros = ind.erros
  const pontos = ind.pontos

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">{estado.parametros.concurso}</div>
          <h1>Evolução</h1>
        </div>
      </header>
      <IntroTela id="indicadores" titulo="Evolução real, não só esforço">
        <p>
          Compara o período atual com o anterior, de mesmo tamanho, e mostra sempre quantas questões, revisões ou minutos sustentam cada número. Com amostra pequena, o número aparece como provisório. O app não
          guarda a dificuldade das questões, então uma mudança de acerto pode vir de provas mais fáceis ou mais difíceis. Os dados de inéditas e refeitas valem só a partir do dia em que você começar a informá-los.
        </p>
      </IntroTela>

      <section className="cartao ind-topo">
        <div className="segmentado mini periodos" role="radiogroup" aria-label="Período de comparação">
          {PERIODOS.map((p) => (
            <button key={p} type="button" role="radio" aria-checked={dias === p} onClick={() => setDias(p)}>
              {p} dias
            </button>
          ))}
        </div>
        <span className="discreto">
          {dataCurta(ind.atual.de)} a {dataCurta(ind.atual.ate)} contra {dataCurta(ind.anterior.de)} a {dataCurta(ind.anterior.ate)}
        </span>
      </section>

      <div className="grade duas ind-grade">
        <Comp
          c={ind.acerto.comparacao}
          titulo="Acerto no período"
          formato={pct}
          sufixo="questões"
          variacao={pp}
          vazio="Registre questões no Log para ver o acerto por período."
        />

        <Cartao titulo="Acerto por semana" vazio={ind.acerto.semanas.every((s) => s.resolvidas === 0) ? 'Sem questões nas últimas 8 semanas.' : undefined}>
          <ol className="ind-semanas">
            {ind.acerto.semanas.map((s) => (
              <li key={s.semana} title={`${dataCurta(s.semana)}: ${s.resolvidas} questões`}>
                <span className="ind-barra" style={{ height: `${Math.round((s.resolvidas / maxSem) * 100)}%` }} aria-hidden="true" />
                <b>{pct(s.pct)}</b>
                <span className="discreto">{dataCurta(s.semana)}</span>
                <span className="discreto">{s.resolvidas}</span>
              </li>
            ))}
          </ol>
          <p className="discreto ind-nota">A altura da barra é o número de questões da semana (embaixo de cada uma).</p>
        </Cartao>

        {ind.inRef.semInformacao ? (
          <Cartao
            titulo="Inéditas e refeitas"
            vazio="Ainda sem dados: ao lançar questões, abra “Inéditas, chutes e banca” e informe quantas eram refeitas. Os registros antigos não dizem isso, e o app não vai supor."
          />
        ) : (
          <>
            <Comp c={ind.inRef.ineditas} titulo="Acerto em questões inéditas" formato={pct} sufixo="questões" variacao={pp} nota={`${ind.inRef.informadas} questões do período atual têm a informação; ${ind.inRef.naoInformadas} não têm e ficam fora.`} />
            <Comp c={ind.inRef.refeitas} titulo="Acerto em questões refeitas" formato={pct} sufixo="questões" variacao={pp} />
          </>
        )}

        <Comp
          c={ind.tempo.comparacao}
          titulo="Tempo por questão"
          formato={(v) => `${Math.round(v)} s`}
          sufixo="questões"
          variacao={(v) => `${v > 0 ? '+' : '−'}${Math.abs(Math.round(v))} s`}
          melhorSobe={false}
          vazio="Precisa de sessões de questões (Raiz ou Ramos) e questões lançadas no mesmo dia e matéria."
          nota={`Minutos das sessões de questões ÷ questões do Log, só nos dias e matérias que têm as duas coisas${ind.tempo.semSessao ? ` (${qtd(ind.tempo.semSessao, 'questão ficou', 'questões ficaram')} de fora por falta de sessão)` : ''}. Queda é melhora só se o acerto se mantiver.`}
        />

        <Comp
          c={ind.produtividade.acertosPorHora}
          titulo="Acertos por hora de estudo"
          formato={(v) => num(v)}
          sufixo="min de estudo"
          variacao={(v) => `${v > 0 ? '+' : '−'}${num(Math.abs(v))}`}
          melhorSobe
          nota={`Todas as frentes de estudo entram no tempo, inclusive teoria e revisão. Questões por hora: ${ind.produtividade.questoesPorHora.atual.valor === null ? 'sem dados' : num(ind.produtividade.questoesPorHora.atual.valor)} agora.`}
          vazio="Precisa de sessões registradas e questões no Log."
        />

        <Cartao
          titulo="Retenção do conteúdo"
          vazio={ind.retencao.depoisDaPausa.atual.valor === null && ind.retencao.depoisDaPausa.anterior.valor === null ? `Nenhum assunto voltou depois de ${LIMITES_INDICADORES.pausaDias} dias ou mais sem questões neste período e no anterior.` : undefined}
        >
          <div className="ind-pares">
            <Par rotulo={`Depois de ${LIMITES_INDICADORES.pausaDias}+ dias parado`} m={ind.retencao.depoisDaPausa.atual} formato={pct} sufixo="questões" />
            <Par rotulo="Demais questões" m={ind.retencao.semPausa} formato={pct} sufixo="questões" />
          </div>
          {ind.retencao.depoisDaPausa.atual.valor !== null && ind.retencao.semPausa.valor !== null && (
            <p>
              <Variacao v={ind.retencao.depoisDaPausa.atual.valor - ind.retencao.semPausa.valor} texto={pp(ind.retencao.depoisDaPausa.atual.valor - ind.retencao.semPausa.valor)} /> <span className="discreto">contra as demais</span>
            </p>
          )}
          {ind.retencao.depoisDaPausa.aviso && <p className="aviso-ind">{ind.retencao.depoisDaPausa.aviso}</p>}
          <p className="discreto ind-nota">Acerto na volta a um assunto que ficou sem questões por duas semanas ou mais: quanto mais perto do restante, melhor a retenção.</p>
        </Cartao>

        <Cartao
          titulo="Efetividade das revisões"
          vazio={rev.feitas === 0 ? 'Nenhuma revisão agendada foi concluída neste período.' : undefined}
          nota={`Compara o acerto no assunto antes da revisão com o acerto nos ${LIMITES_INDICADORES.janelaDepoisRevisao} dias seguintes, com pelo menos ${LIMITES_INDICADORES.minAntesDepois} questões em cada lado.`}
        >
          <p>
            {qtd(rev.feitas, 'revisão feita', 'revisões feitas')}; {qtd(rev.avaliadas, 'tem', 'têm')} questões para medir.
          </p>
          {rev.avaliadas > 0 ? (
            <>
              <div className="ind-pares">
                <Par rotulo="Antes" m={rev.antes} formato={pct} sufixo="questões" />
                <Par rotulo="Depois" m={rev.depois} formato={pct} sufixo="questões" />
              </div>
              <Variacao v={rev.ganho} texto={pp(rev.ganho)} />
              {rev.provisorio && <p className="aviso-ind">Poucas revisões medidas: resultado provisório.</p>}
            </>
          ) : (
            <p className="aviso-ind">Sem questões do assunto antes e depois das revisões: ainda não dá para medir.</p>
          )}
        </Cartao>

        <Cartao
          titulo="Erros recorrentes"
          vazio={erros.persistem.length + erros.superados.length + erros.novos.length === 0 ? `Nenhum assunto com ${LIMITES_INDICADORES.errosRecorrente} erros ou mais neste período nem no anterior.` : undefined}
          nota={`Recorrente = ${LIMITES_INDICADORES.errosRecorrente} ou mais erros no mesmo assunto no período. Vem do Log; o caderno de erros do Tec guarda só a última leitura.`}
        >
          <ul className="ind-lista">
            <li>
              <b>{erros.persistem.length}</b> {erros.persistem.length === 1 ? 'segue' : 'seguem'} com erros nos dois períodos
              {erros.persistem.slice(0, 3).map((a) => (
                <span key={a.chave} className="discreto ind-detalhe">
                  {a.nome} ({nomes.get(a.materiaId) ?? ''}): {a.errosAnterior} → {a.errosAtual} {a.errosAtual === 1 ? 'erro' : 'erros'}
                </span>
              ))}
            </li>
            <li>
              <b>{erros.superados.length}</b> {erros.superados.length === 1 ? 'superado' : 'superados'} (voltaram à meta)
              {erros.superados.slice(0, 3).map((a) => (
                <span key={a.chave} className="discreto ind-detalhe">
                  {a.nome}: {a.errosAnterior} → {a.errosAtual} {a.errosAtual === 1 ? 'erro' : 'erros'}
                </span>
              ))}
            </li>
            <li>
              <b>{erros.novos.length}</b> {erros.novos.length === 1 ? 'novo' : 'novos'} neste período
              {erros.novos.slice(0, 3).map((a) => (
                <span key={a.chave} className="discreto ind-detalhe">
                  {a.nome}: {a.errosAtual} erros em {a.questoesAtual} questões
                </span>
              ))}
            </li>
          </ul>
          {erros.persistem.length > 0 && (
            <Link to="/recuperacao" className="botao secundario">
              Ver o plano de recuperação →
            </Link>
          )}
        </Cartao>

        <Cartao titulo="Nota projetada" vazio={pontos.semDados ? 'Sem estrutura de prova ou sem questões para projetar a nota.' : undefined} nota="Cenário intermediário da Nota simulada, calculado com as questões até cada data. É uma estimativa, não um resultado garantido.">
          <div className="ind-pares">
            <div className="ind-par">
              <span className="discreto">Início do período</span>
              <b>{pontos.antes === null ? 'sem dados' : num(pontos.antes, 2)}</b>
            </div>
            <div className="ind-par">
              <span className="discreto">Agora</span>
              <b>{pontos.agora === null ? 'sem dados' : num(pontos.agora, 2)}</b>
              <span className="discreto">{pontos.resolvidas} questões</span>
            </div>
          </div>
          {pontos.variacao !== null && <Variacao v={pontos.variacao} minimo={0.005} texto={`${pontos.variacao > 0 ? '+' : '−'}${num(Math.abs(pontos.variacao), 2)} ponto`} />}
          {pontos.provisorio && !pontos.semDados && <p className="aviso-ind">Poucos dados: variação provisória.</p>}
          <Link to="/nota-simulada" className="botao secundario">
            Abrir a Nota simulada →
          </Link>
        </Cartao>


        <Cartao
          titulo="Acerto por banca (Log)"
          vazio={ind.bancasLog.bancas.length === 0 ? 'Nenhuma questão do Log com banca informada. Ao lançar questões, abra “Inéditas, chutes e banca” e informe a banca. Os registros antigos não dizem a banca, e o app não vai supor.' : undefined}
          nota={`Compara o período atual com o anterior só dentro de cada banca.${ind.bancasLog.semBanca ? ` ${ind.bancasLog.semBanca} questões do Log estão sem banca e ficam de fora.` : ''} A dificuldade das provas varia entre bancas: compare uma banca com ela mesma.`}
        >
          <ul className="ind-lista">
            {ind.bancasLog.bancas.map((b) => (
              <li key={b.banca}>
                <b>{b.banca}</b>{' '}
                <span>
                  {b.comparacao.atual.valor === null ? 'sem questões no período' : pct(b.comparacao.atual.valor)}
                  <span className="discreto">
                    {' '}
                    ({b.comparacao.atual.n} q) · antes {b.comparacao.anterior.valor === null ? 'sem dados' : `${pct(b.comparacao.anterior.valor)} (${b.comparacao.anterior.n} q)`}
                  </span>
                </span>{' '}
                {b.comparacao.variacao !== null && b.comparacao.aviso === null ? <Variacao v={b.comparacao.variacao} texto={pp(b.comparacao.variacao)} /> : <span className="discreto">{b.comparacao.aviso}</span>}
              </li>
            ))}
          </ul>
        </Cartao>

        <Cartao
          titulo="Retorno real por hora"
          vazio={retorno.linhas.length === 0 ? 'Sem estudo nem questões nestes períodos.' : undefined}
          nota="Observado: diferença de acerto entre os dois períodos, convertida em pontos de nota pelo peso da matéria e dividida pelas horas estudadas (sessões). Estimado: o que o motor espera por hora de estudo. Mostra associação, não prova que o estudo causou a mudança: a prova pode ter ficado mais fácil, o acerto pode variar por acaso."
        >
          <p className="discreto">
            {retorno.totalPorHora === null ? 'Ainda sem matéria com dados suficientes para medir.' : `Somando as matérias com número: ${retorno.totalPorHora >= 0 ? '+' : '−'}${num(Math.abs(retorno.totalPorHora), 2)} ponto por hora de estudo.`}
          </p>
          <ul className="ind-lista">
            {retorno.linhas.slice(0, 8).map((l) => (
              <li key={l.materiaId}>
                <b>{l.nome}</b>{' '}
                {l.porHora === null ? (
                  <span className="discreto">sem dados: {l.semDados ?? 'amostra pequena.'}</span>
                ) : (
                  <span>
                    {l.porHora >= 0 ? '+' : '−'}
                    {num(Math.abs(l.porHora), 2)} ponto/h observado
                    {l.estimado !== null && <span className="discreto"> · estimado {num(l.estimado, 2)}/h</span>}
                    <span className="discreto">
                      {' '}
                      · acerto {pct(l.antes.acerto)} → {pct(l.depois.acerto)} ({l.antes.resolvidas} e {l.depois.resolvidas} questões) · {l.minutos} min · confiança {l.confianca}
                    </span>
                  </span>
                )}
              </li>
            ))}
          </ul>
          {retorno.metodos.length > 0 && (
            <p className="discreto">
              Nas matérias que subiram, o tempo foi: {retorno.metodos.map((m) => `${m.nome.toLowerCase()} ${Math.round(m.parte * 100)}%`).join(', ')}. É só a distribuição do tempo, não o efeito de cada método.
            </p>
          )}
        </Cartao>

        <Cartao
          titulo="Cobertura por questões"
          vazio={cob.totalItens === 0 ? 'O plano não tem itens de edital.' : undefined}
          nota={`Cobertura por questões: o item conta quando tem pelo menos uma questão no Log, ligada pelo Tec × edital${cob.questoesSemItem ? `; ${cob.questoesSemItem} questões estão em tópicos sem item e não entram` : ''}. Estudado não é aprendido: “aprendido” exige acerto na meta com confiança.`}
        >
          <div className="ind-pares">
            <div className="ind-par">
              <span className="discreto">Início do período</span>
              <b>{pct(cob.comQuestoesAntes / cob.totalItens)}</b>
              <span className="discreto">
                {cob.comQuestoesAntes} de {cob.totalItens} itens
              </span>
            </div>
            <div className="ind-par">
              <span className="discreto">Agora</span>
              <b>{pct(cob.comQuestoesAgora / cob.totalItens)}</b>
              <span className="discreto">
                {cob.comQuestoesAgora} de {cob.totalItens} itens
              </span>
            </div>
            <div className="ind-par">
              <span className="discreto">Aprendidos</span>
              <b>{cob.aprendidos}</b>
              <span className="discreto">itens na meta</span>
            </div>
          </div>
          <Link to="/edital" className="botao secundario">
            Abrir o Edital →
          </Link>
        </Cartao>

        <Cartao
          titulo="Evolução por banca"
          vazio={ind.bancas.length === 0 ? 'Sem simulados com banca informada. As questões do Log com banca têm o cartão ao lado.' : undefined}
        >
          <ul className="ind-lista">
            {ind.bancas.map((b) => (
              <li key={b.banca}>
                <b>{b.banca}</b> <span className="discreto">{qtd(b.simulados, 'simulado', 'simulados')}, {b.questoes} questões</span>
                <span className="discreto ind-detalhe">{b.serie.map((s) => pct(s.pct)).join(' → ')}</span>
                {b.variacao !== null ? <Variacao v={b.variacao} texto={`${pp(b.variacao)} no último`} /> : <span className="aviso-ind">Um só simulado: sem evolução ainda.</span>}
              </li>
            ))}
          </ul>
        </Cartao>
      </div>

      <section className="cartao ind-assuntos">
        <h2>Evolução por assunto</h2>
        <p className="discreto">
          Só entram assuntos com {LIMITES_INDICADORES.minPorAssunto} questões ou mais nos dois períodos. O assunto é o item do edital ligado ao tópico do Tec; tópicos sem item aparecem pelo nome do Tec.
        </p>
        {ind.assuntos.comparaveis === 0 ? (
          <p className="vazio">Nenhum assunto com amostra nos dois períodos{ind.assuntos.semAmostra ? ` (${qtd(ind.assuntos.semAmostra, 'assunto tem', 'assuntos têm')} questões agora, mas poucas para comparar)` : ''}.</p>
        ) : (
          <div className="grade duas">
            {([['Melhoraram', ind.assuntos.melhoraram], ['Pioraram', ind.assuntos.pioraram]] as const).map(([nome, lista]) => (
              <div key={nome}>
                <h3>{nome}</h3>
                {lista.length === 0 ? (
                  <p className="vazio">Nenhum.</p>
                ) : (
                  <ul className="ind-lista">
                    {lista.map((a) => (
                      <li key={a.chave}>
                        <b>{a.nome}</b> {a.nivel >= 2 && <span className="chip">subassunto</span>}
                        <span className="discreto ind-detalhe">
                          {nomes.get(a.materiaId) ?? ''} · {pct(a.anterior.valor)} ({a.anterior.n}) → {pct(a.atual.valor)} ({a.atual.n}) · {pp(a.variacao)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
        <p className="discreto ind-nota">{qtd(ind.assuntos.comparaveis, 'assunto comparável', 'assuntos comparáveis')}.</p>
      </section>
    </>
  )
}
