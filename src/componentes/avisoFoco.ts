// Aviso do fim do foco como notificação do aparelho, para quando o relógio acaba com a tela
// apagada ou o app em segundo plano. Depende do navegador: ver o texto de ajuda em Foco.tsx.

export type SituacaoAviso = 'ligado' | 'pergunta' | 'bloqueado' | 'indisponivel'

export function situacaoDoAviso(): SituacaoAviso {
  if (typeof Notification === 'undefined') return 'indisponivel'
  if (Notification.permission === 'granted') return 'ligado'
  if (Notification.permission === 'denied') return 'bloqueado'
  return 'pergunta'
}

/** Pede a permissão (precisa ser chamado por um toque da pessoa). */
export async function pedirAviso(): Promise<SituacaoAviso> {
  if (typeof Notification === 'undefined') return 'indisponivel'
  if (Notification.permission === 'default') {
    try {
      await Notification.requestPermission()
    } catch {
      /* navegador antigo sem promessa: segue com o que ficou */
    }
  }
  return situacaoDoAviso()
}

/** Mostra a notificação. Pelo service worker, que é o único jeito no Chrome do Android e no iPhone instalado. */
export async function mostrarAviso(titulo: string, corpo: string): Promise<boolean> {
  if (situacaoDoAviso() !== 'ligado') return false
  const opcoes: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: corpo,
    icon: '/icone.svg',
    badge: '/icone.svg',
    tag: 'buda-foco',
    renotify: true,
    vibrate: [200, 100, 200, 100, 300],
  }
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration()
      if (reg) {
        await reg.showNotification(titulo, opcoes)
        return true
      }
    }
    new Notification(titulo, opcoes)
    return true
  } catch {
    return false
  }
}
