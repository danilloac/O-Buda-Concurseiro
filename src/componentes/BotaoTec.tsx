import { useState } from 'react'
import { useEstado } from '../dados/Estado'
import { IconeGiro } from './Icones'

/** O pedido que dispara a leitura do Tec (skill ler-estatisticas-tec) no Claude. */
export const PEDIDO_TEC = 'Atualize as estatísticas do Tec Concursos (ler-estatisticas-tec) e mande a leitura para o app O Buda Concurseiro.'
export const LINK_CLAUDE_TEC = `https://claude.ai/new?q=${encodeURIComponent(PEDIDO_TEC)}`

const dm = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '')

/**
 * Atualizar as estatísticas do Tec. O Tec não tem API pública e só responde a quem está
 * logado nele, então o app não busca sozinho: o botão abre o Claude já com o pedido, a
 * leitura roda no Chrome (planilha + app) e os números chegam aqui pelo window.budaTec.
 */
export function BotaoTec() {
  const { estado } = useEstado()
  const [aberto, setAberto] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const ultima = estado.errosTec.leitura || [...estado.log].filter((l) => l.obs === 'Tec').sort((a, b) => (a.data < b.data ? 1 : -1))[0]?.data || ''
  return (
    <div className="botao-tec">
      <button type="button" className="botao secundario pequeno" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        <IconeGiro /> Atualizar do Tec
      </button>
      {aberto && (
        <>
          <div className="veu transparente" onClick={() => setAberto(false)} />
          <div className="tec-pop" role="dialog" aria-label="Atualizar estatísticas do Tec">
            <p>
              <b>Última leitura:</b> {ultima ? dm(ultima) : 'nenhuma ainda'}
            </p>
            <p className="discreto">
              O Claude lê seus cadernos no Tec pelo Chrome, atualiza a planilha e manda os números para cá. Deixe o Chrome aberto e logado no Tec e no app.
            </p>
            <a className="botao pequeno" href={LINK_CLAUDE_TEC} target="_blank" rel="noreferrer" onClick={() => setAberto(false)}>
              Pedir a leitura ao Claude
            </a>
            <button
              type="button"
              className="link-discreto"
              onClick={() => {
                navigator.clipboard?.writeText(PEDIDO_TEC).then(() => setCopiado(true))
              }}
            >
              {copiado ? 'Pedido copiado' : 'Copiar o pedido'}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
