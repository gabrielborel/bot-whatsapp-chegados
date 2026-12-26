import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOT, setup } from './helpers.js';

const { store } = await import('../src/db.js');

const from = (n: number) => ({ from: { participant: `${n}@lid` } });
const balance = (chat: string, n: number) => store.getUser(chat, `${n}@lid`, '').balance;

test('aposta sem valor repete a última, e /dnv repete a jogada inteira', async (t) => {
  const { say, draw, chat } = setup(t);
  draw(0, 1, 2);
  assert.match((await say('/slot')).text, /Perdeu 100 moedas/);
  draw(0);
  assert.match((await say('/coroa 250')).text, /Deu \*cara\*[^]*Perdeu 250 moedas/);
  draw(1);
  assert.match((await say('/dnv')).text, /Deu \*coroa\*[^]*Ganhou 250 moedas/);
  draw(0);
  assert.match((await say('/cara')).text, /Ganhou 250 moedas/);
  draw(0);
  assert.match((await say('/aviator 3x')).text, /3\.00x[^]*Ganhou 500 moedas/);
  draw(0);
  assert.match((await say('/dnv')).text, /3\.00x[^]*Ganhou 500 moedas/);
  draw(0);
  assert.match((await say('/aviator 100')).text, /2\.00x[^]*Ganhou 100 moedas/);
  draw(1);
  assert.match((await say('/moeda metade cara')).text, /Perdeu/);
  assert.equal(balance(chat, 1), 1125);
});

test('/dnv depois de "tudo" repete o valor, não o "tudo"', async (t) => {
  const { say, draw } = setup(t);
  draw(0);
  await say('/cara tudo');
  draw(0);
  assert.match((await say('/dnv')).text, /Ganhou 1\.000 moedas[^]*3\.000 moedas/);
});

test('sem valor e com pouco saldo, aposta o que tem; quebrado aponta o /trabalhar', async (t) => {
  const { say, draw } = setup(t);
  draw(1);
  await say('/cara 950');
  draw(1);
  const broke = (await say('/cara')).text;
  assert.match(broke, /Perdeu 50 moedas[^]*Quebrou! Manda \*\/trabalhar/);
  assert.match((await say('/slot')).text, /quebrado/);
  assert.match((await say('/dnv')).text, /quebrado/);
});

test('/cassino mostra o saldo e a aposta de sempre', async (t) => {
  const { say, draw } = setup(t);
  assert.match((await say('/cassino')).text, /1\.000 moedas[^]*\/cara 100[^]*vai o de sempre: 100 moedas/);
  draw(0);
  await say('/cara 30');
  assert.match((await say('/cassino')).text, /vai o de sempre: 30 moedas/);
});

test('/trabalhar paga uma vez por hora', async (t) => {
  const { say, draw, wait, chat } = setup(t);
  draw(0, 0);
  assert.match((await say('/trabalhar')).text, /Ganhou 50 moedas[^]*1\.050/);
  draw(150);
  assert.match((await say('/trabalhar')).text, /Volta em 60 min/);
  wait(60 * 60_000);
  draw(150, 13);
  assert.match((await say('/trabalhar')).text, /Ganhou 200 moedas/);
  assert.equal(balance(chat, 1), 1250);
});

test('/daily sobe até 1.000 e volta a 500 se pular um dia', async (t) => {
  const { say, wait } = setup(t);
  const day = 24 * 60 * 60_000;
  const rewards: string[] = [];
  for (const days of [0, 1, 1, 1, 1, 1, 1, 2]) {
    wait(days * day);
    rewards.push(/Caiu (\S+)/.exec((await say('/daily')).text)![1]!);
  }
  assert.deepEqual(rewards, ['500', '600', '700', '800', '900', '1.000', '1.000', '500']);
});

