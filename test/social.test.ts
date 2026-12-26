import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WAMessage, WASocket } from 'baileys';
import { BOT, setup } from './helpers.js';

const { config } = await import('../src/config.js');
const { store } = await import('../src/db.js');
const { handleMessage } = await import('../src/router.js');
const content = await import('../src/social/content.js');

const from = (n: number, tagged?: string) => ({ from: { participant: `${n}@lid` }, contextInfo: tagged ? { mentionedJid: [tagged] } : undefined });

/** Manda uma mensagem no privado do bot e devolve o que ele respondeu ali. */
async function whisper(sock: WASocket, text: string, key: object): Promise<string[]> {
  const replies: string[] = [];
  const remoteJid = (key as { remoteJid: string }).remoteJid;
  const spy = {
    ...sock,
    sendMessage: async (to: string, message: { text?: string; react?: { text: string } }) => {
      assert.equal(to, remoteJid, 'a resposta fica no privado');
      replies.push(message.text ?? message.react!.text);
    },
  } as unknown as WASocket;
  await handleMessage(spy, { key: { id: 'x', ...key }, message: { conversation: text }, messageTimestamp: Math.floor(Date.now() / 1000) } as WAMessage);
  return replies;
}

test('conteúdo: sem repetição, e toda interação cita os dois', () => {
  for (const list of [content.truths, content.dares, content.neverHaveI, content.jokes, content.pickupLines, content.advice, content.facts, content.oracle]) {
    assert.equal(new Set(list).size, list.length);
  }
  for (const { name, texts } of content.interactions) for (const text of texts) assert.ok(/\bA\b/.test(text) && /\bB\b/.test(text), `${name}: ${text}`);
  // Limite do WhatsApp para a pergunta da enquete.
  for (const item of content.neverHaveI) assert.ok(item.length < 200);
});

test('casamento: pedir, aceitar, perfil, casais e divórcio', async (t) => {
  const { say, tagging, setTime } = setup(t);
  assert.match((await say('/casais')).text, /Ninguém casou/);
  assert.deepEqual((await tagging('/casar @2', '2@lid')).mentions, ['2@lid', '1@lid']);
  assert.match((await say('/aceito')).text, /Nenhum pedido/, 'não dá para aceitar pelo outro');
  assert.match((await say('/aceito', from(2))).text, /@1 e @2 se casaram/);
  assert.match((await say('/aceito', from(2))).text, /Nenhum pedido/);

  assert.match((await tagging('/casar @3', '3@lid')).text, /Você já está em um casamento/);
  assert.match((await say('/casar @2', from(3, '2@lid'))).text, /@2 já está em um casamento/);
  assert.match((await say('/perfil')).text, /💍 Casamento com Ana, desde hoje/);
  setTime('12-29T15:00:00');
  assert.match((await say('/casais')).text, /💞 Ana e Ana, há 3 dias/);
  assert.match((await say('/divorciar', from(2))).text, /Durou 3 dias/);
  assert.match((await say('/divorciar')).text, /nem casou/);
  assert.match((await say('/casais')).text, /Ninguém casou/);
});

test('casamento: recusa, expiração, alvos inválidos e quem casou antes', async (t) => {
  const { say, tagging, wait } = setup(t);
  assert.match((await say('/casar')).text, /Usa assim/);
  assert.match((await tagging('/casar @1', '1@lid')).text, /você mesmo/);
  assert.match((await tagging('/casar @9', BOT)).text, /sou só o bot/);

  await tagging('/casar @2', '2@lid');
  assert.match((await say('/recuso', from(2))).text, /@2 disse não pra @1/);
  await tagging('/casar @2', '2@lid');
  wait(5 * 60_000);
  assert.match((await say('/aceito', from(2))).text, /já expirou/);

  // 1 pede 2, 3 pede 1. O 1 casa com 3, e aí o 2 aceita tarde.
  await tagging('/casar @2', '2@lid');
  await say('/casar @1', from(3, '1@lid'));
  assert.match((await say('/aceito')).text, /@3 e @1 se casaram/);
  assert.match((await say('/aceito', from(2))).text, /Tarde demais: @1/);
});

test('duelo e casamento usam a mesma fila de pedidos', async (t) => {
  const { say, tagging } = setup(t);
  await tagging('/duelo @2 100', '2@lid');
  assert.match((await say('/casar @2', from(3, '2@lid'))).text, /já tem um pedido/);
  await tagging('/casar @2', '2@lid');
  assert.match((await say('/aceitar', from(2))).text, /se casaram/, 'o pedido novo substitui o anterior da mesma pessoa');
  assert.match((await say('/aceitar', from(2))).text, /Nenhum pedido/);
});

