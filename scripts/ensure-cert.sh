#!/bin/sh
# Make sure the bundled nginx has a TLS certificate to start with.
# The real one is the Cloudflare Origin Certificate for artrestos.am +
# *.artrestos.am, saved as certs/origin.pem + certs/origin.key (see
# docs/artrestos-domain.md). If it isn't there yet, create a self-signed
# placeholder (works with Cloudflare SSL mode "Full", not "Full (strict)").
set -eu
cd "$(dirname "$0")/.."
mkdir -p certs
if [ ! -s certs/origin.pem ] || [ ! -s certs/origin.key ]; then
  echo "certs/origin.pem missing -> creating a self-signed placeholder"
  openssl req -x509 -nodes -newkey rsa:2048 -days 3650 \
    -subj "/CN=artrestos.am" \
    -keyout certs/origin.key -out certs/origin.pem >/dev/null 2>&1
fi
chmod 600 certs/origin.key
