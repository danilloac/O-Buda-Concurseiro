import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useEstado } from '../../dados/Estado'
import { FichaDaProva } from '../FichaDaProva'
import {
  aplicarReprocesso,
  atualizarGabarito,
  ativarProva,
  compararProvas,
  corrigirClassificacao,
  corrigirFicha,
  excluirProva,
  desfazerRetiradaDeProvas,
  resumoDeRetirarTodas,
  retiradaDesfazivel,
  retirarTodasAsProvas,
  pares,
  promptDeReanalise,
  previaDoReprocesso,
} from '../../dominio/centralProvas'
import type { ImpactoDaAtualizacao } from '../../dominio/central'
import { dataCurta } from '../../dominio/datas'
import { hojeDoApp } from '../../dados/hoje'
import { provasDoEstado } from '../../dominio/importacao'
import { criterioDoPlano } from '../../dominio/incidencia'
import { provasQuePrecisamDeCorrecao, situacaoDaClassificacao, situacaoDaProva, textoDaCobertura } from '../../dominio/validacaoProva'
import { escalaDaProva, possivelmenteSemAnuladas, motivoDeFora, rotuloDaProva, semDadosDaProva, somaDaProva, type FichaProva, type ProvaAnterior } from '../../dominio/provasAnteriores'
import { AjudaProvas } from '../AjudaProvas'
import { PlanejarFontes } from '../PlanejarFontes'
import { AdicionarProva } from './AdicionarProva'
import { AproveitarProvas } from './AproveitarProvas'
import { ligacoesFracasDaProva, tirarLigacoesFracas } from '../../dominio/reaproveitarProvas'
import { ProvasParaReclassificar } from './ProvasParaReclassificar'
import { QuestoesSemItem } from './QuestoesSemItem'
import { ImpactoLista } from './ImpactoLista'
import { useCopiar } from './useCopiar'

const num = (v: number) => (Math.round(v * 10) / 10).toString().replace('.', ',')

