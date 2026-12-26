#!/bin/sh
# Make sure the bundled nginx has a TLS certificate to start with.
# The real one is the Cloudflare Origin Certificate for artrestos.am +
# *.artrestos.am, saved as certs/origin.pem + certs/origin.key (see
# docs/artrestos-domain.md). If it isn't there yet, create a self-signed
# placeholder (works with Cloudflare SSL mode "Full", not "Full (strict)").
set -eu
cd "$(dirname "$0")/.."
mkdir -p certs
if [ -s certs/origin.pem ] && [ -s certs/origin.key ]; then
  echo "ensure-cert: certs/origin.pem present"
  exit 0
fi
echo "ensure-cert: certs/origin.pem missing -> creating a self-signed placeholder"
if command -v openssl >/dev/null 2>&1; then
  openssl req -x509 -nodes -newkey rsa:2048 -days 3650 \
    -subj "/CN=artrestos.am" -keyout certs/origin.key -out certs/origin.pem
else
  # No openssl on the host: generate it inside the nginx image instead.
  docker run --rm -v "$PWD/certs:/certs" nginx:1.27-alpine sh -c \
    'apk add --no-cache openssl >/dev/null && openssl req -x509 -nodes -newkey rsa:2048 -days 3650 -subj /CN=artrestos.am -keyout /certs/origin.key -out /certs/origin.pem'
fi
chmod 600 certs/origin.key 2>/dev/null || true
echo "ensure-cert: placeholder ready"
