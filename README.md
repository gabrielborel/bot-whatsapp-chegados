# whatsapp-bot

Bot de zoeira para grupos de WhatsApp. Por enquanto ele conecta e responde a `!ping` e `!menu`.

> **Use um chip secundário.** O bot usa a [Baileys](https://github.com/WhiskeySockets/Baileys), que não é oficial e viola os termos do WhatsApp. O número pode ser banido.

## Rodar

Precisa de Node 20 ou mais novo.

```bash
npm install
```

```bash
npm run dev
```

Na primeira vez aparece um QR code. No celular do bot, abra WhatsApp > Aparelhos conectados > Conectar aparelho e escaneie. Depois coloque o número do bot em um grupo e mande `!ping`.

Para parear com código em vez de QR, copie `.env.example` para `.env` e preencha `PHONE_NUMBER`. Se o código não for aceito, tente o número sem o nono dígito ou volte para o QR.

A sessão fica em `auth/`, então não precisa parear de novo ao reiniciar. **Não compartilhe essa pasta:** quem tiver ela entra no WhatsApp do bot.

`npm run dev` reinicia a cada arquivo salvo. Para deixar rodando, use `npm run build` e `npm start`.

## Criar um comando

1. Crie `src/commands/nome.ts` exportando um `Command` (veja `ping.ts`).
2. Adicione na lista de `src/commands/index.ts`.

O `!menu` atualiza sozinho.

## Se der problema

- Só testar com o próprio número do bot: preencha `OWNER_NUMBER` com esse número. Sem isso, ele ignora o que ele mesmo manda.
- Não respondeu ao segundo comando: cada pessoa espera 3 segundos entre um comando e outro.
- Ver os logs da Baileys: rode com `LOG_LEVEL=debug`.

## Próximas fases

1. Economia: `!daily`, `!saldo`, `!pix`, `!ricos` (SQLite)
2. Cassino: `!coinflip`, `!roleta`, `!aviator` (só moeda de mentira)
3. Zoeira: `!rank`, `!quanto`
4. Hospedagem 24/7
