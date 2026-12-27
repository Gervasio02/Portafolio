#!/usr/bin/env bash
# Vuelve a poner en Azure la imagen de una versión ya publicada, sin compilar ni probar de nuevo.
# Lo usa el flujo «Modernizador» con el dato volver_a. Requiere VERSION (commit completo) y REGISTRY_SERVER.
set -euo pipefail

if ! [[ "${VERSION:-}" =~ ^[0-9a-f]{40}$ ]]; then
  echo "La versión debe ser el commit completo, de 40 caracteres." >&2
  exit 1
fi
app=(--name modernizador-gervasio-std --resource-group "${AZURE_RESOURCE_GROUP:-rg-portafolio-gervasio}" --only-show-errors)
imagen="${REGISTRY_SERVER:?}/modernizador:${VERSION}"

az config set extension.use_dynamic_install=yes_without_prompt --only-show-errors >/dev/null
az containerapp update "${app[@]}" --image "$imagen" \
  --revision-suffix "${VERSION:0:7}-${GITHUB_RUN_ID:-$(date +%s)}" >/dev/null

# La dirección sigue respondiendo con la versión anterior mientras la pedida no esté lista.
for _ in {1..30}; do
  estado=$(az containerapp show "${app[@]}" -o tsv --query \
    "join(' ', [properties.latestRevisionName, properties.latestReadyRevisionName || '-', properties.template.containers[0].image, properties.configuration.ingress.fqdn])")
  read -r ultima lista puesta direccion <<<"$estado"
  if [[ "$ultima" == "$lista" && "$puesta" == "$imagen" ]] \
    && curl --fail --silent --show-error --max-time 10 "https://${direccion}/health" >/dev/null; then
    echo "Versión ${VERSION:0:7} en línea: https://${direccion}" | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
    exit 0
  fi
  sleep 10
done
echo "La versión ${VERSION:0:7} no respondió en cinco minutos." >&2
exit 1
