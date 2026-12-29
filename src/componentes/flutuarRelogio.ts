// Relógio flutuante fora do app: um vídeo em Picture-in-Picture alimentado por um canvas que desenha o relógio.
// Limites (documentados em docs/relogio-flutuante.md):
// - O navegador exige um toque da pessoa para abrir a janela; nenhum site consegue abri-la sozinho ao minimizar no Android.
// - A janela é do sistema: o Android a deixa pequena e arrastável por cima dos outros apps.
// - O tempo mostrado vem do relógio do foco (carimbos de data e hora), então segue certo mesmo com timers congelados.

export interface QuadroFlutuante {
  tempo: string
  titulo: string
  situacao: string // "Estudando", "Pausado", "Pausa", "Tempo extra"
  rodando: boolean
}

export const suportaFlutuar = (): boolean =>
  typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (document as Document & { pictureInPictureEnabled: boolean }).pictureInPictureEnabled && typeof HTMLCanvasElement.prototype.captureStream === 'function'

let video: HTMLVideoElement | null = null
let canvas: HTMLCanvasElement | null = null
let worker: Worker | null = null
let urlWorker = ''
let limpar: (() => void) | null = null
let ouvintes = new Set<() => void>()

export const flutuanteAberto = (): boolean => !!video && document.pictureInPictureElement === video
export const aoMudarFlutuante = (f: () => void): (() => void) => {
  ouvintes.add(f)
  return () => ouvintes.delete(f)
}
const avisar = () => ouvintes.forEach((f) => f())

function desenhar(c: HTMLCanvasElement, q: QuadroFlutuante) {
  const g = c.getContext('2d')
  if (!g) return
  const { width: w, height: h } = c
  g.fillStyle = '#14171c'
  g.fillRect(0, 0, w, h)
  g.fillStyle = q.rodando ? '#4ade80' : '#9aa3b0'
  g.beginPath()
  g.arc(28, 30, 8, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#c9d1dc'
  g.font = '600 22px system-ui, sans-serif'
  g.textBaseline = 'middle'
  g.fillText(q.situacao, 46, 30)
  g.fillStyle = '#ffffff'
  g.font = '700 84px system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText(q.tempo, w / 2, h / 2 + 8)
  g.fillStyle = '#c9d1dc'
  g.font = '600 24px system-ui, sans-serif'
  let t = q.titulo
  while (t.length > 3 && g.measureText(t).width > w - 32) t = t.slice(0, -2)
  g.fillText(t === q.titulo ? t : `${t}…`, w / 2, h - 28)
  g.textAlign = 'start'
}

export function fecharFlutuante() {
  worker?.terminate()
  worker = null
  if (urlWorker) URL.revokeObjectURL(urlWorker)
  urlWorker = ''
  limpar?.()
  limpar = null
  if (video && document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => {})
  video?.pause()
  if (video) video.srcObject = null
  video?.remove()
  video = null
  canvas = null
  avisar()
}

/** Abre a janela flutuante. Precisa ser chamada dentro de um toque. `ler` devolve sempre o quadro atual. */
export async function abrirFlutuante(ler: () => QuadroFlutuante | null, alternarRelogio?: () => void): Promise<void> {
  if (flutuanteAberto()) return
  canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 270
  const primeiro = ler()
  if (!primeiro) return
  desenhar(canvas, primeiro)
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.setAttribute('aria-hidden', 'true')
  v.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0'
  document.body.appendChild(v)
  video = v
  v.srcObject = canvas.captureStream(4)
  const c = canvas
  // O tempo de um Worker não é espaçado pelo navegador quando a página fica em segundo plano (o setInterval da página é).
  // Cada batida redesenha o relógio e avisa o resto do app (evento `buda:tick`) para checar o fim do foco/pausa.
  urlWorker = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),500)'], { type: 'text/javascript' }))
  worker = new Worker(urlWorker)
  worker.onmessage = () => {
    const q = ler()
    if (!q) return fecharFlutuante()
    desenhar(c, q)
    window.dispatchEvent(new Event('buda:tick'))
  }
  // Pausar/continuar na janela do sistema pausa o relógio do estudo, não o vídeo (que segue tocando para o desenho continuar).
  const ms = navigator.mediaSession
  if (ms && alternarRelogio) {
    try {
      ms.metadata = new MediaMetadata({ title: 'Modo foco' })
      ms.setActionHandler('pause', alternarRelogio)
      ms.setActionHandler('play', alternarRelogio)
    } catch {
      /* navegador sem esses botões */
    }
  }
  const mantem = () => void v.play().catch(() => {})
  v.addEventListener('pause', mantem)
  limpar = () => {
    v.removeEventListener('pause', mantem)
    try {
      ms?.setActionHandler('pause', null)
      ms?.setActionHandler('play', null)
    } catch {
      /* ok */
    }
  }
  try {
    await v.play()
    await v.requestPictureInPicture()
  } catch (e) {
    fecharFlutuante()
    throw e
  }
  v.addEventListener('leavepictureinpicture', fecharFlutuante, { once: true })
  avisar()
}