test('/pix transfere, e recusa o que não faz sentido', async (t) => {
  const { say, tagging, chat } = setup(t);
  const sent = await tagging('/pix @2 300', '2@lid');
  assert.match(sent.text, /300 moedas[^]*@2[^]*700 moedas/);
  assert.deepEqual([balance(chat, 1), balance(chat, 2)], [700, 1300]);
  await tagging('/pix 1 @5522', '5522@s.whatsapp.net');
  assert.deepEqual([balance(chat, 1), balance(chat, 2)], [699, 1301]);

  for (const [text, jid] of [['/pix @2 5000', '2@lid'], ['/pix @2 -10', '2@lid'], ['/pix @2 0', '2@lid'], ['/pix @2', '2@lid'], ['/pix @1 10', '1@lid'], ['/pix @9 10', BOT], ['/pix @77 10', '77@lid']] as const) {
    await tagging(text, jid);
  }
  await say('/pix 100');
  assert.deepEqual([balance(chat, 1), balance(chat, 2)], [699, 1301]);
  // Quem só recebeu ainda não tem nome salvo, então aparece marcado.
  assert.deepEqual((await say('/ricos')).mentions, ['2@lid']);
});

test('/duelo: o vencedor leva a aposta', async (t) => {
  const { say, tagging, draw, chat } = setup(t);
  const challenge = await tagging('/duelo @2 200', '2@lid');
  assert.match(challenge.text, /\/aceitar/);
  assert.deepEqual([balance(chat, 1), balance(chat, 2)], [1000, 1000], 'nada é cobrado antes de aceitar');
  assert.match((await say('/aceitar', from(3))).text, /Ninguém te desafiou/);
  assert.match((await say('/aceitar')).text, /Ninguém te desafiou/, 'quem desafiou não aceita por você');

  draw(1);
  assert.deepEqual((await say('/aceitar', from(2))).mentions, ['2@lid', '1@lid']);
  assert.deepEqual([balance(chat, 1), balance(chat, 2)], [800, 1200]);
  assert.match((await say('/aceitar', from(2))).text, /Ninguém te desafiou/, 'não dá para aceitar duas vezes');
});

test('/duelo: recusar, cancelar, expirar e saldo que sumiu', async (t) => {
  const { say, tagging, draw, wait, chat } = setup(t);
  await tagging('/duelo @2 200', '2@lid');
  assert.match((await say('/recusar', from(2))).text, /arregou/);

  await tagging('/duelo @2 200', '2@lid');
  assert.match((await say('/recusar')).text, /cancelado/);
  assert.match((await say('/aceitar', from(2))).text, /Ninguém te desafiou/);

  await tagging('/duelo @2 200', '2@lid');
  wait(2 * 60_000);
  assert.match((await say('/aceitar', from(2))).text, /já expirou/);

  await tagging('/duelo @2 tudo', '2@lid');
  draw(1);
  await say('/cara 500');
  assert.match((await say('/aceitar', from(2))).text, /Duelo cancelado: @1/);
  assert.deepEqual([balance(chat, 1), balance(chat, 2)], [500, 1000]);
});

test('/duelo: desafios inválidos', async (t) => {
  const { say, tagging } = setup(t);
  assert.match((await say('/duelo 100')).text, /Usa assim/);
  assert.match((await tagging('/duelo @1 100', '1@lid')).text, /terapia/);
  assert.match((await tagging('/duelo @9 100', BOT)).text, /sou só o bot/);
  assert.match((await tagging('/duelo @2 5000', '2@lid')).text, /só tem/);
  await tagging('/pix @3 500', '3@lid');
  const rich = await say('/duelo @1 1200', { ...from(3), contextInfo: { mentionedJid: ['1@lid'] } });
  assert.match(rich.text, /@1 não tem 1\.200/);
  await tagging('/duelo @2 100', '2@lid');
  assert.match((await say('/duelo @2 100', { ...from(3), contextInfo: { mentionedJid: ['2@lid'] } })).text, /já tem um desafio/);
  await say('/mefora', from(4));
  assert.match((await tagging('/duelo @4 100', '4@lid')).text, /pediu pra ficar fora/);
});
