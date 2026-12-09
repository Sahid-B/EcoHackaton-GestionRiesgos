using RabbitMQ.Client;
using RabbitMQ.Client.Events;

namespace Riesgo.Api;

/// <summary>Publica en el exchange topic con las propiedades AMQP de docs/eventos.md §1 y espera la confirmación.</summary>
public sealed class Publicador : IDisposable
{
    private readonly IModel _canal;
    private readonly string _exchange;
    private readonly object _candado = new(); // IModel no es seguro entre hilos
    private volatile bool _devuelto;

    public Publicador(IConnection conexion, string exchange)
    {
        _exchange = exchange;
        _canal = conexion.CreateModel();
        _canal.ConfirmSelect();
        _canal.BasicReturn += (_, _) => _devuelto = true; // mandatory: sin cola enlazada, el mensaje vuelve
    }

    /// <summary>Lanza si RabbitMQ no confirma o no hay cola que reciba el mensaje.</summary>
    public void Publicar(string routingKey, string tipo, Guid eventoId, DateTime ocurridoEn, byte[] cuerpo)
    {
        lock (_candado)
        {
            var p = _canal.CreateBasicProperties();
            p.ContentType = "application/json";
            p.ContentEncoding = "utf-8";
            p.DeliveryMode = 2;
            p.MessageId = eventoId.ToString();
            p.Timestamp = new AmqpTimestamp(new DateTimeOffset(ocurridoEn).ToUnixTimeSeconds());
            p.Type = tipo;
            p.AppId = "riesgo-net";

            _devuelto = false;
            _canal.BasicPublish(_exchange, routingKey, mandatory: true, p, cuerpo);
            _canal.WaitForConfirmsOrDie(TimeSpan.FromSeconds(5));
            if (_devuelto) throw new InvalidOperationException($"Ninguna cola recibió {tipo} ({routingKey}).");
        }
    }

    public void Dispose() => _canal.Dispose();
}

/// <summary>Consume lluvia_extrema y reporte_confirmado con ack manual (docs/eventos.md §2, reglas 1–5).</summary>
public sealed class Consumidor(IConnection conexion, ServicioRecalculo servicio, ILogger<Consumidor> log, string exchange)
    : BackgroundService
{
    private static readonly (string Cola, string Tipo)[] Colas =
    [
        ("riesgo.lluvia_extrema", "lluvia_extrema"),
        ("riesgo.reporte_confirmado", "reporte_confirmado"),
    ];

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var canal = conexion.CreateModel();
        canal.BasicQos(0, 10, false);

        // Misma declaración que infra/rabbitmq/bootstrap.py: idempotente si ya existe.
        canal.ExchangeDeclare(exchange, ExchangeType.Topic, durable: true, autoDelete: false);
        canal.ExchangeDeclare(exchange + ".dlx", ExchangeType.Topic, durable: true, autoDelete: false);
        foreach (var (cola, tipo) in Colas)
        {
            canal.QueueDeclare(cola, durable: true, exclusive: false, autoDelete: false, new Dictionary<string, object>
            {
                ["x-dead-letter-exchange"] = exchange + ".dlx",
                ["x-dead-letter-routing-key"] = "dlq." + cola,
                ["x-message-ttl"] = 3_600_000,
            });
            canal.QueueBind(cola, exchange, cola);

            var consumidor = new AsyncEventingBasicConsumer(canal);
            consumidor.Received += async (_, m) =>
            {
                try
                {
                    var ev = Eventos.Leer(m.Body.Span, tipo);
                    await servicio.ProcesarAsync(ev, ct);
                    canal.BasicAck(m.DeliveryTag, multiple: false);
                }
                catch (Exception e)
                {
                    // requeue=false: el mensaje va a la DLQ en vez de entrar en bucle.
                    log.LogError(e, "Evento rechazado de {Cola} (message_id {Id}); va a la DLQ", cola, m.BasicProperties.MessageId);
                    canal.BasicNack(m.DeliveryTag, multiple: false, requeue: false);
                }
            };
            canal.BasicConsume(cola, autoAck: false, consumidor);
            log.LogInformation("Escuchando {Cola}", cola);
        }

        try { await Task.Delay(Timeout.Infinite, ct); }
        catch (OperationCanceledException) { }
    }
}

/// <summary>Cada 15 min recalcula todas las zonas, para que bajen cuando la lluvia o los reportes caducan.</summary>
public sealed class RecalculoProgramado(ServicioRecalculo servicio, ILogger<RecalculoProgramado> log) : BackgroundService
{
    public static readonly TimeSpan Intervalo = TimeSpan.FromMinutes(15);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var reloj = new PeriodicTimer(Intervalo);
        while (await reloj.WaitForNextTickAsync(ct))
        {
            try { await servicio.RecalcularTodoAsync(ct); }
            catch (Exception e) when (!ct.IsCancellationRequested) { log.LogError(e, "Falló el recálculo programado"); }
        }
    }
}
