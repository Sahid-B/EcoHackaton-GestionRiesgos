FROM mcr.microsoft.com/dotnet/sdk:8.0 AS compilar
WORKDIR /src
COPY services/riesgo-net/src/Riesgo.Api/ ./Riesgo.Api/
RUN dotnet publish Riesgo.Api/Riesgo.Api.csproj -c Release -o /publicado
FROM mcr.microsoft.com/dotnet/aspnet:8.0
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=compilar /publicado .
USER $APP_UID
EXPOSE 5001
ENTRYPOINT ["dotnet", "Riesgo.Api.dll"]