test('interações: marcam os dois e respeitam /mefora e /zoeira off', async (t) => {
  const { say, tagging } = setup(t);
  for (const { name, emoji } of content.interactions) {
    const { text, mentions } = await tagging(`/${name} @2`, '2@lid');
    assert.deepEqual(mentions, ['1@lid', '2@lid']);
    assert.ok(text.startsWith(emoji) && !/\b[AB]\b/.test(text), text);
  }
  assert.match((await say('/beijar')).text, /Em quem\?/);
  assert.match((await tagging('/tapa @1', '1@lid')).text, /Marca outra pessoa/);
  assert.match((await say('/abraçar', { contextInfo: { participant: '3@lid', quotedMessage: {} } })).text, /@3/);
  assert.match((await say('/interações')).text, /\/beijar[^]*\/matar/);
  await say('/mefora', from(2));
  assert.match((await tagging('/beijar @2', '2@lid')).text, /pediu pra ficar fora/);
  await say('/zoeira off');
  assert.match((await tagging('/beijar @3', '3@lid')).text, /desligada/);
});

test('verdade, desafio, garrafa e eu nunca', async (t) => {
  const { say, tagging, draw } = setup(t);
  assert.match((await say('/verdade')).text, /^🤐 @1: \*/);
  assert.deepEqual((await tagging('/desafio @3', '3@lid')).mentions, ['3@lid']);
  await say('/mefora', from(2));
  assert.match((await say('/verdade', from(2))).text, /@2/, 'por conta própria, pode');
  assert.match((await tagging('/verdade @2', '2@lid')).text, /pediu pra ficar fora/);
  assert.match((await say('/eununca')).text, /^Eu nunca .+\nEu já 🙋\nEu nunca 😇$/);
  draw(1);
  assert.match((await say('/vod')).text, /apontou pra @3/, 'quem saiu não é sorteado');
});

test('roleta-russa: a bala sai uma vez por tambor', async (t) => {
  const { say, draw } = setup(t);
  draw(3); // bala na 4ª câmara, contando de trás para a frente
  assert.match((await say('/roletarussa')).text, /Click[^]*Restam 5/);
  assert.match((await say('/rr')).text, /Restam 4/);
  assert.match((await say('/rr')).text, /BANG/);
  draw(0);
  for (let i = 0; i < 4; i++) assert.match((await say('/rr')).text, /Click/);
  assert.match((await say('/rr')).text, /Só sobrou a da bala/);
  assert.match((await say('/rr')).text, /BANG/);
});

test('sorteios e utilidades', async (t) => {
  const { say, draw } = setup(t);
  assert.equal(new Set((await say('/sorteio 4')).mentions).size, 4);
  assert.match((await say('/sorteio 5')).text, /Não tem gente suficiente/);
  assert.match((await say('/sorteio 11')).text, /de 1 a 10/);
  assert.match((await say('/sorteio 0')).text, /de 1 a 10/);
  const prize = await say('/sorteio 2 Caixa de Bombom');
  assert.match(prize.text, /Sorteio: Caixa de Bombom/);
  assert.equal(prize.mentions.length, 2);
  assert.match((await say('/sorteio 3kg de picanha')).text, /Sorteio: 3kg de picanha/);

  draw(5);
  assert.match((await say('/dado')).text, /Deu \*6\*!/);
  draw(19);
  assert.match((await say('/dado d20')).text, /\*20\* no dado de 20/);
  for (const bad of ['1', 'x', '1001', '2.5']) assert.match((await say(`/dado ${bad}`)).text, /Usa assim/);
  draw(0, 10, 99);
  assert.match((await say('/número 10 20')).text, /De 10 a 20, deu \*10\*/);
  assert.match((await say('/numero 20 10')).text, /De 10 a 20, deu \*20\*/);
  assert.match((await say('/numero')).text, /De 1 a 100, deu \*100\*/);
  assert.match((await say('/numero a b')).text, /Usa assim/);
  draw(1, 2);
  assert.match((await say('/escolher Pizza ou Sushi')).text, /\*Sushi\*/);
  assert.match((await say('/escolher ouro, prata, Couro cru')).text, /\*Couro cru\*/);
  assert.match((await say('/escolher pizza')).text, /pelo menos duas/);
  draw(0);
  assert.match((await say('/pergunta vou ficar rico?')).text, /Com certeza/);
});

test('piadas e afins não repetem até acabar', async (t) => {
  const { say } = setup(t);
  const seen = new Set<string>();
  for (const _ of content.jokes) seen.add((await say('/piada')).text);
  assert.equal(seen.size, content.jokes.length);
  for (const name of ['cantada', 'conselho', 'fato']) await say(`/${name}`);
});

