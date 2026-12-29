import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useEstado } from '../dados/Estado'
import { IconeGiro } from './Icones'

/** O pedido que dispara a leitura do Tec (skill ler-estatisticas-tec) no Claude. */
export const PEDIDO_TEC = 'Atualize as estatísticas do Tec Concursos (ler-estatisticas-tec) e mande a leitura para o app O Buda Concurseiro.'
export const LINK_CLAUDE_TEC = `https://claude.ai/new?q=${encodeURIComponent(PEDIDO_TEC)}`

const dm = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '')

/**
 * Atualizar as estatísticas do Tec. O Tec não tem API pública e só responde a quem está
 * logado nele, então o app não busca sozinho. Dois caminhos: importar a planilha que o Tec
 * exporta (tela /tec-planilha, sem IA) ou pedir a leitura ao Claude, que roda no Chrome
 * (planilha + app) e manda os números pelo window.budaTec.
 */
export function BotaoTec() {
  const { estado } = useEstado()
  const [aberto, setAberto] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const pop = useRef<HTMLDivElement>(null)
  // O balão abre à direita do botão; em janela estreita o botão fica à esquerda e o balão sairia da tela: empurra de volta para dentro.
  useLayoutEffect(() => {
    const el = pop.current
    if (!aberto || !el) return
    el.style.translate = ''
    const r = el.getBoundingClientRect()
    const margem = 8
    const dx = r.left < margem ? margem - r.left : r.right > window.innerWidth - margem ? window.innerWidth - margem - r.right : 0
    if (dx) el.style.translate = `${dx}px 0`
  }, [aberto])
  const ultima = [estado.errosTec.leitura, estado.tecPlanilhaEm ?? ''].sort().at(-1) || [...estado.log].filter((l) => l.obs.startsWith('Tec')).sort((a, b) => (a.data < b.data ? 1 : -1))[0]?.data || ''
  return (
    <div className="botao-tec">
      <button type="button" className="botao secundario pequeno" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        <IconeGiro /> Atualizar do Tec
      </button>
      {aberto && (
        <>
          <div className="veu transparente" onClick={() => setAberto(false)} />
          <div className="tec-pop" ref={pop} role="dialog" aria-label="Atualizar estatísticas do Tec">
            <p>
              <b>Última leitura:</b> {ultima ? dm(ultima) : 'nenhuma ainda'}
            </p>
            <p className="tec-pop-titulo">Pela planilha exportada do Tec</p>
            <p className="discreto">Exporte as estatísticas do caderno e escolha o arquivo: o app lança só as questões novas.</p>
            <Link className="botao pequeno" to="/tec-planilha" onClick={() => setAberto(false)}>
              Importar planilha
            </Link>
            <p className="tec-pop-titulo">Pelo Claude</p>
            <p className="discreto">
              O Claude lê seus cadernos no Tec pelo Chrome, atualiza a planilha e manda os números para cá. Deixe o Chrome aberto e logado no Tec e no app.
            </p>
            <a className="botao secundario pequeno" href={LINK_CLAUDE_TEC} target="_blank" rel="noreferrer" onClick={() => setAberto(false)}>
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
