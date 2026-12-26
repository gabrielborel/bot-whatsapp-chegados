#!/usr/bin/env bash
# Instala o bot como serviço do systemd: liga com a máquina e volta sozinho se cair.
# Rode na pasta do projeto, com o seu usuário (não como root): bash deploy/instalar.sh
set -euo pipefail
cd "$(dirname "$0")/.."

[ "$(id -u)" -ne 0 ] || { echo "Rode com o seu usuário, sem sudo. Ele pede a senha quando precisar."; exit 1; }
command -v node >/dev/null || { echo "Instale o Node 22.13 ou mais novo antes."; exit 1; }
node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)' ||
  { echo "O Node daqui é $(node -v). Precisa do 22.13 ou mais novo."; exit 1; }
[ -f .env ] || { echo "Falta o arquivo .env. Copie o .env.example e preencha."; exit 1; }
[ -f auth/creds.json ] || { echo "Falta parear: rode 'npm run dev', conecte o WhatsApp, pare com Ctrl+C e tente de novo."; exit 1; }

npm ci
npm run build

unit=$(mktemp)
trap 'rm -f "$unit"' EXIT
cat > "$unit" <<UNIT
[Unit]
Description=Bot de WhatsApp
Wants=network-online.target
After=network-online.target
# Sem limite de tentativas: se a internet cair por horas, ele continua tentando.
StartLimitIntervalSec=0

[Service]
User=$(id -un)
WorkingDirectory=$PWD
ExecStart=$(command -v node) --disable-warning=ExperimentalWarning dist/index.js
Restart=always
RestartSec=30
# 2: o WhatsApp encerrou a sessão. Tentar de novo sem parar só pioraria.
RestartPreventExitStatus=2
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT

if [ "${1:-}" = "--mostrar" ]; then cat "$unit"; exit 0; fi
sudo install -m 644 "$unit" /etc/systemd/system/whatsapp-bot.service
sudo systemctl daemon-reload
sudo systemctl enable whatsapp-bot
sudo systemctl restart whatsapp-bot
echo "✅ Instalado. Para ver o que ele está fazendo: journalctl -u whatsapp-bot -f"
