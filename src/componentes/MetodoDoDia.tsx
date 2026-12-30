import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { usePerfil } from '../dados/perfil'
import { hojeDoApp } from '../dados/hoje'
import { intervencaoDaTag } from '../dominio/causasErros'
import { sinaisDoAssunto } from '../dominio/aprendizagem'
import { CONTEXTOS, cabeNoContexto, recursosDoContexto } from '../dominio/aprendizado/metodos'
import { escolherProtocolo, replanejar, sinalDaIntervencao, type CandidatoAvaliado, type EntradaDeEscolha } from '../dominio/aprendizado/escolha'
import { iniciarIntervencao, proximaProvaApos, trocarProtocolo, chaveDoAssunto } from '../dominio/aprendizado/intervencoes'
import { estadoDoMetodo, metodoPorId, type PerfilAprendizagem } from '../dominio/aprendizado/perfil'
import { PROTOCOLOS_BASE, custoDoProtocoloMin, execucaoDoProtocoloMin, sessaoDoProtocolo } from '../dominio/aprendizado/protocolos'
import type { PlanoRecuperacao, PlanoDiagnostico } from '../dominio/recuperacao'
import { materiaisDoAlvo } from '../dominio/aprendizado/materiais'
import { MateriaisDoAssunto } from './MateriaisDoAssunto'
import { useContextoDeEstudo } from './contextoDeEstudo'
import { useRegistrarSessao, type Preset } from './RegistrarSessao'

const pct = (v: number) => `${Math.round(v * 100)}%`

const chaveEscolha = (dia: string, chave: string) => `buda:metodo-escolhido:${dia}:${chave}`
function lerEscolha(dia: string, chave: string): string | null {
  try {
    return localStorage.getItem(chaveEscolha(dia, chave))
  } catch {
    return null
  }
}
function gravarEscolha(dia: string, chave: string, id: string | null) {
  try {
    if (id) localStorage.setItem(chaveEscolha(dia, chave), id)
    else localStorage.removeItem(chaveEscolha(dia, chave))
  } catch {
    /* ignora */
  }
}

const nomeDoProtocolo = (id: string | null | undefined) => PROTOCOLOS_BASE.find((p) => p.id === id)?.nome ?? 'Método desconhecido'

/**
 * "Como estudar" de um assunto do Hoje ou da Recuperação: o protocolo escolhido, a etapa de agora, o motivo e as ações.
 * Escolher outro método aqui vale só para esta tentativa: não muda preferências nem a prioridade do assunto.
 */
