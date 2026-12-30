import { useState } from 'react'
import { impactoDaAtivacao, resumoEmUso, type ImpactoDaAtivacao, type MudancaDeAssunto } from '../dominio/fontes/candidato'
import type { ConfigUniversos } from '../dominio/fontes/universos'
import type { EstadoApp } from '../dominio/tipos'

type Cfg = Omit<ConfigUniversos, 'anterior' | 'alteradoEm' | 'versao'>
const num = (v: number | null, d = 1) => (v === null ? '—' : v.toLocaleString('pt-BR', { maximumFractionDigits: d }))
const pos = (m: MudancaDeAssunto) => `${m.posAntes ?? '—'} → ${m.posDepois ?? '—'}`

/** Cálculo em uso × candidato. A prévia usa a mesma conta do plano; nada é gravado até a confirmação. */
export function PreviaDoCandidato({ estado, cfg, hoje, temEvidencia, bloqueios, confirmando, onConfirmar, onCancelar, onAplicar }: {
  estado: EstadoApp; cfg: Cfg; hoje: string; temEvidencia: boolean; bloqueios: string[]
  confirmando: boolean; onConfirmar: () => void; onCancelar: () => void; onAplicar: () => void
}) {
  const [impacto, setImpacto] = useState<ImpactoDaAtivacao | null>(null)
  const uso = resumoEmUso(estado)
  const modoTxt = (m: string) => (m === 'arvores' ? 'árvores' : m === 'provas' ? 'provas' : m === 'comparar' ? 'comparar' : 'padrão')
  const calcular = () => setImpacto(impactoDaAtivacao(estado, cfg, hoje))
  const tabela = (titulo: string, l: MudancaDeAssunto[]) => l.length === 0 ? null : (
    <div className="tabela-rolavel"><table><caption>{titulo}</caption>
      <thead><tr><th>Assunto</th><th>Posição</th><th>Pontos por hora</th><th>Questões esperadas</th></tr></thead>
      <tbody>{l.map((m, i) => <tr key={i}><td>{m.item} <span className="discreto">({m.materia})</span></td><td>{pos(m)}</td><td>{num(m.porHoraAntes, 2)} → {num(m.porHoraDepois, 2)}</td><td>{num(m.esperadoAntes, 2)} → {num(m.esperadoDepois, 2)}</td></tr>)}</tbody></table></div>
  )
  return (
    <section aria-labelledby="candidato-titulo">
      <h4 id="candidato-titulo">Em uso agora × candidato</h4>
      <div className="grade-cartoes">
        <article className="cartao interno"><h5>Em uso agora</h5>
          <p>{uso.ligado ? `Novo cálculo ligado, modelo ${uso.modelo}, ${uso.series} série(s).` : 'Novo cálculo desligado: vale o modo anterior.'}</p>
          <p className="discreto">Fonte efetiva: {modoTxt(uso.modo)}.</p></article>
        <article className="cartao interno"><h5>Candidato (ainda não aplicado)</h5>
          <p>Modelo {cfg.modelo}, {new Set([...cfg.u2SerieIds, ...cfg.u3SerieIds]).size} série(s), força máxima {num(cfg.alfaMax, 2)}, amostra mínima {cfg.amostraMinima}.</p>
          <p className="discreto">Mexer nas escolhas acima só muda o candidato.</p></article>
      </div>
      {bloqueios.length > 0 && <ul className="aviso">{bloqueios.map((b, i) => <li key={i}>{b}</li>)}</ul>}
      <div className="linha-acoes"><button className="botao secundario" onClick={calcular} disabled={!temEvidencia}>Ver o impacto no plano</button></div>
      {impacto && !impacto.calculavel && <p className="aviso" role="status">Impacto indisponível. {impacto.motivo}</p>}
      {impacto?.calculavel && (impacto.semMudanca
        ? <p className="aviso-ok" role="status">Com estas escolhas a ordem dos {impacto.topo} primeiros assuntos e o tempo por matéria não mudam.</p>
        : <div role="status">
            <p className="discreto">Mesma conta do plano, sem gravar nada. Mostra os {impacto.topo} primeiros assuntos por pontos por hora e o tempo sugerido por matéria no ciclo.</p>
            {tabela(`Entram nos ${impacto.topo} primeiros`, impacto.entraramNoTopo)}
            {tabela(`Saem dos ${impacto.topo} primeiros`, impacto.sairamDoTopo)}
            {tabela('Mudam de posição', impacto.moveram)}
            {impacto.materias.length > 0 && <div className="tabela-rolavel"><table><caption>Tempo sugerido por matéria no ciclo (horas)</caption><thead><tr><th>Matéria</th><th>Hoje</th><th>Candidato</th></tr></thead><tbody>{impacto.materias.map((m) => <tr key={m.materia}><td>{m.materia}</td><td>{num(m.horasAntes)}</td><td>{num(m.horasDepois)}</td></tr>)}</tbody></table></div>}
          </div>)}
      <div className="linha-acoes">
        {!confirmando && <button className="botao" disabled={!temEvidencia || bloqueios.length > 0} onClick={onConfirmar}>{uso.ligado ? 'Aplicar esta configuração' : 'Ligar o novo cálculo'}</button>}
      </div>
      {confirmando && (
        <div className="cartao interno" role="alertdialog" aria-labelledby="confirma-titulo">
          <h5 id="confirma-titulo">Confirmar a ativação</h5>
          <ul>
            <li>Escolhido: modelo {cfg.modelo}, {cfg.u2SerieIds.length} série(s) de perfil histórico e {cfg.u3SerieIds.length} de tendência da banca.</li>
            <li>Muda: o ranking de assuntos e a nota estimada passam a usar este cálculo. Notas e rankings de antes podem não ser comparáveis.</li>
            <li>Não muda: as fontes importadas e o número de questões por matéria.</li>
            <li>Limites: pesos e limites iniciais não foram validados com dados reais; o modelo C é experimental.</li>
            <li>Hoje: {uso.ligado ? `ligado, modelo ${uso.modelo}` : 'desligado'}. Dá para desfazer para voltar exatamente a isto.</li>
            {impacto?.calculavel === false && <li>Impacto não calculado: {impacto.motivo}</li>}
            {!impacto && <li>Você ainda não viu o impacto no plano. Use “Ver o impacto no plano” antes se quiser.</li>}
          </ul>
          <div className="linha-acoes"><button className="botao" onClick={onAplicar}>Sim, aplicar</button><button className="botao secundario" onClick={onCancelar}>Cancelar</button></div>
        </div>
      )}
    </section>
  )
}
