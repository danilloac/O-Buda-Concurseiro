import { useRef } from 'react'
import type { MudancaMateria, MudancasDoGiro } from '../dominio/mudancasGiro'
import type { NivelMateria } from '../dominio/tipos'
import { TresTempos } from './TresTempos'
import { useAoAbrir } from './useAoAbrir'

const nomeNivel = (n: NivelMateria) => (n === 'Facilidade' ? 'Fácil' : n === 'Dificuldade' ? 'Difícil' : n)
const fmtAcerto = (v: number | null) => (v === null ? 'sem questões' : `${Math.round(v * 100)}%`)

function Diferenca({ d }: { d: number }) {
  if (!d) return <span className="gfa-dif igual">igual</span>
  return <span className={`gfa-dif ${d > 0 ? 'mais' : 'menos'}`}>{d > 0 ? `+${d}` : `−${-d}`} min</span>
}

function porQue(x: MudancaMateria): string {
  if (x.nivelAntes !== x.nivelDepois) {
    return x.nivelDepois === 'Dificuldade'
      ? `Virou difícil: acerto caiu de ${fmtAcerto(x.acertoAntes)} para ${fmtAcerto(x.acertoDepois)} (abaixo de 70%), ganha mais tempo.`
      : `Virou fácil: acerto subiu de ${fmtAcerto(x.acertoAntes)} para ${fmtAcerto(x.acertoDepois)} (70% ou mais), precisa de menos tempo.`
  }
  return 'Mesmo nível; o tempo mudou porque outras matérias trocaram de nível e a semana foi redividida.'
}

/** Aviso que aparece só ao fechar o giro: o que mudou nos tempos das matérias. Fecha no X. */
export function GiroFechadoAviso({ m, fechar }: { m: MudancasDoGiro; fechar: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useAoAbrir(ref, fechar, true)
  // Quem mudou de tempo e quem trocou de nível (mesmo sem mudar o tempo), da maior diferença para a menor.
  const lista = [...m.tempos, ...m.trocaramNivel.filter((x) => !m.tempos.includes(x))]
  const nada = !lista.length
  return (
    <div className="folha-fundo centro giro-fechado-fundo">
      <div className="folha giro-fechado-aviso" role="dialog" aria-modal="true" aria-labelledby="gfa-titulo" tabIndex={-1} ref={ref}>
        <div className="folha-cabeca">
          <div>
            <div className="discreto">Ciclo {m.numero} fechado</div>
            <h2 id="gfa-titulo">O que mudou para o Ciclo {m.proximo}</h2>
          </div>
          <button type="button" className="fechar" aria-label="Fechar" onClick={fechar}>
            ×
          </button>
        </div>

        <p className="gfa-resumo">
          Você fez <b>{m.minutos}</b> de {m.meta} min de questões (ideal) e levou <b>{m.concluidas}</b> de {m.totalMaterias} matérias ao
          mínimo. Os minutos recomeçam do zero.
        </p>

        {nada ? (
          <p className="gfa-nada">
            Nenhuma matéria mudou de nível com as questões deste ciclo, então o tempo de cada uma continua o mesmo.
          </p>
        ) : (
          <>
            <p className="gfa-explica discreto">
              Com 70% de acerto ou mais a matéria é fácil; abaixo disso, difícil e ganha mais tempo. Como a semana é dividida entre todas, quando uma
              muda, as outras se ajustam.
            </p>
            {lista.length > 0 && (
              <section className="gfa-bloco">
                <h3>Novo tempo de cada matéria na semana</h3>
                <ul className="gfa-tempos">
                  {lista.map((x) => (
                    <li key={x.materia.id}>
                      <div className="gfa-linha">
                        <span className="gfa-nome">{x.materia.nome}</span>
                        <Diferenca d={x.depois.ideal - x.antes.ideal} />
                      </div>
                      {x.nivelAntes !== x.nivelDepois && (
                        <span className="gfa-troca">
                          <span className={`selo ${x.nivelAntes === 'Facilidade' ? 'bem' : 'atencao'}`}>{nomeNivel(x.nivelAntes)}</span>
                          <span aria-hidden="true">→</span>
                          <span className={`selo ${x.nivelDepois === 'Facilidade' ? 'bem' : 'atencao'}`}>{nomeNivel(x.nivelDepois)}</span>
                        </span>
                      )}
                      <div className="gfa-faixas">
                        <span className="gfa-antes">
                          <small>antes</small>
                          <TresTempos faixa={x.antes} destaque={null} pequeno />
                        </span>
                        <span className="gfa-depois">
                          <small>agora</small>
                          <TresTempos faixa={x.depois} pequeno />
                        </span>
                      </div>
                      <span className="discreto gfa-porque">
                        {porQue(x)}
                        {x.questoesNoGiro > 0 && ` ${x.questoesNoGiro} questões neste ciclo, com ${fmtAcerto(x.acertoNoGiro)} de acerto.`}
                      </span>
                    </li>
                  ))}
                </ul>
                {m.semMudanca > 0 && (
                  <p className="discreto">
                    {m.semMudanca === 1 ? 'A outra matéria ficou' : `As outras ${m.semMudanca} matérias ficaram`} com o mesmo tempo.
                  </p>
                )}
              </section>
            )}
          </>
        )}

        {m.ordemRefeita && <p className="gfa-ordem">A ordem das matérias foi refeita intercalando fáceis e difíceis.</p>}
      </div>
    </div>
  )
}
