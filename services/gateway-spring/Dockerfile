FROM maven:3.9-eclipse-temurin-21 AS build
ENV MAVEN_OPTS="-Xmx512m -XX:MaxMetaspaceSize=256m"
WORKDIR /build
COPY services/gateway-spring/pom.xml pom.xml
COPY services/gateway-spring/src src
RUN --mount=type=cache,target=/root/.m2 mvn -B -DskipTests package

FROM eclipse-temurin:21-jre
RUN apt-get update \
 && apt-get install -y --no-install-recommends curl \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /build/target/gateway-spring-1.0.0.jar /app/gateway.jar
RUN useradd --system --uid 10002 --create-home gateway && chown -R gateway:gateway /app
USER gateway
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60 -XX:ActiveProcessorCount=2"
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/gateway.jar"]