export function MetodoDoDia({ plano, diagnostico, tempo, presetBase, topico }: { plano: PlanoRecuperacao | null; diagnostico: PlanoDiagnostico | null; tempo: number | null; presetBase: Preset; topico: string }) {
  const { estado, atualizar } = useEstado()
  const { perfil } = usePerfil()
  const { iniciar, abrir } = useRegistrarSessao()
  const [contexto, setContexto] = useContextoDeEstudo()
  const hoje = hojeDoApp()
  const alvo = plano ?? diagnostico
  const [versao, setVersao] = useState(0)
  const [aberto, setAberto] = useState(false)
  const [trocando, setTrocando] = useState(false)

  const dados = useMemo(() => {
    if (!alvo) return null
    const causaId = plano?.causa ?? null
    let sinal = sinalDaIntervencao(causaId ? intervencaoDaTag(estado, causaId) : null)
    // Possível memorização sem causa confirmada: o app não afirma, mas manda medir com questões novas.
    if (!causaId && sinaisDoAssunto(estado, alvo.materiaId, alvo.n).mem.estado === 'possivel') sinal = 'memorizacao'
    const statusCausa: EntradaDeEscolha['causa'] = causaId ? 'confirmada' : plano?.causaProvavel ? 'hipotese' : 'desconhecida'
    const entrada: EntradaDeEscolha = {
      perfil,
      estado,
      materiaId: alvo.materiaId,
      n: alvo.n,
      sinal,
      causa: statusCausa,
      hoje,
      tempo,
      contexto,
      potencial: alvo.ganho,
      proximaProva: proximaProvaApos(estado, hoje),
      critico: plano?.prioridade === 'alta',
    }
    return { entrada, escolha: escolherProtocolo(entrada), proximo: replanejar(entrada), causaId, statusCausa, sinal }
    // `versao` força refazer depois de uma troca manual.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alvo, estado, perfil, hoje, tempo, contexto, versao])

  if (!alvo || !dados) return null
  const { escolha, entrada, proximo } = dados
  const manual = lerEscolha(hoje, alvo.chave)
  const manualCand = manual ? [escolha.escolhido, ...escolha.alternativas].find((x) => x?.protocolo.id === manual) : null
  const atual = manualCand ?? escolha.escolhido
  if (!atual) {
    return (
      <div className="metodo-dia" role="status">
        <p className="proximo-assunto">
          <b>Como estudar:</b> {escolha.semCandidato} <Link to="/perfil-aprendizagem">Ajustar o perfil</Link>
        </p>
      </div>
    )
  }
  const metodoNome = (id: string) => metodoPorId(perfil, id)?.nome ?? id
  const passo = (manualCand ? sessaoDeManual(manualCand, perfil, tempo, entrada) : escolha.sessao)[0]
  const total = custoDoProtocoloMin(atual.etapas)
  const metodosDoProtocolo = atual.protocolo.etapas.map((et) => et.metodoId)
  const materialLigado = materiaisDoAlvo(estado, { materiaId: alvo.materiaId, n: alvo.n, metodoIds: metodosDoProtocolo })[0]
  const execucao = execucaoDoProtocoloMin(atual.etapas)
  const pref = estadoDoMetodo(perfil, atual.protocolo.etapas[0].metodoId, { materiaId: alvo.materiaId, n: alvo.n }).estado
  const motivo = [
    dados.statusCausa === 'confirmada' ? 'a causa dos seus erros foi confirmada' : dados.statusCausa === 'hipotese' ? 'a causa é só uma hipótese, confirme nos erros' : 'a causa dos erros ainda é desconhecida',
    pref === 'preferencial' ? 'combina com o que você prefere' : null,
    atual.evidencia.captura !== null ? `${atual.evidencia.validas} tentativas suas com este método` : 'ainda sem dados seus sobre este método (recomendação provisória)',
  ]
    .filter(Boolean)
    .join('; ')

  const comecar = () => {
    const executado = atual.protocolo.id
    const planejado = escolha.escolhido?.protocolo.id ?? executado
    atualizar((e) => {
      const aberta = (e.intervencoes ?? []).find((i) => i.chave === chaveDoAssunto(alvo.materiaId, alvo.n) && (i.status === 'em-andamento' || i.status === 'planejada'))
      if (aberta) return aberta.protocoloExecutadoId === executado ? e : trocarProtocolo(e, aberta.id, executado, 'Método escolhido na tela Hoje.')
      return iniciarIntervencao(e, {
        materiaId: alvo.materiaId,
        n: alvo.n,
        protocoloPlanejadoId: planejado,
        protocoloExecutadoId: executado,
        sinal: dados.sinal,
        causa: dados.causaId,
        statusDaCausa: dados.statusCausa,
        contexto,
        inicio: hoje,
        motivo,
        recomendacao: escolha.registro,
        minutosPlanejados: execucao || total,
      })
    })
  }
  const minutosHoje = passo ? passo.hoje : (presetBase.minutos ?? 15)
  const preset: Preset = { ...presetBase, minutos: minutosHoje, detalhe: `${atual.protocolo.nome}${passo ? `: ${metodoNome(passo.metodoId)}` : ''}`, topico }

  return (
    <div className="metodo-dia">
      <p className="proximo-assunto">
        <b>Como estudar:</b> {atual.protocolo.nome}
        {manualCand && <span className="provisorio"> · escolhido por você para hoje</span>}
        {escolha.experimento && !manualCand && <span className="provisorio"> · experimento</span>}
      </p>
      {passo && (
        <p className="proximo-assunto">
          Agora: <b>{metodoNome(passo.metodoId)}</b>, {passo.hoje} min{passo.questoes ? `, ${passo.questoes} questões` : ''}
          {passo.continua ? ' (o resto fica guardado para a próxima vez)' : ''}.
        </p>
      )}
      <p className="proximo-assunto">Por quê: {motivo}.</p>
      {materialLigado && (
        <p className="proximo-assunto">
          Material:{' '}
          {materialLigado.link ? (
            <a href={materialLigado.link} target="_blank" rel="noopener noreferrer">
              {materialLigado.nome}
            </a>
          ) : (
            <b>{materialLigado.nome}</b>
          )}
          {materialLigado.retomada ? ` · retomar em: ${materialLigado.retomada}` : ''}
        </p>
      )}
      <div className="proximo-acoes">
        <button type="button" className="botao pequeno" onClick={() => { comecar(); iniciar(preset) }}>
          Começar com este método
        </button>
        <button type="button" className="botao secundario pequeno" onClick={() => { comecar(); abrir(preset) }}>
          Registrar sem timer
        </button>
        <button type="button" className="botao secundario pequeno" aria-expanded={trocando} onClick={() => setTrocando((v) => !v)}>
          Mudar método
        </button>
        <button type="button" className="botao secundario pequeno" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
          {aberto ? 'Menos' : 'Detalhes'}
        </button>
      </div>
      {trocando && (
        <div className="metodo-troca" role="group" aria-label="Outros métodos para este assunto">
          {[escolha.escolhido, ...escolha.alternativas].filter((x): x is NonNullable<typeof x> => !!x).map((x) => (
            <button
              key={x.protocolo.id}
              type="button"
              className={`chip${x.protocolo.id === atual.protocolo.id ? ' primaria' : ''}`}
              aria-pressed={x.protocolo.id === atual.protocolo.id}
              onClick={() => {
                gravarEscolha(hoje, alvo.chave, x.protocolo.id === escolha.escolhido?.protocolo.id ? null : x.protocolo.id)
                setVersao((v) => v + 1)
                setTrocando(false)
              }}
            >
              {x.protocolo.nome} · {custoDoProtocoloMin(x.etapas)} min
            </button>
          ))}
          <p className="discreto">Vale só para esta tentativa. Não muda suas preferências nem a prioridade do assunto.</p>
        </div>
      )}
      {aberto && (
        <div className="metodo-detalhes">
          <p>
            <b>Meta:</b> acerto de {pct(estado.parametros.metaAcerto)} em {atual.protocolo.reavaliar.ineditasMin} questões inéditas.{' '}
            <b>Próxima avaliação:</b> questões inéditas do assunto em outro momento, e de novo em {atual.protocolo.reavaliar.retencaoDias} dias para medir a retenção. <b>Custo estimado:</b> {total} min.
          </p>
          {proximo.motivo && <p className="discreto">{proximo.motivo}</p>}
          <ul className="lista-sem-marcador">
            {escolha.registro.candidatos.map((c) => (
              <li key={c.protocoloId} className="discreto">
                {nomeDoProtocolo(c.protocoloId)}: {c.motivo}
              </li>
            ))}
          </ul>
          <label className="campo">
            <span>Onde você está</span>
            <select value={contexto} onChange={(ev) => { setContexto(ev.target.value as typeof contexto); setVersao((v) => v + 1) }}>
              {CONTEXTOS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
          <MateriaisDoAssunto materiaId={alvo.materiaId} n={alvo.n} metodoIds={metodosDoProtocolo} metodo={atual.protocolo.nome} minutos={minutosHoje} />
          <p className="discreto">O contexto só filtra o que cabe (sem tela na caminhada, por exemplo). Áudio com outra atividade não conta como estudo concentrado e é avaliado à parte.</p>
        </div>
      )}
    </div>
  )
}

function sessaoDeManual(c: CandidatoAvaliado, perfil: PerfilAprendizagem, tempo: number | null, e: EntradaDeEscolha) {
  const recursos = e.recursos ?? recursosDoContexto(e.contexto)
  return sessaoDoProtocolo(c.etapas, perfil, tempo, 0, (id) => {
    const m = metodoPorId(perfil, id)
    return !!m && cabeNoContexto(m, e.contexto, recursos)
  })
}
