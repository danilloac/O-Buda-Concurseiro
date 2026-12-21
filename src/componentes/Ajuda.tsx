import { useEffect, useRef, useState, type ReactNode } from 'react'
import { IconeLampada } from './Icones'

/** Explicações curtas dos termos do Método do Buda, usadas nas dicas "?" de todas as telas. */
export const GLOSSARIO = {
  giro: {
    titulo: 'Giro',
    texto: 'Uma volta por todas as matérias do ciclo. O giro tem um tempo total (as horas da sua semana, ou as horas que você definir em Configuração) e pode fechar em qualquer prazo. Ao terminar, você fecha o giro e começa o próximo do zero.',
  },
  metas: {
    titulo: 'Mínimo, ideal e máximo',
    texto: 'Cada matéria tem uma faixa de minutos na semana. Chegou ao mínimo, a matéria está concluída no giro. O ideal é o alvo. Passar do máximo tira tempo das outras.',
  },
  nucleo: {
    titulo: 'Núcleo e cauda',
    texto: 'Núcleo são os assuntos que mais caem (incidência alta na banca). Cauda é o resto do edital. A maior parte do tempo de questões vai para o núcleo.',
  },
  divisao: {
    titulo: 'Divisão do tempo',
    texto: 'Do tempo total do giro, a maior parte vai para questões inéditas, uma parte para revisão de teoria e o resto para refazer o caderno de erros. Os percentuais ficam em Configuração.',
  },
  erros: {
    titulo: 'Caderno de erros',
    texto: 'As questões que você errou no Tec. Refazer os erros é a parte mais barata de ganhar pontos. O tempo é da semana toda, com todas as matérias juntas.',
  },
  revisao: {
    titulo: 'Revisão de teoria',
    texto: 'Tópicos com acerto baixo entram na fila. Você volta à teoria, marca se entendeu e o tópico sai da fila. Sai ao marcar Compreendido e só volta depois de 2 giros.',
  },
  prioridades: {
    titulo: 'Maiores pendências do giro',
    texto: 'O que está mais longe do mínimo do giro. Não tem ordem obrigatória: escolha pela energia do momento. Toque num item para registrar o que estudou.',
  },
} as const

export type Termo = keyof typeof GLOSSARIO

/** Botão "?" que abre uma explicação curta. Fecha ao tocar fora ou com Esc. */
export function Dica({ termo, children }: { termo?: Termo; children?: ReactNode }) {
  const [aberta, setAberta] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!aberta) return
    const fora = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAberta(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAberta(false)
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', fora)
      document.removeEventListener('keydown', esc)
    }
  }, [aberta])
  const g = termo ? GLOSSARIO[termo] : null
  return (
    <span className="dica" ref={ref}>
      <button
        type="button"
        className="dica-botao"
        aria-expanded={aberta}
        aria-label={g ? `O que é ${g.titulo.toLowerCase()}?` : 'Explicação'}
        onClick={() => setAberta((v) => !v)}
      >
        ?
      </button>
      {aberta && (
        <span className="dica-balao" role="tooltip">
          {g && <strong>{g.titulo}</strong>}
          {g?.texto}
          {children}
        </span>
      )}
    </span>
  )
}

function lerFlag(chave: string): boolean {
  try {
    return localStorage.getItem(chave) === '1'
  } catch {
    return false
  }
}
function gravarFlag(chave: string, v: boolean) {
  try {
    if (v) localStorage.setItem(chave, '1')
    else localStorage.removeItem(chave)
  } catch {
    /* sem armazenamento: só não lembra */
  }
}

/**
 * "Para que serve esta tela": explicação no topo de cada tela.
 * Começa fechada, como um link discreto "Como funciona esta tela?".
 */
export function IntroTela({ id, titulo, children }: { id: string; titulo: string; children: ReactNode }) {
  // A explicação começa fechada (tela limpa); quem quer lê-la abre por "Como funciona esta tela?".
  const chave = `buda:intro-aberta:${id}`
  const [aberta, setAberta] = useState(() => lerFlag(chave))
  if (!aberta) {
    return (
      <button
        type="button"
        className="intro-reabrir"
        onClick={() => {
          gravarFlag(chave, true)
          setAberta(true)
        }}
      >
        <IconeLampada /> Como funciona esta tela?
      </button>
    )
  }
  return (
    <aside className="intro" aria-label={titulo}>
      <span className="intro-ic" aria-hidden="true">
        <IconeLampada />
      </span>
      <div className="intro-txt">
        <strong>{titulo}</strong>
        {children}
      </div>
      <button
        type="button"
        className="botao secundario pequeno"
        onClick={() => {
          gravarFlag(chave, false)
          setAberta(false)
        }}
      >
        Fechar
      </button>
    </aside>
  )
}

export { lerFlag, gravarFlag }
