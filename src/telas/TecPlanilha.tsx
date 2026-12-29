import { ItemEquivalente } from '../componentes/TopicoTec'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { lerArquivoComoAbas as lerArquivo } from '../dados/arquivoPlanilha'
import { useEstado } from '../dados/Estado'
import { IntroTela } from '../componentes/Ajuda'
import { tagsDe } from '../dominio/causasErros'
import { semAcento } from '../dominio/importacao'
import { dataCurta } from '../dominio/datas'
import { hojeDoApp } from '../dados/hoje'
import { fmtPct } from '../dominio/log'
import {
  COLUNAS_VAZIAS,
  ID_NOVA,
  aplicarPlanilha,
  aplicarPlanilhaDeTag,
  aplicarPlanilhaEmOutro,
  lerCsv,
  lerTabela,
  linkCsvDoSheets,
  logAtrasDaBase,
  previaPlanilha,
  reconhecerColunas,
  sugerirMateria,
  type Colunas,
  type Destinos,
  type OpcoesPlanilha,
  type ResumoPlanilha,
} from '../dominio/tecPlanilha'

interface Aba {
  nome: string
  linhas: string[][]
}

const CHAVE_DESTINOS = 'buda:tec-planilha:destinos'
const lerDestinos = (): Destinos => {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_DESTINOS) ?? '{}') as Destinos
  } catch {
    return {}
  }
}

const PAPEIS: { chave: keyof Colunas; nome: string; opcional?: boolean }[] = [
  { chave: 'materia', nome: 'Matéria', opcional: true },
  { chave: 'hierarquia', nome: 'Hierarquia (código)', opcional: true },
  { chave: 'topico', nome: 'Assunto / tópico' },
  { chave: 'acertos', nome: 'Acertos', opcional: true },
  { chave: 'erros', nome: 'Erros', opcional: true },
  { chave: 'total', nome: 'Total resolvidas', opcional: true },
]

