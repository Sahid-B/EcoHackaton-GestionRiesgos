FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src
COPY services/usuarios-net/src/Usuarios.Api/Usuarios.Api.csproj Usuarios.Api/
RUN dotnet restore Usuarios.Api/Usuarios.Api.csproj
COPY services/usuarios-net/src/Usuarios.Api/ Usuarios.Api/
RUN dotnet publish Usuarios.Api/Usuarios.Api.csproj -c Release --no-restore -o /salida -p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:8.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build --chown=app:app /salida/ ./
USER app
ENV ASPNETCORE_ENVIRONMENT=Production
EXPOSE 5002
ENTRYPOINT ["dotnet", "Usuarios.Api.dll"]
