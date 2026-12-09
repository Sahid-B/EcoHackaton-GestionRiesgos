# ─────────────────────────────────────────────────────────────────────
#  reportes-spring — BACK-002
#  El contexto de build es la RAIZ del repositorio, porque el cliente
#  gRPC se genera desde proto/ia.proto (contrato compartido):
#    docker compose build reportes-spring
#    docker build -f services/reportes-spring/Dockerfile .
# ─────────────────────────────────────────────────────────────────────
FROM maven:3.9-eclipse-temurin-21 AS build
ENV MAVEN_OPTS="-Xmx512m -XX:MaxMetaspaceSize=256m"
WORKDIR /build

# Primero el pom: la capa de dependencias se reutiliza si solo cambia el codigo.
COPY services/reportes-spring/pom.xml services/reportes-spring/pom.xml
WORKDIR /build/services/reportes-spring
RUN mvn -B -q dependency:go-offline

# proto/ se copia en la misma ruta relativa que espera protoSourceRoot
# (../../proto): nada se versiona, protoc genera las clases aqui.
WORKDIR /build
COPY proto proto
COPY services/reportes-spring/src services/reportes-spring/src
WORKDIR /build/services/reportes-spring
# Las pruebas ya se ejecutan con `mvn verify` fuera de la imagen; aqui solo
# se empaqueta (las reales necesitarian Mongo y RabbitMQ durante el build).
RUN mvn -B -DskipTests package

# ─────────────────────────────────────────────────────────────────────
FROM eclipse-temurin:21-jre
# curl solo para el healthcheck de Compose contra GET /salud.
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /build/services/reportes-spring/target/reportes-spring-*.jar /app/reportes.jar

# Usuario sin privilegios; la carpeta de fotos es un volumen persistente.
RUN useradd --system --uid 10001 --create-home --home-dir /home/reportes reportes \
 && mkdir -p /app/fotos \
 && chown -R reportes:reportes /app
USER reportes

ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60 -XX:ActiveProcessorCount=2 -Djava.awt.headless=true"
EXPOSE 8081
ENTRYPOINT ["java", "-jar", "/app/reportes.jar"]
