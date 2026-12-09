using System.Collections.Concurrent;

namespace Usuarios.Api;

/// <summary>
/// Freno a fuerza bruta en el login: tras <see cref="Maximo"/> fallos seguidos de un correo,
/// se bloquea durante <see cref="Ventana"/> (429 demasiadas_peticiones).
/// </summary>
// shortcut: en memoria y por instancia; pasar a Redis si usuarios-net corre con más de una réplica.
public sealed class Intentos(TimeProvider reloj)
{
    public const int Maximo = 5;
    public static readonly TimeSpan Ventana = TimeSpan.FromMinutes(15);

    private readonly ConcurrentDictionary<string, (int Fallos, DateTimeOffset Desde)> _fallos = new();

    public bool Bloqueado(string correo) =>
        _fallos.TryGetValue(correo, out var f) && f.Fallos >= Maximo && reloj.GetUtcNow() - f.Desde < Ventana;

    public void Fallo(string correo)
    {
        var ahora = reloj.GetUtcNow();
        _fallos.AddOrUpdate(correo, (1, ahora),
            (_, f) => ahora - f.Desde >= Ventana ? (1, ahora) : (f.Fallos + 1, f.Desde));
    }

    public void Exito(string correo) => _fallos.TryRemove(correo, out _);
}
