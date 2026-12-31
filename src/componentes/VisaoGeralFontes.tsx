import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { PreencherAlvo } from './PreencherAlvo'
import { RefazerFontes } from './RefazerFontes'
import { ROTULO_SITUACAO, visaoGeralFontes, type AbaFontes } from '../dominio/fontes/visaoGeral'

const NOME_INCIDENCIA = { provas: 'provas individuais', arvores: 'árvores do Tec', comparar: 'comparação entre provas e árvores' } as const
const NOME_COMPOSICAO = { provas: 'provas individuais', arvores: 'árvores do Tec', automatico: 'automático', comparar: 'comparação entre provas e árvores' } as const

/** Primeira aba da Central de Fontes: o que existe, o que falta e o próximo passo. Só lê o estado; nada aqui altera estatística. */
export function VisaoGeralFontes({ ir }: { ir: (aba: AbaFontes, ancora?: string) => void }) {
  const { estado, cofre, atualizar } = useEstado()
  const hoje = hojeDoApp()
  const v = useMemo(() => visaoGeralFontes(estado, hoje), [estado, hoje])
  const principal = v.acoes[0] ?? null
  const a = v.alvo
  return (
    <>
      {estado.fontes?.saneamento && (
        <section className="cartao interno" role="status" aria-label="Ajuste automático">
          <h3>O app corrigiu uma configuração ao abrir</h3>
          <ul>{estado.fontes.saneamento.mensagens.map((m) => <li key={m}>{m}</li>)}</ul>
          <p className="discreto">Nenhuma fonte foi apagada. Você pode refazer a escolha em Previsão e ativação.</p>
          <button type="button" className="botao secundario" onClick={() => atualizar((e) => (e.fontes ? { ...e, fontes: { ...e.fontes, saneamento: undefined } } : e))}>Entendi</button>
        </section>
      )}
      <section className="cartao formulario" aria-labelledby="fontes-alvo">
        <h2 id="fontes-alvo">Seu alvo</h2>
        <p>
          <b>{a.concurso || 'Concurso sem nome'}</b>
          {a.banca ? ` · banca ${a.banca}` : ''}
          {a.orgao ? ` · ${a.orgao}` : ''}
          {a.cargo ? ` · ${a.cargo}` : ''}
        </p>
        {a.desconhecidos.length > 0 && <p className="discreto">O app não sabe: {a.desconhecidos.join(', ')}. Nada é inventado.</p>}
        {cofre.outros.length === 0 && <PreencherAlvo />}
        {a.variosConcursos && <p className="aviso">O nome parece juntar mais de um concurso. As fontes são coletadas para um alvo por vez: confirme qual em “Planejar coleta”.</p>}
        <div className="acoes-form">
          {principal ? (
            <button type="button" className="botao" onClick={() => ir(principal.aba, principal.ancora)}>
              {principal.texto.split(':')[0].split(' (')[0]}
            </button>
          ) : null}
          <button type="button" className="botao secundario" onClick={() => ir('coletar')}>
            Importar fonte
          </button>
          <Link className="botao secundario" to="/importar">
            Importar prova
          </Link>
        </div>
      </section>

      <section className="cartao formulario" aria-labelledby="fontes-universos">
        <h2 id="fontes-universos">Três perguntas, três fontes</h2>
        <p className="discreto">Cada pergunta usa a fonte certa. Uma mesma prova pode servir a duas, mas nunca é contada duas vezes na mesma conta.</p>
        <div className="grade-cartoes universos-visao">
          {v.universos.map((u) => (
            <article key={u.id} className="cartao interno" aria-label={`${u.nome}: ${ROTULO_SITUACAO[u.situacao]}`}>
              <h3>
                {u.nome} <small className="discreto">({u.id})</small>
              </h3>
              <p className="discreto">{u.pergunta}</p>
              <p>
                <b>Situação:</b> {ROTULO_SITUACAO[u.situacao]}
              </p>
              <p className="discreto">Fonte atual: {u.fonteAtual}</p>
              {u.lacuna && <p className="aviso">{u.lacuna}</p>}
              <div className="acoes-form">
                {u.acao && (
                  <button type="button" className="botao secundario" onClick={() => ir(u.acao!.aba, u.acao!.ancora)}>
                    {u.acao.texto}
                  </button>
                )}
                <button type="button" className="botao secundario" onClick={() => ir('previsao')}>
                  Ver detalhes
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="cartao formulario" aria-labelledby="fontes-agora">
        <h2 id="fontes-agora">O que fazer agora</h2>
        {v.acoes.length === 0 ? (
          <p>{v.semAcaoPorque}</p>
        ) : (
          <ol className="lista-simples">
            {v.acoes.slice(0, 4).map((x) => (
              <li key={x.texto}>
                {x.texto}{' '}
                <button type="button" className="botao secundario" onClick={() => ir(x.aba, x.ancora)}>
                  Abrir
                </button>
              </li>
            ))}
          </ol>
        )}
        {v.coleta && <p className="discreto">Progresso do roteiro: {v.coleta.itens - v.coleta.faltam} de {v.coleta.itens} tarefas resolvidas. Isso mede o trabalho feito, não a precisão das estatísticas.</p>}
      </section>

      <section className="cartao formulario" aria-labelledby="fontes-ativo">
        <h2 id="fontes-ativo">O que está em uso hoje</h2>
        <ul className="lista-simples">
          <li>
            Incidência dos assuntos: <b>{NOME_INCIDENCIA[v.ativo.incidencia]}</b>.
          </li>
          <li>
            Questões por matéria: <b>{NOME_COMPOSICAO[v.ativo.composicao]}</b>, com o número oficial do edital sempre na frente.
          </li>
          <li>
            Novo cálculo (histórico e tendência): <b>{v.ativo.novoCalculo ? `ligado, modelo ${v.ativo.modelo}` : 'desligado'}</b>.
          </li>
        </ul>
        <p className="discreto">
          Planejar, importar e revisar não mudam o cálculo em uso. Para ele mudar, você liga o novo cálculo na aba Previsão e ativação. Hoje há {v.inventario.provas} prova(s) individual(is), {v.inventario.series} série(s) do Tec em {v.inventario.periodos} ano(s) e {v.inventario.lotes} lote(s) pareado(s).
        </p>
      </section>

      <RefazerFontes />
    </>
  )
}