export function ProvasCentral() {
  const { estado, lerEstado, atualizar } = useEstado()
  const provas = useMemo(() => provasDoEstado(estado), [estado])
  const criterio = criterioDoPlano(estado, '', hojeDoApp())
  const [adicionando, setAdicionando] = useState(provas.length === 0)
  const [params] = useSearchParams()
  const [aproveitando, setAproveitando] = useState(params.get('aproveitar') === '1')
  const [retirando, setRetirando] = useState(false)
  const [aberta, setAberta] = useState<string | null>(null)
  const [comparar, setComparar] = useState<string[]>([])
  const [ultimo, setUltimo] = useState<{ titulo: string; impacto: ImpactoDaAtualizacao } | null>(null)
  const sobrepostas = useMemo(() => pares(provas), [provas])
  const hoje = hojeDoApp()

  const aplicar = (titulo: string, f: (e: ReturnType<typeof lerEstado>) => { estado: ReturnType<typeof lerEstado>; impacto: ImpactoDaAtualizacao; erro?: string }) => {
    const r = f(lerEstado())
    if (r.erro) {
      setUltimo({ titulo: 'Não aplicado', impacto: r.impacto })
      return
    }
    atualizar(() => r.estado)
    setUltimo({ titulo, impacto: r.impacto })
  }
  const precisam = useMemo(() => provasQuePrecisamDeCorrecao(provas), [provas])
  const comLigacaoFraca = useMemo(() => provas.map((p) => ({ prova: p, n: ligacoesFracasDaProva(p).length })).filter((x) => x.n > 0), [provas])

  const duas = comparar.length === 2 ? comparar.map((id) => provas.find((p) => p.id === id)).filter((p): p is ProvaAnterior => !!p) : []

  return (
    <>
      <section className="cartao">
        <div className="secao-titulo">
          <h2>Provas anteriores</h2>
          <button className="botao pequeno" onClick={() => setAdicionando(!adicionando)}>
            {adicionando ? 'Fechar' : 'Adicionar prova'}
          </button>
          <button className="botao secundario pequeno" onClick={() => setAproveitando(!aproveitando)}>
            {aproveitando ? 'Fechar' : 'Aproveitar de outro plano'}
          </button>
          {provas.length > 0 && (
            <button className="botao perigo pequeno" onClick={() => setRetirando(!retirando)}>
              Retirar todas
            </button>
          )}
        </div>
        <p className="discreto">
          É daqui que sai a incidência de cada assunto. Adicionar, corrigir, desativar ou excluir uma prova recalcula as prioridades na hora; os filtros e
          pesos continuam em <a href="/pontos-da-prova">Pontos da prova</a> e só valem no plano quando você toca em “Usar no plano”.
        </p>
        {provas.length === 0 && <p className="vazio-texto">Nenhuma prova cadastrada. Sem provas, as recomendações por incidência ficam provisórias e nada é estimado por conta própria.</p>}
      </section>

      {retiradaDesfazivel(estado, hoje) && !retirando && (
        <section className="cartao" role="status">
          <h3>Provas retiradas: {estado.ultimaRetiradaDeProvas?.resumo}</h3>
          <p className="discreto">
            Dá para desfazer até {dataCurta(estado.ultimaRetiradaDeProvas?.ate ?? hoje)}. As provas voltam com as fichas, as contagens e a incidência de antes; o que você
            adicionou depois fica. Vale em todos os aparelhos.
          </p>
          <button className="botao secundario pequeno" onClick={() => {
              const r = desfazerRetiradaDeProvas(lerEstado(), hoje)
              atualizar((e) => desfazerRetiradaDeProvas(e, hoje).estado)
              setUltimo({ titulo: 'Retirada desfeita', impacto: r.impacto })
            }}>
            Desfazer a retirada
          </button>
        </section>
      )}

      {retirando && provas.length > 0 && (
        <section className="cartao" role="alertdialog" aria-label="Retirar todas as provas">
          <h3>
            Retirar {provas.length === 1 ? 'a prova' : `as ${provas.length} provas`} deste plano?
          </h3>
          <p>
            Saem {resumoDeRetirarTodas(lerEstado()).questoes} questões da base. A incidência que elas geraram sai junto: incidência, tendência e questões
            previstas por matéria voltam a ficar sem previsão (divisão neutra provisória, sem inventar números) até você importar provas de novo. Estudos, registros e as outras partes do plano
            não mudam, e os outros planos também não. Vale em todos os seus aparelhos. Dá para desfazer por 7 dias.
          </p>
          <div className="acoes">
            <button
              className="botao perigo pequeno"
              onClick={() => {
                const r = retirarTodasAsProvas(lerEstado(), hoje)
                atualizar((e) => retirarTodasAsProvas(e, hoje).estado)
                setUltimo({ titulo: 'Todas as provas retiradas', impacto: r.impacto })
                setRetirando(false)
                setAberta(null)
                setComparar([])
              }}
            >
              Sim, retirar todas
            </button>
            <button className="botao secundario pequeno" onClick={() => setRetirando(false)}>
              Cancelar
            </button>
          </div>
        </section>
      )}

      <AjudaProvas provas={provas} />
      <details className="cartao">
        <summary>Planejar minhas fontes: quais provas baixar e quais filtros criar</summary>
        <PlanejarFontes />
      </details>

      <QuestoesSemItem />
      <ProvasParaReclassificar />

      {adicionando && <AdicionarProva
          aoTerminar={(resumo, impacto) => {
            setUltimo({ titulo: resumo, impacto })
            setAdicionando(false)
          }}
        />}

      {aproveitando && (
        <AproveitarProvas
          aoTerminar={(resumo, impacto) => {
            setUltimo({ titulo: resumo, impacto })
            setAproveitando(false)
          }}
        />
      )}

      {ultimo && (
        <section className="cartao" role="status">
          <div className="secao-titulo">
            <h3>{ultimo.titulo}</h3>
            <button className="botao secundario pequeno" onClick={() => setUltimo(null)}>
              Fechar
            </button>
          </div>
          <ImpactoLista linhas={ultimo.impacto.linhas} resumo={ultimo.impacto.resumo} />
        </section>
      )}

      {comLigacaoFraca.length > 0 && (
        <section className="cartao aviso-sobreposicao" role="alert">
          <h3>{comLigacaoFraca.length === 1 ? 'Uma prova aproveitada tem ligações fracas' : `${comLigacaoFraca.length} provas aproveitadas têm ligações fracas`}</h3>
          <p className="discreto">
            Alguns assuntos entraram por ligação de confiança baixa e podem estar no assunto errado. “Tirar as ligações fracas” devolve essas questões a “sem classificação”; as ligações boas e as que você escolheu à mão ficam. Para ligar de novo à mão, exclua a prova e use “Aproveitar de outro plano”.
          </p>
          <ul>
            {comLigacaoFraca.map(({ prova, n }) => (
              <li key={prova.id}>
                <b>{rotuloDaProva(prova)}</b>: {n} {n === 1 ? 'assunto' : 'assuntos'}{' '}
                <button className="botao secundario pequeno" onClick={() => atualizar((e) => tirarLigacoesFracas(e, prova.id, hojeDoApp()))}>
                  Tirar as ligações fracas
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {precisam.length > 0 && (
        <section className="cartao aviso-sobreposicao" role="alert">
          <h3>{precisam.length === 1 ? 'Uma prova precisa de correção' : `${precisam.length} provas precisam de correção`}</h3>
          <p className="discreto">
            Elas já estavam salvas com contagem que não fecha. Continuam valendo (reduzidas na mesma proporção, para não pesarem mais que o total) até você corrigir; nada foi apagado.
          </p>
          <ul>
            {precisam.map(({ prova, erros }) => (
              <li key={prova.id}>
                <b>{rotuloDaProva(prova)}</b>: {erros[0]}{' '}
                <button className="botao secundario pequeno" onClick={() => setAberta(prova.id)}>
                  Corrigir
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sobrepostas.length > 0 && (
        <section className="cartao aviso-sobreposicao">
          <h3>Possível mesma prova contada duas vezes</h3>
          <ul>
            {sobrepostas.map(([a, b]) => (
              <li key={a.id + b.id}>
                “{rotuloDaProva(a)}” e “{rotuloDaProva(b)}” têm a mesma banca, data e cargo. Podem ser cadernos diferentes do mesmo exame: deixe só um ativo.
              </li>
            ))}
          </ul>
        </section>
      )}

      {provas.length > 0 && (
        <ul className="lista-provas">
          {provas.map((p) => {
            const fora = motivoDeFora(p, criterio.filtro, hojeDoApp())
            const escala = escalaDaProva(p)
            const situacao = situacaoDaProva(p)
            const classif = situacaoDaClassificacao(p)
            const conf = Object.values(p.confianca ?? {})
            const confMedia = conf.length ? conf.reduce((s, c) => s + c, 0) / conf.length : null
            return (
              <li key={p.id} className={`cartao prova-central${fora ? ' fora' : ''}`}>
                <div className="prova-central-cab">
                  <div>
                    <b>{rotuloDaProva(p)}</b>
                    <div className="discreto">
                      {num(somaDaProva(p) * escala)} questões em {Object.keys(p.contagens).length} assuntos
                      {p.total ? ` · prova de ${p.total}` : ''}
                      {p.anuladas ? ` · ${p.anuladas} anulada(s)` : ''}
                      {p.adicionadaEm ? ` · entrou em ${p.adicionadaEm.split('-').reverse().join('/')}` : ''}
                      {p.fonte ? ` · ${p.fonte}` : ''}
                    </div>
                    {!semDadosDaProva(p) && p.total ? <div className="discreto">{textoDaCobertura(situacao.cobertura)}</div> : null}
                  </div>
                  <div className="prova-central-chips">
                    {fora ? <span className="chip acento">fora da conta: {fora}</span> : <span className="chip primaria">conta na incidência</span>}
                    {semDadosDaProva(p) && <span className="chip">sem dados da prova</span>}
                    {confMedia !== null && confMedia < 0.8 && <span className="chip acento">classificação a conferir</span>}
                    {possivelmenteSemAnuladas(p) && <span className="chip acento" title="A soma das contagens é igual ao total menos as anuladas. Pode ser coincidência: confira se as anuladas entraram nas contagens e marque abaixo, em Gabarito.">conferir anuladas</span>}
                    {situacao.precisaCorrecao && <span className="chip acento" title={situacao.erros.join(' ')}>precisa de correção</span>}
                    {classif.estado === 'incompleta' && <span className="chip acento" title={classif.motivos.join(' ')}>classificação incompleta</span>}
                    {classif.estado === 'legado' && <span className="chip acento" title={classif.motivos.join(' ')}>convenção das anuladas desconhecida</span>}
                    {escala < 1 && <span className="chip acento">reduzida a {Math.round(escala * 100)}%</span>}
                    {p.contrato === 'detalhado-v1' && <span className="chip">contrato detalhado</span>}
                  </div>
                </div>
                <div className="acoes-form">
                  <label className="check-simples">
                    <input type="checkbox" checked={p.ativa !== false} onChange={(e) => aplicar(e.target.checked ? 'Prova ativada' : 'Prova desativada', (x) => ativarProva(x, p.id, e.target.checked, hoje))} /> Ativa neste plano
                  </label>
                  <label className="check-simples">
                    <input
                      type="checkbox"
                      checked={comparar.includes(p.id)}
                      onChange={(e) => setComparar((c) => (e.target.checked ? [...c, p.id].slice(-2) : c.filter((x) => x !== p.id)))}
                    />{' '}
                    Comparar
                  </label>
                  <button className="botao secundario pequeno" onClick={() => setAberta(aberta === p.id ? null : p.id)}>
                    {aberta === p.id ? 'Fechar detalhes' : 'Detalhes e correções'}
                  </button>
                </div>
                {aberta === p.id && <DetalheDaProva prova={p} aplicar={aplicar} fechar={() => setAberta(null)} />}
              </li>
            )
          })}
        </ul>
      )}

      {duas.length === 2 && <Comparacao a={duas[0]} b={duas[1]} />}
    </>
  )
}

function Comparacao({ a, b }: { a: ProvaAnterior; b: ProvaAnterior }) {
  const { estado } = useEstado()
  const c = useMemo(() => compararProvas(estado, a, b), [estado, a, b])
  const pct = (v: number) => `${Math.round(v * 100)}%`
  return (
    <section className="cartao">
      <h3>Comparar provas</h3>
      <p className="discreto">
        Parte de cada prova no total dela, para provas de tamanhos diferentes. A: {rotuloDaProva(a)} ({num(c.totalA)} questões). B: {rotuloDaProva(b)} ({num(c.totalB)} questões).
      </p>
      <div className="tabela-rolagem longa">
        <table className="tabela">
          <thead>
            <tr>
              <th>Assunto</th>
              <th>A</th>
              <th>B</th>
              <th>Diferença</th>
            </tr>
          </thead>
          <tbody>
            {c.linhas.slice(0, 25).map((l) => (
              <tr key={l.n}>
                <td className="celula-livre">
                  {l.item}
                  <div className="discreto">{l.materia}</div>
                </td>
                <td>
                  {num(l.a)} ({pct(l.parteA)})
                </td>
                <td>
                  {num(l.b)} ({pct(l.parteB)})
                </td>
                <td>{l.parteA - l.parteB > 0 ? '+' : ''}{Math.round((l.parteA - l.parteB) * 100)} p.p.</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {c.linhas.length > 25 && <p className="discreto">Mostrando as 25 maiores diferenças de {c.linhas.length} assuntos.</p>}
    </section>
  )
}

function DetalheDaProva({
  prova,
  aplicar,
  fechar,
}: {
  prova: ProvaAnterior
  aplicar: (titulo: string, f: (e: ReturnType<ReturnType<typeof useEstado>['lerEstado']>) => { estado: ReturnType<ReturnType<typeof useEstado>['lerEstado']>; impacto: ImpactoDaAtualizacao }) => void
  fechar: () => void
}) {
  const { estado } = useEstado()
  const { estado: copiado, copiar } = useCopiar()
  const classif = situacaoDaClassificacao(prova)
  const hoje = hojeDoApp()
  const [anuladas, setAnuladas] = useState(String(prova.anuladas))
  const [confirmar, setConfirmar] = useState(false)
  const [contagens, setContagens] = useState<Record<number, string>>(() => Object.fromEntries(Object.entries(prova.contagens).map(([n, q]) => [n, String(q)])))
  const [novoItem, setNovoItem] = useState('')
  const itens = estado.editalItens
  const nome = (n: number) => itens.find((i) => i.n === n)?.item ?? `item ${n} (já não está no edital)`
  const repro = useMemo(() => previaDoReprocesso(estado, prova.id), [estado, prova.id])
  const mexeu = Object.entries(contagens).some(([n, q]) => Number(q) !== (prova.contagens[Number(n)] ?? 0)) || Object.keys(prova.contagens).some((n) => !(n in contagens))

  return (
    <div className="detalhe-prova">
      <FichaDaProva
        prova={prova}
        onMudar={(m: Partial<FichaProva>) => aplicar('Ficha corrigida', (e) => corrigirFicha(e, prova.id, m, hoje))}
        onTirar={() => setConfirmar(true)}
      />

      <h4>Gabarito</h4>
      <div className="acoes-form">
        <label className="campo campo-min">
          <span>Questões anuladas{prova.gabaritoEm ? ` (atualizado em ${prova.gabaritoEm.split('-').reverse().join('/')})` : ''}</span>
          <input type="number" min={0} value={anuladas} onChange={(e) => setAnuladas(e.target.value)} />
        </label>
        <button className="botao secundario pequeno" disabled={Number(anuladas) === prova.anuladas} onClick={() => aplicar('Gabarito atualizado', (e) => atualizarGabarito(e, prova.id, Number(anuladas), hoje))}>
          Salvar gabarito
        </button>
      </div>
      <label className="campo campo-min">
        <span>As contagens por assunto incluem as anuladas?</span>
        <select
          value={prova.anuladasNasContagens ?? 'nao-sei'}
          onChange={(ev) => aplicar('Ficha corrigida', (e) => corrigirFicha(e, prova.id, { anuladasNasContagens: ev.target.value as 'sim' | 'nao' | 'nao-sei' }, hoje))}
        >
          <option value="nao-sei">Não sei</option>
          <option value="sim">Sim, estão incluídas</option>
          <option value="nao">Não, ficaram de fora</option>
        </select>
      </label>
      <p className="discreto">O app guarda quantas questões foram anuladas, não cada questão: é só informação: questão anulada conta na incidência, porque mostra o interesse da banca no assunto. Total publicado, anuladas e classificadas são números independentes: o app não soma nada sozinho.{prova.versaoPrompt ? ` Convenção do prompt: ${prova.versaoPrompt}.` : ''}</p>

      {classif.reanalisar && (
        <div className="aviso">
          <p><b>{classif.estado === 'incompleta' ? 'Classificação incompleta.' : 'Convenção das anuladas desconhecida.'}</b> {classif.motivos.join(' ')} O app não imputa nada às questões que faltam.</p>
          <button className="botao secundario pequeno" onClick={() => copiar(promptDeReanalise(estado, prova))}>
            {copiado === 'copiado' ? 'Prompt copiado' : 'Copiar prompt de reanálise'}
          </button>
          <p className="discreto">Leve o prompt, junto com o arquivo da prova, a qualquer IA e cole a resposta em “Adicionar prova”: como a identificação é a mesma, o app oferece trocar as contagens, sem duplicar a prova.</p>
          {copiado === 'falhou' && <p className="erro">Não consegui copiar sozinho.</p>}
        </div>
      )}

      <h4>Classificação por assunto</h4>
      <p className="discreto">Corrija quantas questões a prova tem em cada assunto. Zere uma linha para tirá-la. O que você muda aqui vira “manual” (confiança máxima).</p>
      <div className="tabela-rolagem">
        <table className="tabela">
          <tbody>
            {Object.keys(contagens)
              .map(Number)
              .map((n) => (
                <tr key={n}>
                  <td className="celula-livre">
                    {nome(n)}
                    {prova.confianca?.[n] !== undefined && prova.confianca[n] < 0.8 && <span className="chip acento">a conferir</span>}
                  </td>
                  <td>
                    <input
                      className="entrada-curta"
                      type="number"
                      min={0}
                      aria-label={`Questões em ${nome(n)}`}
                      value={contagens[n]}
                      onChange={(e) => setContagens((c) => ({ ...c, [n]: e.target.value }))}
                    />
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <div className="acoes-form">
        <select aria-label="Acrescentar assunto" value={novoItem} onChange={(e) => setNovoItem(e.target.value)}>
          <option value="">Acrescentar um assunto…</option>
          {itens
            .filter((i) => !(i.n in contagens))
            .map((i) => (
              <option key={i.n} value={i.n}>
                {estado.materias.find((m) => m.id === i.materiaId)?.nome} · {i.item.slice(0, 70)}
              </option>
            ))}
        </select>
        <button className="botao secundario pequeno" disabled={!novoItem} onClick={() => (setContagens((c) => ({ ...c, [novoItem]: '1' })), setNovoItem(''))}>
          Acrescentar
        </button>
        <button
          className="botao pequeno"
          disabled={!mexeu}
          onClick={() => aplicar('Classificação corrigida', (e) => corrigirClassificacao(e, prova.id, Object.fromEntries(Object.entries(contagens).map(([n, q]) => [Number(n), Number(q) || 0])), hoje))}
        >
          Salvar classificação
        </button>
      </div>

      <h4>Reprocessar</h4>
      {!repro ? (
        <p className="discreto">Esta prova entrou sem o texto original guardado (veio de uma versão antiga do app): não dá para reprocessar. Cole de novo para refazer.</p>
      ) : repro.mudancas.length === 0 ? (
        <p className="discreto">Refeita com o edital de agora, a classificação sai igual. Nada a reprocessar.</p>
      ) : (
        <>
          <p className="discreto">Com o edital de agora, {repro.mudancas.length} assuntos mudariam:</p>
          <ul className="impacto-lista">
            {repro.mudancas.slice(0, 8).map((m) => (
              <li key={m.n}>
                <span className="impacto-titulo">{m.item}</span>
                <span className="impacto-numeros">
                  <span className="discreto">{num(m.antes)}</span> → <b>{num(m.depois)}</b>
                </span>
              </li>
            ))}
          </ul>
          <button className="botao secundario pequeno" onClick={() => aplicar('Prova reprocessada', (e) => aplicarReprocesso(e, prova.id, {}, hoje))}>
            Reprocessar com o edital atual
          </button>
        </>
      )}

      <h4>Excluir</h4>
      {confirmar ? (
        <div className="aviso" role="alertdialog" aria-label="Confirmar exclusão da prova">
          <span>
            Excluir “{rotuloDaProva(prova)}”? As {Math.round(somaDaProva(prova))} questões saem da incidência. Seus registros de estudo não mudam. Se só quer parar de usar, desative.
          </span>
          <div className="acoes-form">
            <button className="botao perigo pequeno" onClick={() => (aplicar('Prova excluída', (e) => excluirProva(e, prova.id, hoje)), fechar())}>
              Excluir
            </button>
            <button className="botao secundario pequeno" onClick={() => setConfirmar(false)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button className="botao secundario pequeno" onClick={() => setConfirmar(true)}>
          Excluir esta prova
        </button>
      )}
    </div>
  )
}
