package ec.alertabarrio.reportes.servicio;

import ec.alertabarrio.reportes.dominio.Ciudad;
import ec.alertabarrio.reportes.dominio.EstadoReporte;
import ec.alertabarrio.reportes.dominio.TipoRiesgo;
import ec.alertabarrio.reportes.web.CodigoError;
import ec.alertabarrio.reportes.web.ErrorApi;
import java.time.Instant;
import java.time.format.DateTimeParseException;

/**
 * Validacion de datos de entrada con los codigos de error del contrato
 * (docs/api.md §4.1):
 *
 * <ul>
 *   <li>enum desconocido o valor fuera de rango -> 422 `valor_no_aceptable`;</li>
 *   <li>coordenada fuera de las cinco ciudades -> 422 `fuera_de_cobertura`;</li>
 *   <li>campo ausente o mal formado -> 400 `solicitud_invalida`.</li>
 * </ul>
 */
public final class ValidadorDatos {

    /** Rectangulo de cobertura del proyecto (docs/convenciones.md §1). */
    public static final double LAT_MINIMA = -5.2;
    public static final double LAT_MAXIMA = 1.5;
    public static final double LON_MINIMA = -81.2;
    public static final double LON_MAXIMA = -75.0;

    public static final int DESCRIPCION_MAXIMA = 500;

    private ValidadorDatos() { }

    public static Ciudad ciudadObligatoria(String valor) {
        if (valor == null || valor.isBlank()) {
            throw new ErrorApi(CodigoError.SOLICITUD_INVALIDA, "Falta el campo obligatorio ciudad.")
                .conCampo("ciudad", "Es obligatorio.");
        }
        Ciudad ciudad = Ciudad.desdeSlug(valor.trim());
        if (ciudad == null) {
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE,
                "La ciudad no es una de las cinco del proyecto.")
                .conCampo("ciudad", "Valores admitidos: " + Ciudad.valoresLegibles() + ".");
        }
        return ciudad;
    }

    public static TipoRiesgo tipoRiesgoObligatorio(String valor) {
        if (valor == null || valor.isBlank()) {
            throw new ErrorApi(CodigoError.SOLICITUD_INVALIDA, "Falta el campo obligatorio tipo_riesgo.")
                .conCampo("tipo_riesgo", "Es obligatorio.");
        }
        TipoRiesgo tipo = TipoRiesgo.desdeSlug(valor.trim());
        if (tipo == null) {
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE, "El tipo de riesgo no es valido.")
                .conCampo("tipo_riesgo", "Valores admitidos: " + TipoRiesgo.valoresLegibles() + ".");
        }
        return tipo;
    }

    /** Opcional: null si no se envia. */
    public static Ciudad ciudadOpcional(String valor) {
        if (valor == null || valor.isBlank()) return null;
        return ciudadObligatoria(valor);
    }

    public static TipoRiesgo tipoRiesgoOpcional(String valor) {
        if (valor == null || valor.isBlank()) return null;
        return tipoRiesgoObligatorio(valor);
    }

    public static EstadoReporte estadoOpcional(String valor) {
        if (valor == null || valor.isBlank()) return null;
        EstadoReporte estado = EstadoReporte.desdeSlug(valor.trim());
        if (estado == null) {
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE, "El estado no es valido.")
                .conCampo("estado", "Valores admitidos: " + EstadoReporte.valoresLegibles() + ".");
        }
        return estado;
    }

    /** Valida rango geografico global y luego la cobertura del proyecto. */
    public static void coordenadas(Double lat, Double lon) {
        if (lat == null) {
            throw new ErrorApi(CodigoError.SOLICITUD_INVALIDA, "Falta el campo obligatorio lat.")
                .conCampo("lat", "Es obligatorio.");
        }
        if (lon == null) {
            throw new ErrorApi(CodigoError.SOLICITUD_INVALIDA, "Falta el campo obligatorio lon.")
                .conCampo("lon", "Es obligatorio.");
        }
        if (lat.isNaN() || lon.isNaN() || lat.isInfinite() || lon.isInfinite()) {
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE, "Las coordenadas no son numeros validos.")
                .conCampo("lat", "Debe ser un numero en grados decimales.");
        }
        if (lat < -90 || lat > 90) {
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE, "La latitud esta fuera de [-90, 90].")
                .conCampo("lat", "Debe estar entre -90 y 90 grados.");
        }
        if (lon < -180 || lon > 180) {
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE, "La longitud esta fuera de [-180, 180].")
                .conCampo("lon", "Debe estar entre -180 y 180 grados.");
        }
        if (lat < LAT_MINIMA || lat > LAT_MAXIMA || lon < LON_MINIMA || lon > LON_MAXIMA) {
            throw new ErrorApi(CodigoError.FUERA_DE_COBERTURA,
                "La ubicacion esta fuera de las ciudades que cubre AlertaBarrio EC.")
                .conCampo("lat", "Debe estar entre " + LAT_MINIMA + " y " + LAT_MAXIMA + ".")
                .conCampo("lon", "Debe estar entre " + LON_MINIMA + " y " + LON_MAXIMA + ".");
        }
    }

    /** Devuelve null cuando no se envia o viene en blanco (nunca cadena vacia). */
    public static String descripcionOpcional(String valor) {
        if (valor == null) return null;
        String limpio = valor.strip();
        if (limpio.isEmpty()) return null;
        if (limpio.length() > DESCRIPCION_MAXIMA) {
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE,
                "La descripcion supera los " + DESCRIPCION_MAXIMA + " caracteres.")
                .conCampo("descripcion", "Maximo " + DESCRIPCION_MAXIMA + " caracteres.");
        }
        return limpio;
    }

    public static Instant fechaDesdeOpcional(String valor) {
        if (valor == null || valor.isBlank()) return null;
        try {
            return Instant.parse(valor.trim());
        } catch (DateTimeParseException e) {
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE,
                "El parametro desde no es una fecha ISO-8601 en UTC.")
                .conCampo("desde", "Formato esperado 2026-12-08T00:00:00.000Z.");
        }
    }

    public static int pagina(Integer valor) {
        int pagina = valor == null ? 1 : valor;
        if (pagina < 1) {
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE, "La pagina minima es 1.")
                .conCampo("pagina", "Debe ser mayor o igual a 1.");
        }
        return pagina;
    }

    public static int porPagina(Integer valor) {
        int porPagina = valor == null ? 20 : valor;
        if (porPagina < 1 || porPagina > 100) {
            throw new ErrorApi(CodigoError.VALOR_NO_ACEPTABLE,
                "por_pagina debe estar entre 1 y 100.")
                .conCampo("por_pagina", "Debe estar entre 1 y 100.");
        }
        return porPagina;
    }

    public static String uuidRuta(String valor, String campo) {
        if (valor == null || valor.isBlank()) {
            throw new ErrorApi(CodigoError.SOLICITUD_INVALIDA, "Falta " + campo + ".")
                .conCampo(campo, "Es obligatorio.");
        }
        try {
            return java.util.UUID.fromString(valor.trim()).toString();
        } catch (IllegalArgumentException e) {
            // Un identificador mal formado no puede existir: es un 404 y no un
            // 400, para no distinguir entre "no existe" y "formato raro".
            throw new ErrorApi(CodigoError.NO_ENCONTRADO,
                "No existe un reporte con ese identificador.");
        }
    }
}
