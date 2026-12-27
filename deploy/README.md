# Deixar o bot ligado 24 horas

O bot precisa de uma máquina **sempre ligada**, com **disco que não é apagado**: a sessão do WhatsApp fica em `auth/` e os dados em `data/`. Por isso, hospedagens que dormem ou apagam os arquivos a cada atualização não servem.

## Onde rodar

| Opção | Bom | Ruim |
|---|---|---|
| Computador velho ou Raspberry Pi em casa | Grátis, e o acesso sai da sua internet | Para se faltar luz ou internet |
| **[Fly.io](FLY.md)** (recomendado) | Cabe no plano grátis, e o passo a passo está pronto | Pede cartão. Passou de US$ 5 no mês, cobra tudo |
| Oracle Always Free, máquina E2.1.Micro | Grátis, com 1 GB de memória | Costuma pedir cartão, pode faltar vaga, e máquina pouco usada pode ser desligada |
| Servidor pago simples | Menos surpresa | Custa todo mês |

Para o Fly.io, siga o [FLY.md](FLY.md). As instruções abaixo servem para qualquer Linux com systemd (Ubuntu, Debian, Raspberry Pi OS). Separe pelo menos 1 GB de memória, por causa das figurinhas de vídeo.

## Instalar

Precisa de [Node 22.13 ou mais novo](https://nodejs.org/pt/download) e do git.

1. Baixe o projeto e entre na pasta:

   ```bash
   git clone https://github.com/gabrielborel/bot-whatsapp-chegados.git
   ```

   ```bash
   cd bot-whatsapp-chegados
   ```

2. Crie o `.env` e preencha. Para parear sem QR code, ponha o número do bot em `PHONE_NUMBER`:

   ```bash
   cp .env.example .env
   ```

   ```bash
   nano .env
   ```

3. Instale e pareie. Quando aparecer "Conectado", pare com Ctrl+C:

   ```bash
   npm ci
   ```

   ```bash
   npm run dev
   ```

4. Transforme em serviço:

   ```bash
   bash deploy/instalar.sh
   ```

Nunca rode a mesma sessão em dois lugares. Se vai mudar do seu computador para o servidor, pare o bot no computador antes.

## No dia a dia

Ver o que ele está fazendo:

```bash
journalctl -u whatsapp-bot -f
```

Atualizar:

```bash
bash deploy/atualizar.sh
```

Parar:

```bash
sudo systemctl stop whatsapp-bot
```

## Se o WhatsApp encerrar a sessão

O serviço para e não tenta de novo, para não piorar. Veja o motivo no `journalctl`. A sessão antiga já saiu do caminho, então é só ligar e parear outra vez. Com `PHONE_NUMBER` no `.env`, o código aparece no `journalctl`:

```bash
sudo systemctl start whatsapp-bot
```

## Backup

Todo dia o bot copia o banco para `data/backups/` e guarda as 7 últimas cópias. Elas ficam na mesma máquina, então de vez em quando leve uma para outro lugar. Rode no seu computador, trocando `usuario@servidor`:

```bash
scp -r usuario@servidor:bot-whatsapp-chegados/data/backups .
```

Para voltar uma cópia, pare o serviço, apague `data/bot.db`, copie o arquivo escolhido para `data/bot.db` e ligue de novo.

A pasta `auth/` dá acesso ao WhatsApp do bot. Não mande para ninguém nem ponha no GitHub.
