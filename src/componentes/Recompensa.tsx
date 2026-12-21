import { useState } from 'react'

const IDEIAS = [
  'Um café ou chá sem pressa, longe da tela.',
  'Uma caminhada de 15 minutos ouvindo música.',
  'Um episódio da sua série favorita.',
  'Uma sobremesa que você gosta.',
  'Ligar para alguém de quem você gosta.',
  'Um banho demorado e sem celular.',
  '20 minutos de um jogo ou hobby.',
  'Uma soneca curta de 20 minutos.',
  'Pedir aquele lanche especial.',
  'Alongar, respirar fundo e olhar pela janela por 10 minutos.',
]

const chaveProp = 'buda:recompensa-propria'

function ler(chave: string): string {
  try {
    return localStorage.getItem(chave) ?? ''
  } catch {
    return ''
  }
}

/** Aparece quando a meta do dia é batida: sugere uma recompensa (a sua própria, se tiver cadastrado). */
export function RecompensaDoDia({ hoje }: { hoje: string }) {
  const diaN = Number(hoje.replace(/-/g, '')) || 0
  const [passo, setPasso] = useState(0)
  const [propria, setPropria] = useState(() => ler(chaveProp))
  const [editando, setEditando] = useState(false)
  const [rascunho, setRascunho] = useState(propria)
  const [resgatada, setResgatada] = useState(() => ler(`buda:recompensa-dia:${hoje}`) === '1')

  const sugestao = propria || IDEIAS[(diaN + passo) % IDEIAS.length]

  const salvar = () => {
    const v = rascunho.trim()
    setPropria(v)
    setEditando(false)
    try {
      if (v) localStorage.setItem(chaveProp, v)
      else localStorage.removeItem(chaveProp)
    } catch {
      /* sem armazenamento */
    }
  }
  const resgatar = () => {
    setResgatada(true)
    try {
      localStorage.setItem(`buda:recompensa-dia:${hoje}`, '1')
    } catch {
      /* sem armazenamento */
    }
  }

  return (
    <section className="cartao recompensa" aria-label="Recompensa do dia">
      <span className="kpi-rotulo">Meta do dia batida 🎉</span>
      {editando ? (
        <div className="recompensa-edicao">
          <input
            value={rascunho}
            onChange={(e) => setRascunho(e.target.value)}
            placeholder="Ex.: pizza no fim de semana"
            aria-label="Sua recompensa"
          />
          <button type="button" className="botao" onClick={salvar}>
            Salvar
          </button>
          <button type="button" className="link-discreto" onClick={() => setEditando(false)}>
            Cancelar
          </button>
        </div>
      ) : (
        <>
          <b>{resgatada ? 'Aproveite: você merece!' : `Você merece: ${sugestao}`}</b>
          <div className="recompensa-acoes">
            {!resgatada && (
              <button type="button" className="botao" onClick={resgatar}>
                Vou aproveitar
              </button>
            )}
            {!propria && !resgatada && (
              <button type="button" className="link-discreto" onClick={() => setPasso((p) => p + 1)}>
                Outra ideia
              </button>
            )}
            <button
              type="button"
              className="link-discreto"
              onClick={() => {
                setRascunho(propria)
                setEditando(true)
              }}
            >
              {propria ? 'Trocar minha recompensa' : 'Usar a minha'}
            </button>
          </div>
        </>
      )}
    </section>
  )
}
