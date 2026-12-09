# proto/ — Contratos gRPC

| Archivo | Servicio gRPC | Servidor | Cliente |
|---|---|---|---|
| [`ia.proto`](ia.proto) | `ia.v1.ClasificadorFotos` | `ia-python` (Python, `:50051`) | `reportes-spring` (Java) |

El paquete es `ia.v1`. Al cambiar el contrato de forma incompatible se crea
`ia/v2`, no se reescribe `v1`: así ningún servicio se rompe a mitad del hackatón.

## Generar el cliente Java (reportes-spring)

Con Maven y el plugin `protobuf-maven-plugin`. En `services/reportes-spring/pom.xml`:

```xml
<dependencies>
  <dependency><groupId>io.grpc</groupId><artifactId>grpc-netty-shaded</artifactId><version>1.68.1</version></dependency>
  <dependency><groupId>io.grpc</groupId><artifactId>grpc-protobuf</artifactId><version>1.68.1</version></dependency>
  <dependency><groupId>io.grpc</groupId><artifactId>grpc-stub</artifactId><version>1.68.1</version></dependency>
  <dependency><groupId>javax.annotation</groupId><artifactId>javax.annotation-api</artifactId><version>1.3.2</version></dependency>
</dependencies>

<build>
  <extensions>
    <extension>
      <groupId>kr.motd.maven</groupId><artifactId>os-maven-plugin</artifactId><version>1.7.1</version>
    </extension>
  </extensions>
  <plugins>
    <plugin>
      <groupId>org.xolstice.maven.plugins</groupId>
      <artifactId>protobuf-maven-plugin</artifactId>
      <version>0.6.1</version>
      <configuration>
        <!-- Los .proto viven en la raíz del repositorio, no dentro del servicio -->
        <protoSourceRoot>${project.basedir}/../../proto</protoSourceRoot>
        <protocArtifact>com.google.protobuf:protoc:3.25.5:exe:${os.detected.classifier}</protocArtifact>
        <pluginId>grpc-java</pluginId>
        <pluginArtifact>io.grpc:protoc-gen-grpc-java:1.68.1:exe:${os.detected.classifier}</pluginArtifact>
      </configuration>
      <executions>
        <execution>
          <goals><goal>compile</goal><goal>compile-custom</goal></goals>
        </execution>
      </executions>
    </plugin>
  </plugins>
</build>
```

Luego:

```bash
cd services/reportes-spring
mvn -B generate-sources     # deja las clases en target/generated-sources/protobuf
```

Las clases generadas quedan en el paquete `ec.alertabarrio.ia.v1`
(definido por `option java_package`) y **no se versionan**: las ignora `.gitignore`.

## Generar el stub de Python (ia-python)

Desde `services/ia-python`, con el entorno virtual activado:

```bash
python -m pip install grpcio==1.86.0 grpcio-tools==1.86.0
python -m grpc_tools.protoc -I ../../proto --python_out=. --grpc_python_out=. --pyi_out=. ../../proto/ia.proto
```

Crea `ia_pb2.py`, `ia_pb2_grpc.py` e `ia_pb2.pyi` en la raíz del servicio
(ignorados por Git). Arranca el servicio desde esa carpeta para que los
imports de `ia_pb2_grpc` encuentren `ia_pb2`. Usa la misma versión de grpcio
en ejecución que la usada para generar los stubs; no edites los generados.
Añade la generación al build del servicio cuando se implemente IA-001.

## Probar el servicio sin cliente
```bash
# Listar métodos y llamar al servidor de IA
grpcurl -plaintext localhost:50051 describe ia.v1.ClasificadorFotos
```
Requiere reflexión gRPC habilitada en el servidor
de Python (`grpc_reflection`); es opcional pero muy útil para QA-001.
