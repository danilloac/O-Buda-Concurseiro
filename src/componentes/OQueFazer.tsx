import { metaEmDestaque, ROTULO_META, type FaseDoGiro, type ItemUrgencia } from '../dominio/giro'
import { TresTempos } from './TresTempos'
import { Dica } from './Ajuda'
import { useRegistrarSessao, type Preset } from './RegistrarSessao'
import { IconeAlvo, IconeCheck, IconeLapis, IconePeca, IconeRevisao, IconeSomar } from './Icones'
import { useState, type ReactNode } from 'react'

const ICONE: Record<ItemUrgencia['tipo'], ReactNode> = {
  revisao: <IconeRevisao />,
  erros: <IconeLapis />,
  nucleo: <IconeAlvo />,
  cauda: <IconePeca />,
  questoes: <IconeAlvo />,
}

const sugestao = (faltam: number) => Math.max(5, Math.min(30, Math.round(faltam / 5) * 5))

export function presetDe(x: ItemUrgencia): Preset {
  if (x.tipo === 'erros') return { alvo: 'erros', minutos: sugestao(x.faltam) }
  if (x.tipo === 'revisao') return { alvo: 'revisao', minutos: sugestao(x.faltam) }
  return { alvo: x.materia?.id, parte: x.tipo === 'cauda' ? 'cauda' : 'nucleo', minutos: sugestao(x.faltam) }
}

const SUBTITULO: Record<FaseDoGiro, string> = {
  minimo: 'O que está mais longe do mínimo da semana. Escolha pela energia e toque para registrar.',
  ideal: 'Todos os mínimos batidos. Rumo ao ideal: matérias mais difíceis primeiro, alternando com caderno de erros e revisão.',
  maximo: 'Todos os ideais batidos. Rumo ao máximo: matérias mais difíceis primeiro, alternando com caderno de erros e revisão.',
  descanso: 'Tudo no máximo da semana.',
}

/**
 * "Maiores pendências do giro": no mínimo, as frentes com mais minutos faltando; batidos os mínimos,
 * o que falta para o ideal (depois o máximo), das matérias mais difíceis. Toque para registrar.
 */
export function OQueFazer({ itens, limite = 4, naGiro = false, fase = 'minimo', recolhivel = false }: { itens: ItemUrgencia[]; limite?: number; naGiro?: boolean; fase?: FaseDoGiro; recolhivel?: boolean }) {
  const { abrir } = useRegistrarSessao()
  const [aberto, setAberto] = useState(!recolhivel)
  if (!aberto)
    return (
      <button type="button" className="cartao recolhido-linha" aria-expanded={false} onClick={() => setAberto(true)}>
        <span>
          <strong>Maiores pendências do giro</strong>
          <span className="discreto"> · {itens.length} {itens.length === 1 ? 'frente' : 'frentes'} abaixo do {ROTULO_META[fase === 'descanso' ? 'maximo' : fase]}</span>
        </span>
        <span aria-hidden="true">▾</span>
      </button>
    )
  return (
    <section className="cartao">
      <div className="secao-titulo">
        <h2>
          Maiores pendências do giro <Dica termo="prioridades" />
        </h2>
      </div>
      <p className="discreto subtitulo">{SUBTITULO[fase]}</p>
      {itens.length === 0 ? (
        <p className="aviso-ok com-icone" style={{ margin: 0 }}>
          <IconeCheck />{' '}
          {fase === 'descanso'
            ? 'Matérias, caderno de erros e revisão no máximo. Hora de descansar; se quiser estudar mais, registre normalmente.'
            : 'Giro completo: tudo no mínimo. Hora de fechar o giro.'}
        </p>
      ) : (
        <ol className="urgencias">
          {itens.slice(0, limite).map((x) => (
            <li key={x.rotulo}>
              <button type="button" className={`urg ${x.tipo}`} onClick={() => abrir(presetDe(x))}>
                <span className="urg-ic" aria-hidden="true">
                  {ICONE[x.tipo]}
                </span>
                <span className="urg-txt">{x.rotulo}</span>
                <span className="urg-min">faltam {x.faltam} min</span>
                <span className="urg-mais" aria-hidden="true">
                  <IconeSomar />
                </span>
                {x.faixa && <TresTempos className="urg-tempos" faixa={x.faixa} destaque={metaEmDestaque(x.faixa.feito, x.faixa)} pequeno />}
              </button>
            </li>
          ))}
        </ol>
      )}
      {itens.length > limite && <p className="discreto" style={{ margin: '8px 0 0' }}>e mais {itens.length - limite} frentes abaixo do {ROTULO_META[fase === 'descanso' ? 'maximo' : fase]}, {naGiro ? 'na lista abaixo' : 'na tela Giro'}.</p>}
    </section>
  )
}
