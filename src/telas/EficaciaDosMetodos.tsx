import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { IntroTela } from '../componentes/Ajuda'
import { useEstado } from '../dados/Estado'
import { usePerfil } from '../dados/perfil'
import { hojeDoApp } from '../dados/hoje'
import { somarDias } from '../dominio/evolucao'
import { CONTEXTOS } from '../dominio/aprendizado/metodos'
import { ESTADOS_PREFERENCIA, estadoDoMetodo, podeRecomendarSozinho } from '../dominio/aprendizado/perfil'
import { PROTOCOLOS_BASE, protocoloPorId } from '../dominio/aprendizado/protocolos'
import { eficaciaPorProtocolo, type LinhaDeEficacia } from '../dominio/aprendizado/intervencoes'
import type { ContextoExecucao } from '../dominio/aprendizado/metodos'

const EVIDENCIA: Record<string, string> = { 'sem-evidencia': 'sem evidência', provisoria: 'provisória', limitada: 'limitada', moderada: 'moderada', alta: 'alta' }
const PERIODOS = [{ id: '0', nome: 'Todo o período' }, { id: '30', nome: 'Últimos 30 dias' }, { id: '90', nome: 'Últimos 90 dias' }]
const pp = (v: number | null) => (v === null ? 'sem dados' : `${v > 0 ? '+' : ''}${Math.round(v * 10) / 10} pp`)

/** Barra acessível: o valor também está em texto, a cor nunca é a única informação. */
function Barra({ valor, max }: { valor: number; max: number }) {
  const w = max > 0 ? Math.max(0, Math.min(100, (Math.abs(valor) / max) * 100)) : 0
  return (
    <span className="barra-pp" role="img" aria-label={pp(valor)}>
      <span style={{ display: 'block', width: `${w}%`, height: 8, borderRadius: 4, background: valor >= 0 ? 'var(--marca, #2563eb)' : 'var(--perigo, #b45309)' }} />
    </span>
  )
}

