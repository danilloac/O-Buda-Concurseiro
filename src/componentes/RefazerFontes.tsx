import { useState } from 'react'
import { useEstado } from '../dados/Estado'
import { hojeDoApp } from '../dados/hoje'
import { dataCurta } from '../dominio/datas'
import { consequenciasDeRefazer, desfazerRefacaoDeFontes, refacaoDesfazivel, refazerFontes, resumoDeRefazerFontes } from '../dominio/fontes/refazer'
import type { ImpactoDaAtualizacao } from '../dominio/central'
import { ImpactoLista } from './central/ImpactoLista'
import { limparLembrados } from './lembrarDaTela'
import { limparMemoriaDoPlanejamento } from './PlanejarFontes'

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/**
 * "Refazer as fontes": recomeça a coleta do plano ativo. Mostra antes o que sai e o que fica, deixa escolher se as provas saem junto
 * (por padrão ficam) e guarda uma foto para desfazer por 7 dias. Não toca nos outros planos nem nos registros de estudo.
 */
export function RefazerFontes() {
  const { estado, atualizar, lerEstado } = useEstado()
  const hoje = hojeDoApp()
  const [aberto, setAberto] = useState(false)
  const [comProvas, setComProvas] = useState(false)
  const [guardarVinculos, setGuardarVinculos] = useState(true)
  const [feito, setFeito] = useState<{ titulo: string; impacto: ImpactoDaAtualizacao } | null>(null)
  const r = resumoDeRefazerFontes(estado)
  const foto = refacaoDesfazivel(estado, hoje)
  const nada = r.vazio && !(comProvas && r.provas > 0)
  const saem = [
    r.series ? plural(r.series, 'série do Tec', 'séries do Tec') : '',
    r.instantaneos ? plural(r.instantaneos, 'árvore importada', 'árvores importadas') : '',
    r.lotes ? plural(r.lotes, 'par de árvores', 'pares de árvores') : '',
    r.complementos ? plural(r.complementos, 'recorte', 'recortes') : '',
    r.decisoes && !guardarVinculos ? plural(r.decisoes, 'decisão de assunto', 'decisões de assunto') : '',
    r.roteiro ? 'o roteiro e as tarefas de coleta' : '',
    'os rascunhos de colagem e do planejamento',
  ].filter(Boolean)
  const confirmar = () => {
    const depois = refazerFontes(lerEstado(), { retirarProvas: comProvas, guardarVinculos }, hoje)
    atualizar((e) => refazerFontes(e, { retirarProvas: comProvas, guardarVinculos }, hoje).estado)
    limparLembrados(`${estado.planoId}:fontes`)
    limparMemoriaDoPlanejamento()
    setFeito({ titulo: 'Fontes refeitas', impacto: depois.impacto })
    setAberto(false)
    setComProvas(false)
  }
  const desfazer = () => {
    const depois = desfazerRefacaoDeFontes(lerEstado(), hoje)
    atualizar((e) => desfazerRefacaoDeFontes(e, hoje).estado)
    setFeito({ titulo: 'Refação desfeita', impacto: depois.impacto })
  }
  return (
    <section className="cartao formulario refazer-fontes" aria-labelledby="fontes-refazer">
      <h2 id="fontes-refazer">Refazer as fontes</h2>
      <p className="discreto">Recomeça a coleta deste plano do zero: roteiro, tarefas, rascunhos e árvores do Tec importadas. Os outros planos e seus registros de estudo não mudam, e as provas importadas ficam, a menos que você escolha tirá-las.</p>
      {foto && !aberto && (
        <div role="status" className="aviso">
          <p>Fontes refeitas: saíram {foto.resumo}. Dá para desfazer até {dataCurta(foto.ate)}: as fontes, o roteiro e as provas voltam como estavam (os rascunhos de colagem não).</p>
          <div className="linha-acoes"><button type="button" className="botao secundario pequeno" onClick={desfazer}>Desfazer</button></div>
        </div>
      )}
      {feito && !aberto && (
        <div role="status" aria-live="polite">
          <h3>{feito.titulo}</h3>
          <ImpactoLista linhas={feito.impacto.linhas} resumo={feito.impacto.resumo || 'Nenhuma prioridade mudou.'} />
        </div>
      )}
      {!aberto && <div className="linha-acoes"><button type="button" className="botao secundario" onClick={() => setAberto(true)}>Refazer as fontes</button></div>}
      {aberto && (
        <div role="alertdialog" aria-label="Refazer as fontes" className="refazer-confirmacao">
          <h3>Refazer as fontes do plano {estado.parametros.concurso || 'ativo'}?</h3>
          <p><b>Vai sair:</b> {saem.join('; ')}.</p>
          <p><b>Fica:</b> {r.provas ? `${plural(r.provas, 'prova importada', 'provas importadas')} (${r.questoesDasProvas} questões), ` : ''}seus registros de estudo, os outros planos, o alvo que você informou e os ajustes de esforço.</p>
          {r.provas > 0 && (
            <label className="check-simples"><input type="checkbox" checked={comProvas} onChange={(ev) => setComProvas(ev.target.checked)} /> Tirar também as {plural(r.provas, 'prova importada', 'provas importadas')} ({r.questoesDasProvas} questões)</label>
          )}
          {r.vinculos > 0 && (
            <label className="check-simples"><input type="checkbox" checked={guardarVinculos} onChange={(ev) => setGuardarVinculos(ev.target.checked)} /> Guardar os {plural(r.vinculos, 'vínculo de assunto', 'vínculos de assunto')} que você já decidiu (valem de novo se colar as mesmas árvores)</label>
          )}
          <div className="aviso" role="note">
            <b>O que muda nas contas:</b>
            <ul className="lista-simples">{consequenciasDeRefazer(estado, { retirarProvas: comProvas, guardarVinculos }).map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
          {r.vazio && !comProvas && <p className="discreto">Não há fontes, roteiro nem escolhas guardadas neste plano: não há o que refazer.</p>}
          <p className="discreto">Vale em todos os seus aparelhos. Dá para desfazer por 7 dias.</p>
          <div className="linha-acoes">
            <button type="button" className="botao perigo" disabled={nada} onClick={confirmar}>Sim, refazer as fontes</button>
            <button type="button" className="botao secundario" onClick={() => { setAberto(false); setComProvas(false) }}>Cancelar</button>
          </div>
        </div>
      )}
    </section>
  )
}
