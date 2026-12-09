FROM mcr.microsoft.com/dotnet/sdk:8.0 AS compilar
WORKDIR /src
COPY services/usuarios-net/src/Usuarios.Api/ ./Usuarios.Api/
RUN dotnet publish Usuarios.Api/Usuarios.Api.csproj -c Release -o /publicado
FROM mcr.microsoft.com/dotnet/aspnet:8.0
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=compilar /publicado .
USER $APP_UID
EXPOSE 5002
ENTRYPOINT ["dotnet", "Usuarios.Api.dll"]