export function EficaciaDosMetodos() {
  const { estado } = useEstado()
  const { perfil } = usePerfil()
  const hoje = hojeDoApp()
  const [materia, setMateria] = useState('')
  const [contexto, setContexto] = useState<ContextoExecucao | ''>('')
  const [periodo, setPeriodo] = useState('0')
  const nomeProto = (id: string | null) => (id ? (protocoloPorId(id)?.nome ?? id) : 'Método não informado')

  const linhas = useMemo(
    () => eficaciaPorProtocolo(estado, { ...(materia ? { materiaId: materia } : {}), ...(contexto ? { contexto } : {}), ...(periodo !== '0' ? { de: somarDias(hoje, -Number(periodo)) } : {}) }),
    [estado, materia, contexto, periodo, hoje],
  )
  const comparaveis = linhas.filter((l) => l.comparavel && l.deltaPp !== null).sort((a, b) => (b.retornoPpPorHora ?? -Infinity) - (a.retornoPpPorHora ?? -Infinity))
  const demais = linhas.filter((l) => !comparaveis.includes(l))
  const maxPp = Math.max(1, ...linhas.map((l) => Math.abs(l.deltaPp ?? 0)))
  const usados = new Set(linhas.map((l) => l.protocoloId))
  const semDados = PROTOCOLOS_BASE.filter((p) => !p.arquivado && !usados.has(p.id))
  const sugestoes = semDados.filter((p) => p.etapas.every((e) => podeRecomendarSozinho(perfil, e.metodoId) || estadoDoMetodo(perfil, e.metodoId).estado === 'experimentar')).slice(0, 5)
  const total = (estado.intervencoes ?? []).length

  const preferencia = (l: LinhaDeEficacia) => {
    const p = l.protocoloId ? protocoloPorId(l.protocoloId) : undefined
    const et = p?.etapas[0]
    if (!et) return '—'
    return ESTADOS_PREFERENCIA.find((x) => x.id === estadoDoMetodo(perfil, et.metodoId).estado)?.nome ?? '—'
  }
  const ctxNome = (l: LinhaDeEficacia) => (l.paralelo ? 'em paralelo com outra atividade' : 'estudo concentrado')

  const Linha = (l: LinhaDeEficacia) => (
    <li key={`${l.protocoloId}-${l.paralelo}`} className="metodo-linha">
      <b>{nomeProto(l.protocoloId)}</b> <span className="discreto">({ctxNome(l)})</span>
      <br />
      <Barra valor={l.deltaPp ?? 0} max={maxPp} />
      <span className="discreto">
        Variação: <b>{pp(l.deltaPp)}</b>
        {l.intervalo && ` (intervalo ${pp(l.intervalo.min)} a ${pp(l.intervalo.max)})`}. Tentativas: {l.tentativas} ({l.validas} válidas
        {l.pendentes ? `, ${l.pendentes} pendentes` : ''}
        {l.inconclusivas ? `, ${l.inconclusivas} inconclusivas` : ''}
        {l.semMelhora ? `, ${l.semMelhora} sem melhora` : ''}
        {l.abortadas ? `, ${l.abortadas} interrompidas` : ''}). Questões inéditas: {l.questoesPre} antes, {l.questoesPos} depois, {l.questoesRetencao} na retenção. Tempo: {l.minutos} min
        {l.retornoPpPorHora !== null && `; retorno observado ${pp(l.retornoPpPorHora)} por hora`}
        {l.retencaoPp !== null && `; retenção ${pp(l.retencaoPp)} em relação ao pós`}. Evidência: {EVIDENCIA[l.evidencia]}. Preferência no perfil: {preferencia(l)}.
      </span>
    </li>
  )

  return (
    <div className="pagina">
      <IntroTela id="eficacia-metodos" titulo="Eficácia dos métodos">
        Mostra o que mudou no seu acerto depois de cada método, em pontos percentuais (pp) de acerto em questões inéditas. Isso não é ponto de nota. Poucas tentativas não formam ranking: o app diz o que ainda falta.
      </IntroTela>

      <section className="cartao">
        <h2>Filtros</h2>
        <div className="grade-campos">
          <label className="campo">Matéria
            <select value={materia} onChange={(e) => setMateria(e.target.value)}>
              <option value="">Todas</option>
              {estado.materias.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
          </label>
          <label className="campo">Contexto
            <select value={contexto} onChange={(e) => setContexto(e.target.value as ContextoExecucao | '')}>
              <option value="">Todos</option>
              {CONTEXTOS.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          </label>
          <label className="campo">Período
            <select value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
              {PERIODOS.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
            </select>
          </label>
        </div>
      </section>

      <section className="cartao">
        <h2>Ranking</h2>
        {total === 0 ? (
          <p className="discreto">Ainda sem dados: nenhuma tentativa de método foi registrada. Comece por um método sugerido no Hoje; o resultado aparece aqui depois que você resolver questões inéditas do assunto.</p>
        ) : comparaveis.length < 2 ? (
          <p className="discreto">Ainda não há tentativas válidas suficientes para comparar métodos entre si. Cada método precisa de pelo menos 3 tentativas válidas, cada uma com 10 questões inéditas antes e depois. Abaixo estão os dados que já existem, sem ranking.</p>
        ) : (
          <ol className="lista-sem-marcador">{comparaveis.map(Linha)}</ol>
        )}
        {(comparaveis.length < 2 ? linhas : demais).length > 0 && (
          <>
            <h3>{comparaveis.length < 2 ? 'Dados até agora' : 'Ainda sem comparação'}</h3>
            <ul className="lista-sem-marcador">{(comparaveis.length < 2 ? linhas : demais).map(Linha)}</ul>
          </>
        )}
        <p className="discreto">Áudio em paralelo com outra atividade nunca é comparado com estudo concentrado: aparecem em linhas separadas.</p>
      </section>

      <section className="cartao">
        <h2>Métodos ainda sem dados</h2>
        <p className="discreto">{semDados.length} protocolos do catálogo ainda não foram usados nesse filtro.</p>
        {sugestoes.length > 0 && (
          <>
            <h3>Para experimentar</h3>
            <ul className="lista-sem-marcador">{sugestoes.map((p) => <li key={p.id}>{p.nome} <span className="discreto">— {p.objetivo}</span></li>)}</ul>
            <p className="discreto">Sugestão apenas: nada muda no seu perfil sem você escolher. <Link to="/perfil-aprendizagem">Ajustar perfil</Link></p>
          </>
        )}
      </section>
    </div>
  )
}
