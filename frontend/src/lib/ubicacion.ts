/** Primero usa ubicación de red (más compatible con PC); reintenta con GPS. */
export async function obtenerUbicacion(): Promise<GeolocationCoordinates> {
  if (!navigator.geolocation || !window.isSecureContext)
    throw new Error('La ubicación requiere HTTPS o localhost. Elige una ciudad o escribe las coordenadas.')

  const pedir = (enableHighAccuracy: boolean) => new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy,
      timeout: enableHighAccuracy ? 15_000 : 10_000,
      maximumAge: 60_000,
    })
  })

  try {
    let posicion: GeolocationPosition
    try {
      posicion = await pedir(false)
    } catch (fallo) {
      if ((fallo as GeolocationPositionError).code === 1) throw fallo
      posicion = await pedir(true)
    }
    return posicion.coords
  } catch (fallo) {
    const codigo = (fallo as GeolocationPositionError).code
    if (codigo === 1)
      throw new Error('El navegador bloqueó la ubicación. Permítela en los ajustes del sitio o elige una ciudad para continuar.')
    if (codigo === 3)
      throw new Error('La ubicación tardó demasiado. Puedes reintentarlo, elegir una ciudad o introducir coordenadas.')
    throw new Error('Este dispositivo no pudo determinar tu ubicación. Elige una ciudad o introduce coordenadas para consultar.')
  }
}
