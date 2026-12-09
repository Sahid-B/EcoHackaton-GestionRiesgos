using Npgsql;

namespace Usuarios.Api;

public sealed record Usuario(Guid UsuarioId, string Correo, string PasswordHash, string Nombre, string Ciudad, string Rol, DateTime CreadoEn);

/// <summary>Acceso a la tabla de db/01_esquema.sql.</summary>
public sealed class RepositorioUsuarios(NpgsqlDataSource datos)
{
    private const string Columnas = "usuario_id, correo, password_hash, nombre, ciudad, rol, creado_en";

    /// <returns>El usuario creado, o null si el correo ya existe.</returns>
    public async Task<Usuario?> CrearAsync(string correo, string hash, string nombre, string ciudad, CancellationToken ct)
    {
        await using var cmd = datos.CreateCommand(
            $"""
            INSERT INTO usuarios (correo, password_hash, nombre, ciudad, rol)
            VALUES ($1, $2, $3, $4, 'ciudadano')
            ON CONFLICT (correo) DO NOTHING
            RETURNING {Columnas}
            """);
        cmd.Parameters.AddWithValue(correo);
        cmd.Parameters.AddWithValue(hash);
        cmd.Parameters.AddWithValue(nombre);
        cmd.Parameters.AddWithValue(ciudad);
        return await LeerUnoAsync(cmd, ct);
    }

    public async Task<Usuario?> BuscarPorCorreoAsync(string correo, CancellationToken ct)
    {
        await using var cmd = datos.CreateCommand($"SELECT {Columnas} FROM usuarios WHERE correo = $1");
        cmd.Parameters.AddWithValue(correo);
        return await LeerUnoAsync(cmd, ct);
    }

    private static async Task<Usuario?> LeerUnoAsync(NpgsqlCommand cmd, CancellationToken ct)
    {
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;
        return new Usuario(r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5), r.GetDateTime(6));
    }
}
