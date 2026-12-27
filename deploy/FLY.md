# Rodar no Fly.io

O [plano grátis](https://docs.fly.io/about/free-plan) dá US$ 5 de uso por mês, sem prazo para acabar, e pede cartão. Com a configuração daqui, o bot gasta cerca de **US$ 3,84 por mês**: US$ 3,69 da máquina e US$ 0,15 do disco (preços de dezembro de 2026).

> **Cuidado:** se passar de US$ 5, o Fly cobra **o mês inteiro**, não só o que passou. Use essa conta só para o bot, não mude a região nem a memória, e confira o gasto na página **Billing** nos primeiros dias.

## Antes de começar

- Teste o bot no seu computador. Achar problema lá é bem mais fácil.
- Tenha em mãos o número do bot e o ID do grupo (aparece no terminal quando alguém usa um comando em um grupo que não está liberado).
- **Desligue o bot no computador.** A mesma sessão em dois lugares cai.

Os dados do computador não vão junto: no servidor, todo mundo começa do zero.

## Instalar

Rode tudo na pasta do projeto. Troque `meu-bot` por um nome só seu: ele precisa ser único no Fly inteiro.

1. Instale o programa do Fly (no Mac, com [Homebrew](https://brew.sh)):

   ```bash
   brew install flyctl
   ```

2. Crie a conta e ponha o cartão no site que abrir:

   ```bash
   fly auth signup
   ```

3. Crie o app:

   ```bash
   fly apps create meu-bot
   ```

4. Guarde a configuração. O número vai só com dígitos, com 55 e DDD. Mais de um grupo vai separado por vírgula:

   ```bash
   fly secrets set -a meu-bot PHONE_NUMBER=5511999998888 ALLOWED_CHATS=123456789@g.us
   ```

5. Suba o bot. O `--ha=false` é **obrigatório**: sem ele, o Fly cria duas máquinas, o que dobra o gasto e derruba a sessão:

   ```bash
   fly deploy -a meu-bot --ha=false
   ```

6. Veja o código de pareamento e digite no celular do bot, em **Aparelhos conectados > Conectar com número de telefone**:

   ```bash
   fly logs -a meu-bot
   ```

Quando aparecer "Conectado", está no ar.

## Conferir se ficou uma máquina só

```bash
fly status -a meu-bot
```

Se aparecerem duas, deixe uma:

```bash
fly scale count 1 -a meu-bot
```

## Atualizar

```bash
git pull
```

```bash
fly deploy -a meu-bot --ha=false
```

## Se o WhatsApp encerrar a sessão

A máquina para, em vez de ficar tentando. Para parear de novo, ligue e veja o código nos logs:

```bash
fly machine start -a meu-bot
```

```bash
fly logs -a meu-bot
```

## Backup

O bot guarda as 7 últimas cópias do banco. Para baixar todas em uma pasta nova `backups`:

```bash
fly ssh sftp get /data/backups backups --recursive -a meu-bot
```

## Desistir

Isto apaga o bot e **todos os dados dele**, e para o gasto:

```bash
fly apps destroy meu-bot
```
