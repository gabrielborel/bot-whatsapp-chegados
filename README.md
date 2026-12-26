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
2. Com o bot rodando, mande `/ping` no grupo. Ele não responde, mas mostra no terminal a linha `ALLOWED_CHATS=...` com o ID do grupo.
3. Cole essa linha no `.env` no lugar da que já existe, pare com Ctrl+C e rode de novo.

Para liberar todos os grupos e o privado, use `ALLOWED_CHATS=*`. Só faça isso com um chip do próprio bot.

Para parear com código em vez de QR, preencha `PHONE_NUMBER` no `.env`. Se o código não for aceito, tente o número sem o nono dígito ou volte para o QR.

A sessão fica em `auth/`, então não precisa parear de novo ao reiniciar. **Não compartilhe essa pasta:** quem tiver ela entra no WhatsApp do bot.

`npm run dev` reinicia a cada arquivo salvo. Para deixar rodando, use `npm run build` e `npm start`.

## Comandos

Funcionam com `/` ou `!`, com ou sem acento. No grupo, `/menu` mostra tudo.

**Zoeira**

| Comando | O que faz |
|---|---|
| `/gay` | O mais gay do grupo hoje |
| `/gay @fulano`, `/gay eu` | A porcentagem da pessoa. Também vale respondendo a uma mensagem dela |
| `/rankgay` | Top 5 do dia |
| `/medidores` | Todos os medidores: corno, gado, mito, pinguço... |
| `/perfil`, `/perfil @fulano` | Moedas, estatísticas do cassino e seis porcentagens do dia |
| `/ship @fulano @ciclana` | Compatibilidade do casal |
| `/casal` | Casal do dia |
| `/chance de eu ficar rico` | A chance de algo acontecer |
| `/quem é o mais atrasado?` | Aponta alguém do grupo |
| `/beijar @fulano`, `/interacoes` | Beijar, abraçar, dar tapa e outras |
| `/pergunta vou ficar rico?` | O bot responde sim, não ou talvez |
| `/piada`, `/cantada`, `/conselho`, `/fato` | Uma frase na hora |

O resultado dos medidores fica fixo no dia e muda no seguinte.

**Cassino** (moeda de mentira)

| Comando | O que faz |
|---|---|
| `/cassino` | Saldo e todos os jogos, com exemplos prontos |
| `/cara 100`, `/coroa 100` | Cara ou coroa, paga 2x |
| `/slot 100` | Três iguais pagam de 5x a 40x, dois iguais devolvem a aposta |
| `/aviator 100 2.5` | Paga 2.5x se o avião passar desse ponto. Sem o número, usa 2x |
| `/dnv` | Repete a última jogada |
| `/duelo @fulano 100` | A pessoa tem 2 minutos para mandar `/aceitar` ou `/recusar`. O vencedor leva tudo |
| `/daily` | 500 moedas por dia, com mais 100 a cada dia seguido, até 1.000 |
| `/trabalhar` | De 50 a 200 moedas, uma vez por hora |
| `/pix @fulano 100` | Manda moedas para alguém |
| `/saldo`, `/ricos` | Seu saldo e o top 10 do grupo |
| `/roleta vermelho 100` | Cor, par ou ímpar pagam 2x. Um número de 0 a 36 paga 36x |
| `/blackjack 100` | Contra o bot, com `/pedir` e `/parar`. Blackjack paga 2.5x |
| `/corrida 3 100` | Escolha um cavalo de 1 a 5, paga 4.75x |
| `/ppt pedra 100` | Pedra, papel e tesoura. Paga 2x, empate devolve |
| `/raspadinha` | Custa 50, prêmio de até 2.000 |

O valor pode ser `100`, `1k`, `metade` ou `tudo`. Sem valor, repete a última aposta.

**Jogos**

| Comando | O que faz |
|---|---|
| `/quiz` | Pergunta com 4 alternativas, uma chance por pessoa |
| `/forca` | O grupo adivinha a palavra |
| `/anagrama` | Desembaralhe a palavra |
| `/bandeira` | De que país é? |
| `/matematica` | Conta rápida |
| `/charada` | O que é, o que é? |
| `/adedonha` | Uma letra e três temas |
| `/velha @fulano` | Jogo da velha |
| `/parar` | Encerra o jogo (quem começou, ou um admin) |
| `/rankjogos` | Quem mais venceu |

As respostas vão sem barra. Roda um jogo por vez em cada grupo. A vitória paga 50 moedas, ou 100 na forca, até 1.000 por pessoa por dia.

Para acrescentar perguntas, palavras e charadas, edite `src/games/content.ts`. Piadas, desafios e interações ficam em `src/social/content.ts`.

**Social**

| Comando | O que faz |
|---|---|
| `/casar @fulano` | Pede em casamento. A pessoa responde `/aceito` ou `/recuso` |
| `/divorciar`, `/casais` | Acaba com o casamento, ou lista todos |
| `/vod` | Gira a garrafa |
| `/verdade`, `/desafio` | Para você, ou para quem for marcado |
| `/eununca` | Enquete de "eu nunca" |
| `/roletarussa` | Uma bala, seis câmaras |
| `/amigosecreto` | Abre o sorteio. Depois: `entrar`, `sair`, `sortear` e `cancelar` |
| `/meuamigo` | No privado do bot, mostra quem você tirou |

