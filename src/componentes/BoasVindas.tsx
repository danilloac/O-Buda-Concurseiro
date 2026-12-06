import { useEffect, useRef, useState } from 'react'
import { IconeFolha, IconeGiro, IconeHoje, IconeSomar } from './Icones'

const PASSOS = [
  {
    ic: <IconeFolha />,
    titulo: 'Bem-vindo ao seu método',
    texto: 'O app organiza seus estudos pelo Método do Buda. Cada semana é um giro: você passa por todas as matérias, cada uma com uma faixa de minutos (mínimo, ideal e máximo).',
  },
  {
    ic: <IconeHoje />,
    titulo: 'Hoje diz o que estudar',
    texto: 'Abra a tela Hoje, diga quanto tempo você tem e o app monta o plano do dia: questões inéditas matéria por matéria, caderno de erros e revisão de teoria.',
  },
  {
    ic: <IconeSomar />,
    titulo: 'Registre cada sessão',
    texto: 'Terminou um bloco de estudo? Toque em Registrar e some os minutos. É isso que move o giro. As questões do Tec chegam pela leitura automática, ou você lança em Questões.',
  },
  {
    ic: <IconeGiro />,
    titulo: 'Feche o giro no fim da semana',
    texto: 'Quando todas as matérias chegam ao mínimo, feche o giro na tela Giro e comece o próximo. Painel, Matérias e Histórico mostram a sua evolução.',
  },
]

/** Tour de primeiro acesso (4 passos). Reabre pelo menu "Como usar o app". */
export function BoasVindas({ fechar }: { fechar: () => void }) {
  const [i, setI] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const p = PASSOS[i]
  const ultimo = i === PASSOS.length - 1
  useEffect(() => {
    ref.current?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar()
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [fechar])
  return (
    <div className="folha-fundo centro">
      <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-titulo" tabIndex={-1} ref={ref}>
        <button type="button" className="tour-pular" onClick={fechar}>
          Pular
        </button>
        <div className="tour-ic" aria-hidden="true">
          {p.ic}
        </div>
        <div className="discreto">
          Passo {i + 1} de {PASSOS.length}
        </div>
        <h2 id="tour-titulo">{p.titulo}</h2>
        <p>{p.texto}</p>
        <div className="tour-pontos" aria-hidden="true">
          {PASSOS.map((_, k) => (
            <span key={k} className={k === i ? 'ativo' : ''} />
          ))}
        </div>
        <div className="tour-acoes">
          {i > 0 ? (
            <button type="button" className="botao secundario" onClick={() => setI(i - 1)}>
              Voltar
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="botao" onClick={() => (ultimo ? fechar() : setI(i + 1))}>
            {ultimo ? 'Começar a estudar' : 'Próximo'}
          </button>
        </div>
      </div>
    </div>
  )
}
