import { useMemo, useState } from 'react'
import { hojeDoApp } from '../../dados/hoje'
import { useEstado } from '../../dados/Estado'
import { avisosDeDesatualizado, desfazerRecalculo, aplicarRecalculo, evidenciaDoRecalculo, planejarRecalculo } from '../../dominio/recalcular'
import { ImpactoLista } from './ImpactoLista'

/** Botão "Recalcular tudo": refaz só o que o app estimou e gravou (ver dominio/recalcular.ts), mostrando antes e depois. */
export function RecalcularTudo() {
  const { estado, atualizar, cofre } = useEstado()
  const [aberto, setAberto] = useState(false)
  const [permitidas, setPermitidas] = useState<Set<string>>(new Set())
  const [feito, setFeito] = useState<string | null>(null)

  const evidencia = useMemo(() => evidenciaDoRecalculo(estado, cofre, hojeDoApp()), [estado.provasAnteriores, estado.editalItens, estado.materias, cofre]) // eslint-disable-line react-hooks/exhaustive-deps
  const avisos = useMemo(() => avisosDeDesatualizado(estado, evidencia, hojeDoApp()), [estado, evidencia])
  const plano = useMemo(() => (aberto ? planejarRecalculo(estado, evidencia, permitidas, hojeDoApp()) : null), [aberto, estado, evidencia, permitidas])

  const fechar = () => {
    setAberto(false)
    setPermitidas(new Set())
  }
  const aplicar = () => {
    if (!plano) return
    const novo = aplicarRecalculo(estado, plano, permitidas, hojeDoApp())
    setFeito(novo.ultimoRecalculo?.resumo ?? null)
    atualizar(() => novo)
    fechar()
  }
  const alternar = (id: string) => setPermitidas((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id])))

  return (
    <section className="cartao">
      <h2>Recalcular tudo</h2>
      <p className="discreto">
        Use depois de mudar provas, edital ou pesos. Refaz o que o app estimou e deixou gravado (questões por matéria previstas, incidência dos assuntos, itens por matéria). O que você digitou, o que veio do edital, as ligações à mão, o histórico e as sessões não mudam. Ciclo, nota e prioridades já são calculados na hora.
      </p>
      {avisos.length > 0 && !aberto && <p className="aviso">Desatualizado: {avisos.join('; ')}.</p>}
      {avisos.length === 0 && !aberto && !feito && <p className="aviso-ok">Nada gravado está desatualizado agora.</p>}
      {feito && !aberto && <p className="aviso-ok">Recalculado: {feito}.</p>}
      {!aberto && (
        <div className="acoes-form">
          <button className="botao" onClick={() => { setFeito(null); setAberto(true) }}>
            Ver o que vai mudar
          </button>
          {estado.ultimoRecalculo && (
            <button className="botao secundario" onClick={() => { atualizar(desfazerRecalculo); setFeito(null) }} title={`Desfaz: ${estado.ultimoRecalculo.resumo}`}>
              Desfazer o último recálculo
            </button>
          )}
        </div>
      )}
      {aberto && plano && (
        <div>
          {plano.semMudanca && plano.duvidosas.length === 0 && <p className="aviso-ok">Nada muda: tudo o que está gravado já bate com as provas e o edital de agora.</p>}
          {plano.questoes.length > 0 && (
            <>
              <h3>Questões por matéria (estimadas pelo app)</h3>
              <ImpactoLista linhas={plano.questoes.map((x) => ({ tipo: 'materia' as const, titulo: x.nome, antes: x.antes === null ? '—' : `${x.antes}`, depois: `${x.depois}`, motivo: x.situacao === 'incerto' ? 'você permitiu refazer' : undefined }))} />
            </>
          )}
          {plano.duvidosas.length > 0 && (
            <>
              <h3>Não sei se foi digitado ou estimado</h3>
              <p className="discreto">São números gravados antes de o app guardar a origem. Nada disto muda sem a sua escolha: marque o que o app pode refazer.</p>
              <button className="botao secundario pequeno" onClick={() => setPermitidas(new Set([...permitidas, ...plano.duvidosas.map((x) => x.materiaId)]))}>
                Marcar todas
              </button>
              <ul className="impacto-lista">
                {plano.duvidosas.map((x) => (
                  <li key={x.materiaId}>
                    <label>
                      <input type="checkbox" checked={permitidas.has(x.materiaId)} onChange={() => alternar(x.materiaId)} /> <span className="impacto-titulo">{x.nome}</span>
                    </label>
                    <span className="impacto-numeros">
                      <span className="discreto">{x.antes}</span> → <b>{x.depois}</b>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {plano.itens.length > 0 && (
            <>
              <h3>Itens do edital por matéria</h3>
              <ImpactoLista linhas={plano.itens.map((x) => ({ tipo: 'materia' as const, titulo: x.nome, antes: `${x.antes} itens`, depois: `${x.depois} itens` }))} />
            </>
          )}
          {plano.incidencia.itens > 0 && (
            <p>
              Incidência gravada de <b>{plano.incidencia.itens}</b> assunto{plano.incidencia.itens === 1 ? '' : 's'} muda ({plano.incidencia.materias.slice(0, 5).join(', ')}
              {plano.incidencia.materias.length > 5 ? '…' : ''}), pelas provas e pelo critério de agora.
            </p>
          )}
          {plano.protegidas.length > 0 && (
            <p className="discreto">
              Ficam como estão ({plano.protegidas.length}): {plano.protegidas.map((x) => `${x.nome} ${x.questoes} (${x.origem === 'edital' ? 'edital' : 'digitado'})`).join(', ')}.
            </p>
          )}
          <div className="acoes-form">
            <button className="botao" disabled={plano.semMudanca} onClick={aplicar}>
              Aplicar
            </button>
            <button className="botao secundario" onClick={fechar}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
