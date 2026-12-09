import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

interface EventoInstalacion extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function usePwa() {
  const [conectado, setConectado] = useState(navigator.onLine)
  const [instalada, setInstalada] = useState(
    window.matchMedia('(display-mode: standalone)').matches,
  )
  const [invitacion, setInvitacion] = useState<EventoInstalacion | null>(null)
  const [listaOffline, setListaOffline] = useState(false)
  const [errorOffline, setErrorOffline] = useState(false)
  const {
    needRefresh: [actualizacion, setActualizacion],
    updateServiceWorker,
  } = useRegisterSW({
    onOfflineReady() {
      setListaOffline(true)
    },
    onRegisterError() {
      setErrorOffline(true)
    },
  })

  useEffect(() => {
    let activa = true
    const red = () => setConectado(navigator.onLine)
    const invitacion = (evento: Event) => {
      evento.preventDefault()
      setInvitacion(evento as EventoInstalacion)
    }
    const instalada = () => {
      setInstalada(true)
      setInvitacion(null)
    }
    const modo = window.matchMedia('(display-mode: standalone)')
    const cambioModo = () => setInstalada(modo.matches)
    window.addEventListener('online', red)
    window.addEventListener('offline', red)
    window.addEventListener('beforeinstallprompt', invitacion)
    window.addEventListener('appinstalled', instalada)
    modo.addEventListener('change', cambioModo)
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready
        .then(() => {
          if (activa) setListaOffline(true)
        })
        .catch(() => {
          if (activa) setErrorOffline(true)
        })
    } else setErrorOffline(true)
    return () => {
      activa = false
      window.removeEventListener('online', red)
      window.removeEventListener('offline', red)
      window.removeEventListener('beforeinstallprompt', invitacion)
      window.removeEventListener('appinstalled', instalada)
      modo.removeEventListener('change', cambioModo)
    }
  }, [])

  async function instalar(): Promise<boolean> {
    if (!invitacion) return false
    try {
      await invitacion.prompt()
      await invitacion.userChoice
      setInvitacion(null)
      return true
    } catch {
      return false
    }
  }

  return {
    conectado,
    instalada,
    listaOffline,
    errorOffline,
    actualizacion,
    instalar,
    actualizar: () => updateServiceWorker(true),
    posponer: () => setActualizacion(false),
  }
}
