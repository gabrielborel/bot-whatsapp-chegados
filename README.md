# whatsapp-bot

Bot de zoeira para grupos de WhatsApp. Tem um cassino com moeda de mentira.

> **Use um chip secundário.** O bot usa a [Baileys](https://github.com/WhiskeySockets/Baileys), que não é oficial e viola os termos do WhatsApp. O número pode ser banido.

## Rodar

Precisa de Node 22.13 ou mais novo (`node -v` mostra a sua versão). Se aparecer um aviso de que o SQLite é experimental, pode ignorar.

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

## Comandos

| Comando | O que faz |
|---|---|
| `!ping` | Vê se o bot está vivo |
| `!menu` | Lista os comandos |
| `!daily` | Pega 500 moedas, uma vez por dia |
| `!saldo` | Mostra o saldo |
| `!ricos` | Top 10 do grupo |
| `!moeda 100 cara` | Cara ou coroa, paga 2x |
| `!slot 100` | Três iguais pagam de 5x a 40x, dois iguais devolvem a aposta |
| `!aviator 100 2.5` | Paga 2.5x se o avião passar desse ponto |

Todo mundo começa com 1.000 moedas, e cada grupo tem seus próprios saldos. A aposta mínima é 10, e dá para apostar `tudo`. As moedas não valem dinheiro.

Os saldos ficam em `data/bot.db`. Para zerar tudo, pare o bot e apague a pasta `data/`.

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

1. Zoeira: `!rank`, `!quanto`
2. `!pix` entre membros e roleta
3. Hospedagem 24/7