export function TecPlanilha() {
  const { estado, cofre, atualizarCofre } = useEstado()
  const [abas, setAbas] = useState<Aba[] | null>(null)
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [abaN, setAbaN] = useState(0)
  const [link, setLink] = useState('')
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [manual, setManual] = useState<{ indice: number; colunas: Colunas } | null>(null)
  const [escolhas, setEscolhas] = useState<Destinos>(lerDestinos)
  const [data, setData] = useState(hojeDoApp())
  const primeiraVez = !estado.tecBase || Object.keys(estado.tecBase).length === 0
  const [modo, setModo] = useState<OpcoesPlanilha['modo']>('diferenca')
  const [todos, setTodos] = useState(false)
  const atras = logAtrasDaBase(estado)
  const [contraLogManual, setContraLog] = useState<boolean | null>(null)
  const contraLog = !primeiraVez && (contraLogManual ?? atras)
  const [feito, setFeito] = useState<ResumoPlanilha | null>(null)
  // De qual caderno veio a planilha: '' = caderno de questões (soma no Log); uma tag = caderno de erros dessa tag (só a causa).
  const [tagId, setTagId] = useState('')
  const [tagFeita, setTagFeita] = useState<{ nome: string; topicos: number; erros: number } | null>(null)
  const tags = tagsDe(estado)
  const tagEscolhida = tags.find((t) => t.id === tagId)

  const linhasAba = abas?.[abaN]?.linhas ?? []
  const auto = useMemo(() => reconhecerColunas(linhasAba), [linhasAba])
  const forma = manual ?? auto
  const tabela = useMemo(() => (forma ? lerTabela(linhasAba, forma) : null), [linhasAba, forma])

  const materiasArquivo = useMemo(() => {
    const m = new Map<string, number>()
    for (const l of tabela?.linhas ?? []) m.set(l.materia, (m.get(l.materia) ?? 0) + 1)
    return [...m]
  }, [tabela])

  const destinos = useMemo(() => {
    const d: Destinos = {}
    for (const [nome] of materiasArquivo) {
      const salvo = escolhas[nome]
      const valido = salvo === '' || salvo === ID_NOVA || estado.materias.some((m) => m.id === salvo)
      d[nome] = salvo !== undefined && valido ? salvo : (sugerirMateria(estado.materias, nome) ?? (nome ? ID_NOVA : ''))
    }
    return d
  }, [materiasArquivo, escolhas, estado.materias])

  const previa = useMemo(() => (tabela ? previaPlanilha(estado, tabela.linhas, destinos, contraLog) : []), [estado, tabela, destinos, contraLog])
  const novas = previa.filter((p) => p.novas > 0)
  const totalNovas = novas.reduce((s, p) => s + p.novas, 0)
  const totalAcertos = novas.reduce((s, p) => s + p.novosAcertos, 0)
  const totalDescontadas = previa.reduce((s, p) => s + (p.descontadas ? p.descontadas[0] + p.descontadas[1] : 0), 0)
  const nomeMateria = (id: string) => (id.startsWith(`${ID_NOVA}:`) ? id.slice(ID_NOVA.length + 1) : (estado.materias.find((m) => m.id === id)?.nome ?? id))
  const visiveis = todos ? previa : novas

  const carregar = async (f: () => Promise<Aba[]>, nome: string) => {
    setErro('')
    setFeito(null)
    setTagFeita(null)
    setCarregando(true)
    try {
      const a = await f()
      if (!a.length || !a.some((x) => x.linhas.length)) throw new Error('O arquivo está vazio.')
      setAbas(a)
      setNomeArquivo(nome)
      // O Tec não diz de qual caderno a planilha veio: só sugerimos a tag pelo nome do arquivo; quem confirma é você.
      const n = semAcento(nome).replace(/\.[a-z0-9]+$/i, '')
      const achada = tagsDe(estado).find((t) => n.includes(semAcento(t.nome)))
      if (achada) setTagId(achada.id)
      setManual(null)
      // Começa pela aba que tem cabeçalho reconhecível.
      const i = a.findIndex((x) => reconhecerColunas(x.linhas))
      setAbaN(Math.max(i, 0))
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não consegui ler o arquivo.')
    } finally {
      setCarregando(false)
    }
  }

  const buscarLink = () => {
    const url = linkCsvDoSheets(link)
    if (!url) return setErro('Esse não parece um link do Google Sheets (docs.google.com/spreadsheets/...).')
    carregar(async () => {
      let r: Response
      try {
        r = await fetch(url)
      } catch {
        throw new Error('O Google não deixou abrir o link. Deixe a planilha como "Qualquer pessoa com o link pode ver" ou baixe como .xlsx/.csv e escolha o arquivo.')
      }
      if (!r.ok) throw new Error(`O Google respondeu ${r.status}. Deixe a planilha como "Qualquer pessoa com o link pode ver" ou baixe como .xlsx/.csv.`)
      const t = await r.text()
      if (/^\s*<!doctype html|<html/i.test(t)) throw new Error('O link pediu login no Google. Deixe a planilha como "Qualquer pessoa com o link pode ver" ou baixe como .xlsx/.csv.')
      return [{ nome: 'Google Sheets', linhas: lerCsv(t) }]
    }, 'Google Sheets')
  }

  const escolher = (nome: string, valor: string) => {
    const novo = { ...escolhas, [nome]: valor }
    setEscolhas(novo)
    localStorage.setItem(CHAVE_DESTINOS, JSON.stringify(novo))
  }

  const confirmarTag = () => {
    if (!tagEscolhida || !tabela) return
    const r = aplicarPlanilhaDeTag(cofre.atual, tagEscolhida.id, tabela.linhas, destinos, data)
    // Em forma de mudança, como a importação de questões, para a sincronia poder refazê-la por cima de uma versão mais nova.
    atualizarCofre((c) => ({ ...c, atual: aplicarPlanilhaDeTag(c.atual, tagEscolhida.id, tabela.linhas, destinos, data).estado }))
    setTagFeita({ nome: tagEscolhida.nome, topicos: r.topicos, erros: r.erros })
    setAbas(null)
    setNomeArquivo('')
    setLink('')
  }
  const linhasDaTag = tagEscolhida && tabela ? tabela.linhas.filter((l) => l.acertos + l.erros > 0 && destinos[l.materia] && destinos[l.materia] !== ID_NOVA) : []

  const confirmar = () => {
    const o: OpcoesPlanilha = { data, modo }
    const c = cofre
    const p = previaPlanilha(c.atual, tabela!.linhas, destinos, contraLog)
    const r = aplicarPlanilha(c.atual, p, o)
    // Os outros planos recebem nas matérias que já têm, cada um com seu ponto de partida.
    // Em forma de mudança (e não do resultado pronto) para a sincronia poder refazê-la por cima
    // de uma versão mais nova que tenha vindo de outro aparelho.
    atualizarCofre((c2) => {
      const p2 = c2 === c ? p : previaPlanilha(c2.atual, tabela!.linhas, destinos, contraLog)
      const atual = c2 === c ? r.estado : aplicarPlanilha(c2.atual, p2, o).estado
      return { ...c2, atual, outros: c2.outros.map((x) => aplicarPlanilhaEmOutro(x, c2.atual, p2, o)) }
    })
    const resumo = r.resumo
    setFeito(resumo)
    setAbas(null)
    setNomeArquivo('')
    setLink('')
  }

  const mudarColuna = (chave: keyof Colunas, valor: string) => {
    const base = forma ?? { indice: 0, colunas: COLUNAS_VAZIAS }
    setManual({ indice: base.indice, colunas: { ...base.colunas, [chave]: valor === '' ? null : +valor } })
  }
  const cabecalho = forma ? (linhasAba[forma.indice] ?? []) : (linhasAba[0] ?? [])

  return (
    <>
      <header className="topo">
        <div>
          <div className="sobre">Estatísticas do Tec</div>
          <h1>Importar planilha do Tec</h1>
        </div>
      </header>
      <IntroTela id="tec-planilha" titulo="Lançar as questões do Tec sem digitar">
        <p>
          Exporte as estatísticas do caderno no Tec (planilha .xlsx, .csv ou Google Sheets) e escolha o arquivo aqui. O app compara os totais de cada
          assunto com o que já contou e lança no Log só as questões novas. Importar o mesmo arquivo de novo não duplica nada.
        </p>
      </IntroTela>

      {feito && (
        <section className="cartao tec-feito">
          <p className="aviso-ok">
            {feito.lancamentos
              ? `${feito.resolvidas} ${feito.resolvidas === 1 ? 'questão nova' : 'questões novas'} (${feito.acertos} certas) em ${feito.lancamentos} ${feito.lancamentos === 1 ? 'tópico' : 'tópicos'} somadas às estatísticas.`
              : `Ponto de partida gravado em ${feito.topicos} tópicos. Nada novo para lançar.`}
            {feito.materiasNovas.length ? ` Matérias novas, fora do ciclo: ${feito.materiasNovas.join(', ')}.` : ''}
          </p>
          <div className="acoes-form">
            <Link className="botao secundario" to="/registrar">
              Ver no Log de questões
            </Link>
            <Link className="botao secundario" to="/raio-x">
              Ver no Raio-X
            </Link>
          </div>
        </section>
      )}

      {tagFeita && (
        <section className="cartao tec-feito">
          <p className="aviso-ok">
            Causa “{tagFeita.nome}” gravada: {tagFeita.erros} {tagFeita.erros === 1 ? 'erro' : 'erros'} em {tagFeita.topicos} {tagFeita.topicos === 1 ? 'tópico' : 'tópicos'}. Nenhuma questão foi somada ao Log.
          </p>
          <div className="acoes-form">
            <Link className="botao secundario" to="/erros">
              Ver em Por que você erra
            </Link>
          </div>
        </section>
      )}

      <section className="cartao formulario tec-arquivo">
        <h2>1. Arquivo exportado do Tec</h2>
        <label className="campo">
          <span>De qual caderno é esta planilha?</span>
          <select value={tagId} onChange={(ev) => setTagId(ev.target.value)}>
            <option value="">Caderno de questões (soma no Log)</option>
            {tags
              .filter((t) => t.principal || t.id === tagId)
              .map((t) => (
                <option key={t.id} value={t.id}>
                  Caderno de erros: {t.nome}
                </option>
              ))}
          </select>
          <small className="discreto">
            O Tec não diz isso no arquivo, então escolha aqui. Em caderno de erros por tag o app grava só a causa (onde e por que você errou): não soma questões nem muda o acerto, e
            importar de novo troca a leitura anterior.
          </small>
        </label>
        <p className="discreto cfg-nota">
          {estado.tecPlanilhaEm ? `Última planilha importada: ${dataCurta(estado.tecPlanilhaEm)}.` : 'Nenhuma planilha importada ainda.'} Aceita .xlsx e .csv.
        </p>
        <div className="tec-fontes">
          <label className="botao arquivo">
            {carregando ? 'Lendo…' : 'Escolher arquivo'}
            <input
              type="file"
              accept=".xlsx,.csv,.txt,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(ev) => {
                const f = ev.target.files?.[0]
                if (f) carregar(() => lerArquivo(f), f.name)
                ev.target.value = ''
              }}
            />
          </label>
          <span className="discreto">ou</span>
          <form
            className="tec-link"
            onSubmit={(ev) => {
              ev.preventDefault()
              buscarLink()
            }}
          >
            <input className="filtro" value={link} onChange={(ev) => setLink(ev.target.value)} placeholder="Link do Google Sheets" aria-label="Link do Google Sheets" />
            <button className="botao secundario" disabled={!link.trim() || carregando}>
              Abrir
            </button>
          </form>
        </div>
        {erro && <p className="erro">{erro}</p>}

        {abas && (
          <>
            <p className="tec-lido">
              <b>{nomeArquivo}</b>
              {tabela
                ? ` · ${tabela.linhas.length} assuntos${tabela.agrupadoras ? ` (${tabela.agrupadoras} assuntos-pai deixados de fora para não contar duas vezes)` : ''}`
                : ' · não achei as colunas de acertos e erros: indique abaixo.'}
            </p>
            {abas.length > 1 && (
              <label className="campo">
                <span>Aba</span>
                <select value={abaN} onChange={(ev) => (setAbaN(+ev.target.value), setManual(null))}>
                  {abas.map((a, i) => (
                    <option key={i} value={i}>
                      {a.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <details className="tec-colunas" open={!tabela}>
              <summary>Colunas usadas</summary>
              <div className="filtros">
                <label className="campo">
                  <span>Linha do cabeçalho</span>
                  <select
                    value={forma?.indice ?? 0}
                    onChange={(ev) => setManual({ indice: +ev.target.value, colunas: forma?.colunas ?? COLUNAS_VAZIAS })}
                  >
                    {linhasAba.slice(0, 30).map((l, i) => (
                      <option key={i} value={i}>
                        {i + 1}: {l.filter(Boolean).slice(0, 4).join(' | ').slice(0, 60)}
                      </option>
                    ))}
                  </select>
                </label>
                {PAPEIS.map((p) => (
                  <label key={p.chave} className="campo">
                    <span>{p.nome}</span>
                    <select value={forma?.colunas[p.chave] ?? ''} onChange={(ev) => mudarColuna(p.chave, ev.target.value)}>
                      {p.opcional && <option value="">(não tem)</option>}
                      {cabecalho.map((c, j) => (
                        <option key={j} value={j}>
                          {String.fromCharCode(65 + (j % 26))}: {c || '(vazia)'}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <p className="discreto cfg-nota">Precisa de duas entre Acertos, Erros e Total. Colunas de porcentagem são ignoradas.</p>
            </details>
          </>
        )}
      </section>

      {tagEscolhida && tabela && tabela.linhas.length > 0 && (
        <>
          <section className="cartao formulario">
            <h2>2. Matérias</h2>
            <p className="discreto cfg-nota">Para onde vai cada matéria do arquivo.</p>
            <ul className="cfg-lista tec-materias">
              {materiasArquivo.map(([nome, n]) => (
                <li key={nome}>
                  <span>
                    <b>{nome || 'Todas as linhas'}</b>
                    <small className="discreto">
                      {' '}
                      {n} {n === 1 ? 'assunto' : 'assuntos'}
                    </small>
                  </span>
                  <select className="filtro" value={destinos[nome]} onChange={(ev) => escolher(nome, ev.target.value)} aria-label={`Matéria do plano para ${nome || 'todas as linhas'}`}>
                    {estado.materias.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome}
                      </option>
                    ))}
                    <option value="">Ignorar</option>
                  </select>
                </li>
              ))}
            </ul>
          </section>
          <section className="cartao formulario">
            <h2>3. Prévia: causa “{tagEscolhida.nome}”</h2>
            <p className="discreto cfg-nota">
              A planilha só traz as questões já resolvidas no caderno. Se o caderno tem questões ainda não refeitas, peça a leitura ao Claude, que lê o total do caderno.
            </p>
            {linhasDaTag.length > 0 ? (
              <div className="tabela-rolagem longa">
                <table className="tabela tec-previa">
                  <thead>
                    <tr>
                      <th>Tópico</th>
                      <th className="num">Erros nesta causa</th>
                      <th className="num">Refeitas certas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {linhasDaTag.map((l) => (
                      <tr key={`${l.materia}|${l.topico}`}>
                        <td className="quebra">
                          <span className="registro-topico">{l.topico}</span>
                          <span className="discreto">{nomeMateria(destinos[l.materia])}</span>
                        </td>
                        <td className="num">{l.acertos + l.erros}</td>
                        <td className="num">{l.acertos}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="vazio">Nenhuma linha com questões resolvidas neste arquivo.</p>
            )}
            <div className="acoes-form">
              <button type="button" className="botao secundario" onClick={() => (setAbas(null), setNomeArquivo(''))}>
                Cancelar
              </button>
              <button type="button" className="botao" disabled={!linhasDaTag.length} onClick={confirmarTag}>
                Gravar causa “{tagEscolhida.nome}”
              </button>
            </div>
          </section>
        </>
      )}

      {!tagEscolhida && tabela && tabela.linhas.length > 0 && (
        <>
          <section className="cartao formulario">
            <h2>2. Matérias</h2>
            <p className="discreto cfg-nota">Para onde vai cada matéria do arquivo. O app lembra das escolhas na próxima vez.</p>
            <ul className="cfg-lista tec-materias">
              {materiasArquivo.map(([nome, n]) => (
                <li key={nome}>
                  <span>
                    <b>{nome || 'Todas as linhas'}</b>
                    <small className="discreto">
                      {' '}
                      {n} {n === 1 ? 'assunto' : 'assuntos'}
                      {nome ? '' : ' · o arquivo não tem coluna de matéria'}
                    </small>
                  </span>
                  <select className="filtro" value={destinos[nome]} onChange={(ev) => escolher(nome, ev.target.value)} aria-label={`Matéria do plano para ${nome || 'todas as linhas'}`}>
                    {estado.materias.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nome}
                      </option>
                    ))}
                    {nome && <option value={ID_NOVA}>+ Criar “{nome}” fora do ciclo</option>}
                    <option value="">Ignorar</option>
                  </select>
                </li>
              ))}
            </ul>
          </section>

          <section className="cartao formulario">
            <h2>3. Prévia</h2>
            {totalDescontadas > 0 && (
              <p className="discreto">
                {totalDescontadas} {totalDescontadas === 1 ? 'questão' : 'questões'} já {totalDescontadas === 1 ? 'estava lançada' : 'estavam lançadas'} por você em Registrar e {totalDescontadas === 1 ? 'não entra' : 'não entram'} de novo.
              </p>
            )}
            <div className="tec-resumo">
              <span>
                <b>{totalNovas}</b>
                <small>questões novas</small>
              </span>
              <span>
                <b>{totalNovas ? fmtPct(totalAcertos / totalNovas) : '–'}</b>
                <small>de acerto</small>
              </span>
              <span>
                <b>{novas.length}</b>
                <small>tópicos</small>
              </span>
            </div>

            {primeiraVez && (
              <div className="campo">
                <span>Primeira planilha: o que fazer com os totais do Tec?</span>
                <div className="opcoes-historico" role="radiogroup" aria-label="Primeira importação">
                  {(
                    [
                      ['diferenca', 'Lançar o que falta no app', 'Compara cada assunto com o que o Log já tem e lança só a diferença. Use se o Log está quase em dia com o Tec.'],
                      ['partida', 'Só marcar o ponto de partida', 'Não lança nada agora. A partir da próxima planilha entram só as questões feitas depois de hoje.'],
                    ] as const
                  ).map(([v, t, s]) => (
                    <button key={v} type="button" role="radio" aria-checked={modo === v} className="opcao-radio" onClick={() => setModo(v)}>
                      <span className="bolinha" aria-hidden="true" />
                      <span>
                        <b>{t}</b>
                        <small>{s}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {!primeiraVez && (contraLog || atras || contraLogManual !== null) && (
              <div className="campo">
                <span>{atras ? 'O Log tem bem menos questões do que o Tec já contou (você zerou as questões?)' : 'Com o que comparar'}</span>
                <div className="opcoes-historico" role="radiogroup" aria-label="Com o que comparar">
                  {(
                    [
                      [true, 'Comparar com o Log', 'Lança tudo o que o Tec tem e o Log não tem. Use depois de zerar as questões.'],
                      [false, 'Comparar com a última importação', 'Lança só o que mudou no Tec desde a última planilha ou leitura.'],
                    ] as const
                  ).map(([v, t, sub]) => (
                    <button key={String(v)} type="button" role="radio" aria-checked={contraLog === v} className="opcao-radio" onClick={() => setContraLog(v)}>
                      <span className="bolinha" aria-hidden="true" />
                      <span>
                        <b>{t}</b>
                        <small>{sub}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="filtros">
              <label className="campo tec-data">
                <span>Data dos lançamentos</span>
                <input type="date" value={data} max={hojeDoApp()} onChange={(ev) => setData(ev.target.value || hojeDoApp())} />
              </label>
            </div>

            {visiveis.length > 0 ? (
              <div className="tabela-rolagem longa">
                <table className="tabela tec-previa">
                  <thead>
                    <tr>
                      <th>Tópico</th>
                      <th className="num">No Tec</th>
                      <th className="num">Já contado</th>
                      <th className="num">Novas</th>
                      <th className="num">Certas</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visiveis.map((p) => (
                      <tr key={`${p.materiaId}|${p.topico}`} className={p.novas ? '' : 'sem-novas'}>
                        <td className="quebra">
                          <span className="registro-topico">{p.topico}</span>
                          <ItemEquivalente materiaId={p.materiaId} topico={p.topico} />
                          <span className="discreto">
                            {nomeMateria(p.materiaId)}
                            {p.partida === 'log' ? ' · comparado com o Log' : p.partida === 'zero' ? ' · tópico novo' : ''}
                          </span>
                        </td>
                        <td className="num">{p.acertos + p.erros}</td>
                        <td className="num">{p.antes[0] + p.antes[1]}</td>
                        <td className="num">
                          <b>{modo === 'partida' ? 0 : p.novas}</b>
                        </td>
                        <td className="num">{modo === 'partida' ? 0 : p.novosAcertos}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="vazio">
                Nenhuma questão nova desde a última importação.
                {!contraLog && (
                  <>
                    {' '}
                    Zerou as questões?{' '}
                    <button type="button" className="link-discreto" onClick={() => setContraLog(true)}>
                      Comparar com o Log
                    </button>
                  </>
                )}
              </p>
            )}
            {previa.length > novas.length && (
              <button type="button" className="link-discreto" onClick={() => setTodos((v) => !v)}>
                {todos ? 'Mostrar só os tópicos com questões novas' : `Mostrar os ${previa.length} tópicos`}
              </button>
            )}

            <div className="acoes-form">
              <button type="button" className="botao secundario" onClick={() => (setAbas(null), setNomeArquivo(''))}>
                Cancelar
              </button>
              <button type="button" className="botao" disabled={!previa.length} onClick={confirmar}>
                {modo === 'partida' ? 'Gravar ponto de partida' : totalNovas ? `Somar ${totalNovas} questões` : 'Atualizar ponto de partida'}
              </button>
            </div>
          </section>
        </>
      )}
    </>
  )
}
