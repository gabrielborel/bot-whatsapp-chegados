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

Na primeira vez aparece um QR code. No celular do bot, abra WhatsApp > Aparelhos conectados > Conectar aparelho e escaneie.

### Liberar um grupo

O bot começa travado: não responde em nenhuma conversa até você liberar.

1. Copie `.env.example` para `.env`.
2. Com o bot rodando, mande `!ping` no grupo. Ele não responde, mas mostra no terminal a linha `ALLOWED_CHATS=...` com o ID do grupo.
3. Cole essa linha no `.env` no lugar da que já existe, pare com Ctrl+C e rode de novo.

Para liberar todos os grupos e o privado, use `ALLOWED_CHATS=*`. Só faça isso com um chip do próprio bot.

Para parear com código em vez de QR, preencha `PHONE_NUMBER` no `.env`. Se o código não for aceito, tente o número sem o nono dígito ou volte para o QR.

A sessão fica em `auth/`, então não precisa parear de novo ao reiniciar. **Não compartilhe essa pasta:** quem tiver ela entra no WhatsApp do bot.

`npm run dev` reinicia a cada arquivo salvo. Para deixar rodando, use `npm run build` e `npm start`.

## Criar um comando

1. Crie `src/commands/nome.ts` exportando um `Command` (veja `ping.ts`).
2. Adicione na lista de `src/commands/index.ts`.

O `!menu` atualiza sozinho.

## Se der problema

- Não responde nada: confira se o grupo está em `ALLOWED_CHATS` e se você reiniciou o bot depois de mudar o `.env`.
- Só testar com o próprio número do bot: preencha `OWNER_NUMBER` com esse número. Sem isso, ele ignora o que ele mesmo manda.
- Não respondeu ao segundo comando: cada pessoa espera 3 segundos entre um comando e outro.
- Ver os logs da Baileys: rode com `LOG_LEVEL=debug`.

## Próximas fases

1. Economia: `!daily`, `!saldo`, `!pix`, `!ricos` (SQLite)
2. Cassino: `!coinflip`, `!roleta`, `!aviator` (só moeda de mentira)
3. Zoeira: `!rank`, `!quanto`
4. Hospedagem 24/7