test('amigo secreto: entrar, sair, sortear, ver no privado e cancelar', async (t) => {
  const { say, chat, sock } = setup(t);
  const owner = from(2);
  assert.match((await say('/amigosecreto sortear', owner)).text, /Não tem amigo secreto/);
  assert.match((await say('/amigosecreto', owner)).text, /aberto/);
  assert.equal((await say('/amigosecreto entrar', from(3))).text, '🎁');
  assert.match((await say('/amigosecreto entrar', from(3))).text, /já está dentro/);
  assert.match((await say('/amigosecreto sortear', from(3))).text, /Só quem abriu/);
  assert.match((await say('/amigosecreto sortear', owner)).text, /pelo menos 3 pessoas. Tem 2/);
  await say('/amigosecreto entrar', from(4));
  await say('/amigosecreto entrar', from(1));
  assert.equal((await say('/amigosecreto sair', from(1))).text, '👋');
  assert.match((await say('/amigosecreto', from(1))).text, /Participando \(3\)/);

  const result = (await say('/amigosecreto sortear', owner)).text;
  assert.match(result, /Sorteado/);
  const pairs = [2, 3, 4].map((n) => [`${n}@lid`, store.secretTargets(`${n}@lid`).find((x) => x.group_id === chat)!.target_id] as const);
  assert.equal(new Set(pairs.map(([, target]) => target)).size, 3);
  for (const [giver, target] of pairs) assert.notEqual(giver, target);

  assert.match((await say('/amigosecreto entrar', from(1))).text, /já foi sorteado/, 'ninguém entra depois');
  assert.match((await say('/amigosecreto sortear', owner)).text, /já foi sorteado/, 'não sorteia de novo');
  for (const [giver, target] of pairs) assert.equal(store.secretTargets(giver).find((x) => x.group_id === chat)!.target_id, target);
  assert.match((await say('/meuamigo', owner)).text, /Aqui não/);

  const [text] = await whisper(sock, '/meuamigo', { remoteJid: '3@lid' });
  assert.ok(text!.includes(`(@${pairs[1]![1].split('@')[0]})`) && text!.includes('*Teste*'), text);

  assert.match((await say('/amigosecreto cancelar', from(3))).text, /Só quem abriu/);
  assert.match((await say('/amigosecreto cancelar', from(1))).text, /cancelado/, 'admin pode');
  assert.equal(store.secretTargets('3@lid').filter((x) => x.group_id === chat).length, 0);
});

test('amigo secreto: quem saiu do grupo fica fora do sorteio', async (t) => {
  const { say, chat } = setup(t);
  await say('/amigosecreto');
  for (const n of [2, 3]) await say('/amigosecreto entrar', from(n));
  store.getUser(chat, '77@lid', 'Foi Embora');
  store.joinSecretDraw(chat, '77@lid');
  const { text } = await say('/amigosecreto sortear');
  assert.match(text, /Participando \(3\)/);
  assert.doesNotMatch(text, /Foi Embora/);
});

test('trava: no privado, só /meuamigo, e só para quem foi sorteado', async (t) => {
  const { say, chat, sock, wait } = setup(t);
  await say('/amigosecreto');
  for (const n of [2, 3]) await say('/amigosecreto entrar', from(n));
  await say('/amigosecreto sortear');
  wait(5_000);
  t.mock.method(console, 'log', () => {});
  config.allowedChats.clear();
  config.allowedChats.add(chat);
  t.after(() => config.allowedChats.clear() ?? config.allowedChats.add('*'));

  assert.deepEqual(await whisper(sock, '/meuamigo', { remoteJid: '55@lid' }), [], 'estranho não recebe nada');
  assert.deepEqual(await whisper(sock, '/ping', { remoteJid: '2@lid' }), []);
  assert.equal((await whisper(sock, '/meuamigo', { remoteJid: '2@lid' })).length, 1);
  wait(5_000);
  // O WhatsApp às vezes só manda o número; o Baileys sabe o LID.
  const lidMapping = { getLIDForPN: async (pn: string) => (pn === '5533@s.whatsapp.net' ? '3:0@lid' : null) };
  const withMapping = { ...sock, signalRepository: { lidMapping } } as unknown as WASocket;
  assert.equal((await whisper(withMapping, '/meuamigo', { remoteJid: '5533@s.whatsapp.net' })).length, 1);
  assert.deepEqual(await whisper(withMapping, '/meuamigo', { remoteJid: '5588@s.whatsapp.net' }), []);
  assert.deepEqual(await whisper(sock, '/meuamigo', { remoteJid: 'outro@g.us', participant: '2@lid' }), [], 'outro grupo continua bloqueado');
});