O bot só fala no privado com quem está num amigo secreto sorteado e manda `/meuamigo`. As outras conversas privadas seguem a trava `ALLOWED_CHATS`. Se o bot roda no seu número, essas conversas aparecem no seu WhatsApp, e você vê quem cada um tirou.

**Figurinhas**

| Comando | O que faz |
|---|---|
| `/s` | Na legenda de uma foto, vídeo ou GIF, ou respondendo a um. Do vídeo entram até 6 segundos |
| `/toimg` | Respondendo a uma figurinha, devolve a foto |
| `/ttp bom dia grupo` | Texto vira figurinha |
| `/emojimix 😎🍕` | Mistura dois emojis |
| `/craque`, `/craque @fulano` | Carta de jogador com a foto de perfil ou a foto enviada |
| `/capa`, `/capa @fulano` | Capa de revista |

Fotos e vídeos de visualização única são recusados.

**Grupo**

| Comando | O que faz |
|---|---|
| `/lista churrasco sábado` | Abre uma lista de presença. Depois: `/vou`, `/naovou`, `/lista` e `/lista fechar` |
| `/lembrete 10m tirar o bolo` | Também aceita `18:30`, `amanhã 9:00` e `25/12 18:30`. `/lembretes` lista os seus |
| `/niver 25/12`, `/nivers` | Guarda seu aniversário. O bot dá parabéns às 9h |
| `/enquete Onde? Bar, Praia` | Cria uma enquete |
| `/afk almoço` | Avisa quem te marcar, até você falar de novo |

**Admin** (só admins do grupo; os marcados com 👮 exigem que o bot também seja admin)

| Comando | O que faz |
|---|---|
| `/regras`, `/regras texto` | Mostra ou muda as regras |
| `/bemvindo on`, `/bemvindo Oi {nome}!` | Mensagem para quem entra |
| `/marcar futebol hoje` | Chama todo mundo, uma vez a cada 5 minutos |
| `/ban @fulano` 👮 | Remove do grupo |
| `/adv @fulano motivo` 👮, `/perdoar @fulano` | Advertência. Com 3, a pessoa é removida |
| `/mute @fulano 10m` 👮, `/desmute @fulano` | Apaga tudo que a pessoa mandar |
| `/antilink on` 👮, `/antilink convites` 👮 | Apaga links e dá advertência |
| `/antiflood on` 👮 | Mais de 8 mensagens em 10 segundos dá 2 minutos de silêncio |
| `/bloqcmd slot`, `/desbloqcmd slot` | Desliga ou liga um comando no grupo |

**Geral**

| Comando | O que faz |
|---|---|
| `/aceitar`, `/recusar` | Responde a um duelo ou pedido de casamento |
| `/rank`, `/rank geral` | Quem mais fala na semana, ou desde sempre |
| `/level`, `/level @fulano` | Nível pelas mensagens enviadas |
| `/inativos`, `/inativos 15` | Quem sumiu do grupo |
| `/sorteio`, `/sorteio 2 pizza` | Sorteia gente do grupo |
| `/escolher pizza ou sushi` | Decide por você |
| `/dado`, `/dado 20`, `/numero 1 100` | Dado e número aleatório |
| `/mefora`, `/mevolta` | Sai dos sorteios e medidores, ou volta |
| `/zoeira off`, `/zoeira on` | Admin do grupo desliga ou liga a zoeira |
| `/ping` | Vê se o bot está vivo |

Todo mundo começa com 1.000 moedas, e cada grupo tem seus próprios saldos. A aposta mínima é 10. As moedas não valem dinheiro.

Os saldos ficam em `data/bot.db`. Para zerar tudo, pare o bot e apague a pasta `data/`.

## Deixar ligado 24 horas

O passo a passo está em [deploy/README.md](deploy/README.md): onde rodar, instalação como serviço, atualização e backup.

## Privacidade

- Nos grupos liberados, o bot conta quantas mensagens cada pessoa manda por dia, para o `/rank`. O texto nunca é guardado.
- Durante um jogo, ele também lê as mensagens sem barra para achar as respostas.
- Com antilink ou antiflood ligados, ele olha cada mensagem na hora, sem guardar.
- Ficam guardados no `data/bot.db` os textos que você pede: lembretes, regras, listas e motivo do `/afk`.
- Quem usa `/mefora` deixa de ser contado e sai do `/rank`.
- Fotos e vídeos são baixados só quando alguém pede, e apagados depois da conversão.

## Criar um comando

1. Crie `src/commands/nome.ts` exportando um `Command` (veja `ping.ts`).
2. Adicione na lista de `src/commands/index.ts`.

O `/menu` atualiza sozinho. Para criar um medidor, basta uma linha em `src/meters.ts`.

## Se der problema

- Não responde nada: confira se o grupo está em `ALLOWED_CHATS` e se você reiniciou o bot depois de mudar o `.env`.
- `/` não funciona, só `!`: seu `.env` é antigo. Troque para `PREFIX=/!` e reinicie.
- Só testar com o próprio número do bot: preencha `OWNER_NUMBER` com esse número. Sem isso, ele ignora o que ele mesmo manda.
- Reagiu com ⏳ em vez de responder: cada pessoa espera 3 segundos entre um comando e outro.
- Ver os logs da Baileys: rode com `LOG_LEVEL=debug`.

## Próximas etapas

Veja o [ROADMAP.md](ROADMAP.md).

## Créditos

Emojis: [Twemoji](https://github.com/jdecked/twemoji), licença CC-BY 4.0. Fonte: Anton, licença OFL.
