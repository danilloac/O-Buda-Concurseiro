// Mede a barra de baixo e o relógio minimizado e guarda as alturas em variáveis de CSS (--nav-h e --pilula-h).
// Com isso o botão Registrar fica sempre acima do relógio, e o fim de cada tela ganha o espaço que eles ocupam,
// em qualquer tamanho de fonte (a barra de baixo cresce junto com o texto).
/** Rótulos da barra de baixo que não cabem na coluna: primeiro encolhem, e se ficariam pequenos demais a barra mostra só os ícones. */
function ajustarRotulosDaBarra(nav: Element) {
  const rotulos = [...nav.querySelectorAll<HTMLElement>('.rotulo-nav')]
  nav.classList.remove('so-icones')
  ;(nav as HTMLElement).style.removeProperty('--nav-escala')
  for (const r of rotulos) r.classList.remove('sr-only')
  let pior = 1
  let base = 11
  for (const r of rotulos) {
    if (r.clientWidth > 0 && r.scrollWidth > r.clientWidth) pior = Math.min(pior, r.clientWidth / r.scrollWidth)
    base = parseFloat(getComputedStyle(r).fontSize) || base
  }
  if (pior >= 1) return
  if (base * pior < 9.5) {
    nav.classList.add('so-icones')
    for (const r of rotulos) r.classList.add('sr-only')
  } else {
    ;(nav as HTMLElement).style.setProperty('--nav-escala', String(Math.floor(pior * 96) / 100))
  }
}

export function acompanharReservaFlutuante(): () => void {
  const raiz = document.documentElement
  let quadro = 0
  const medir = () => {
    quadro = 0
    const nav = document.querySelector('.nav')
    const pil = document.querySelector('.pilula-foco:not(.solta)') // arrastada para outro lugar, já não ocupa o fim da tela
    const pilH = pil ? pil.getBoundingClientRect().height : 0
    const navVisivel = nav && getComputedStyle(nav).display !== 'none'
    if (nav && navVisivel) ajustarRotulosDaBarra(nav)
    raiz.style.setProperty('--nav-h', `${Math.ceil(nav && navVisivel ? nav.getBoundingClientRect().height : 0)}px`)
    raiz.style.setProperty('--pilula-h', pilH ? `${Math.ceil(pilH) + 12}px` : '0px')
  }
  const agendar = () => {
    if (!quadro) quadro = requestAnimationFrame(medir)
  }
  const ro = new ResizeObserver(agendar)
  const observarAlvos = () => {
    ro.disconnect()
    for (const el of document.querySelectorAll('.nav, .pilula-foco')) ro.observe(el)
    agendar()
  }
  const mo = new MutationObserver(observarAlvos)
  const raizApp = document.getElementById('root') ?? document.body
  mo.observe(raizApp, { childList: true, subtree: true })
  window.addEventListener('resize', agendar)
  observarAlvos()
  return () => {
    ro.disconnect()
    mo.disconnect()
    window.removeEventListener('resize', agendar)
    if (quadro) cancelAnimationFrame(quadro)
  }
}
