FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY services/riesgo-net/src/Riesgo.Api/Riesgo.Api.csproj Riesgo.Api/
RUN dotnet restore Riesgo.Api/Riesgo.Api.csproj
COPY services/riesgo-net/src/Riesgo.Api/ Riesgo.Api/
RUN dotnet publish Riesgo.Api/Riesgo.Api.csproj -c Release --no-restore -o /salida -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:8.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build --chown=app:app /salida/ ./
USER app
ENV ASPNETCORE_ENVIRONMENT=Production
EXPOSE 5001
ENTRYPOINT ["dotnet", "Riesgo.Api.dll"]
