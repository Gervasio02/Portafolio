# Solo empaqueta: `publicado/` trae la misma compilación que pasó las pruebas, con los DLL antiguos que se
# grabaron en .NET Framework. Compilar aquí de nuevo daría otros archivos. Cómo generarla: README.md.
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
# Con las cabeceras reenviadas se conoce la dirección real del visitante. Program.cs explica cómo se lee.
ENV ASPNETCORE_HTTP_PORTS=8080 \
    ASPNETCORE_FORWARDEDHEADERS_ENABLED=true \
    DOTNET_CLI_TELEMETRY_OPTOUT=1
COPY publicado/ .
COPY antiguo/COPYING antiguo/COPYING.LESSER licencias/
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Modernizador.Web.dll"]
