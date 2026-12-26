#!/usr/bin/env bash
# Baixa a versão nova e reinicia o serviço: bash deploy/atualizar.sh
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
npm ci
npm run build
sudo systemctl restart whatsapp-bot
echo "✅ Atualizado."
