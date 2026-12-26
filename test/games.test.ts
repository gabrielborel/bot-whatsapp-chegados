import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setup } from './helpers.js';

const { findRouletteBet, rng } = await import('../src/casino.js');
const { handValue } = await import('../src/commands/blackjack.js');
const { SCRATCH_PRICE, SCRATCH_PRIZES } = await import('../src/commands/scratch.js');
const { openStore, store } = await import('../src/db.js');
const { countries, questions, riddles, words } = await import('../src/games/content.js');
const { simplify } = await import('../src/text.js');

const from = (n: number) => ({ from: { participant: `${n}@lid` } });
const balance = (chat: string, n: number) => store.getUser(chat, `${n}@lid`, '').balance;

/** Descobre a letra certa de um quiz pelo texto que o bot mandou. */
function solveQuiz(text: string) {
  const { right } = questions.find(({ question }) => text.includes(question))!;
  const letter = /\*([ABCD])\)\* (.+)/g;
  const options = [...text.matchAll(letter)].map((m) => ({ letter: m[1]!, option: m[2]! }));
  assert.equal(options.length, 4);
  return {
    right: options.find(({ option }) => option === right)!.letter,
    wrong: options.filter(({ option }) => option !== right).map((o) => o.letter),
  };
}

test('conteúdo: sem repetição e jogável', () => {
  assert.equal(new Set(questions.map((q) => q.question)).size, questions.length);
  for (const { question, right, wrong } of questions) assert.equal(new Set([right, ...wrong]).size, 4, question);
  for (const { word } of words) assert.match(simplify(word), /^[a-z]{4,}$/, word);
  assert.equal(new Set(words.map((w) => w.word)).size, words.length);
  for (const { answer, accept } of riddles) {
    assert.ok(simplify(answer).split(/[^a-z]+/).some((word) => accept.includes(word)), answer);
  }
  const accepted = countries.flatMap(({ accept }) => accept);
  assert.equal(new Set(accepted).size, accepted.length);
  assert.ok(accepted.includes('brasil') && accepted.includes('holanda') && accepted.includes('coreia do sul'));
});

test('quiz: uma chance por pessoa, e o primeiro certo ganha', async (t) => {
  const { say, chatter, chat } = setup(t);
  const { right, wrong } = solveQuiz((await say('/quiz')).text);
  assert.deepEqual(await chatter('bom dia grupo', 3), []);
  assert.deepEqual(await chatter(wrong[0]!, 2), ['❌']);
  assert.deepEqual(await chatter(right, 2), [], 'quem errou não tenta de novo');
  assert.match((await chatter(right.toLowerCase(), 3))[0]!, /Acertou[^]*\+50 moedas[^]*1\.050/);
  assert.deepEqual(await chatter(right, 4), [], 'o jogo acabou');
  assert.equal(balance(chat, 3), 1050);
  assert.match((await say('/rankjogos')).text, /🥇 Pessoa 3: 1 vitória\n/);
});

test('quiz: o tempo acaba, e só um jogo por vez', async (t) => {
  const { say, wait, sent } = setup(t);
  const { right } = solveQuiz((await say('/quiz')).text);
  assert.match((await say('/forca', from(2))).text, /Já tem um jogo rolando: \*Quiz\*/);
  const before = sent.length;
  wait(30_000);
  assert.equal(sent.length, before + 1);
  assert.match(sent.at(-1)!.text, new RegExp(`Acabou o tempo! Era \\*${right}\\)`));
  assert.match((await say('/forca')).text, /Forca/);
  wait(200_000);
});

test('/parar: quem começou ou admin, e o tempo não dispara depois', async (t) => {
  const { say, wait, sent } = setup(t);
  await say('/quiz', from(2));
  assert.match((await say('/parar', from(3))).text, /Só quem começou/);
  assert.match((await say('/parar', from(1))).text, /encerrado: \*Quiz/);
  const before = sent.length;
  wait(60_000);
  assert.equal(sent.length, before);
  assert.match((await say('/parar')).text, /Não tem nenhum jogo/);
});

test('forca: letras, erros, palavra inteira e derrota', async (t) => {
  const { say, chatter } = setup(t);
  const start = async () => {
    // O rng de verdade escolhe a palavra; ela é descoberta perdendo ou pela dica no fim.
    const intro = (await say('/forca')).text;
    const hint = /Dica: \*(.+)\*/.exec(intro)![1]!;
    const size = /```(.+)```/.exec(intro)![1]!.split(' ').length;
    return words.filter((w) => w.hint === hint && w.word.length === size);
  };

  // Perde: letras que não estão em nenhuma candidata.
  const candidates = await start();
  const absent = [...'kwyxzqjhvfgbdu'].filter((l) => candidates.every(({ word }) => !simplify(word).includes(l))).slice(0, 6);
  assert.equal(absent.length, 6);
  for (const [i, letter] of absent.entries()) {
    const [text] = await chatter(letter, 1 + (i % 4));
    assert.match(text!, i < 5 ? new RegExp(`Erradas: ${absent.slice(0, i + 1).join(' ').toUpperCase()}`) : /Enforcado/);
    if (i === 0) assert.deepEqual(await chatter(letter, 2), [], 'letra repetida não custa vida');
  }

  // Ganha com a palavra inteira; palavra errada e conversa não custam nada.
  const next = await start();
  assert.deepEqual(await chatter('oi gente', 2), []);
  let won = false;
  for (const { word } of next) won ||= /Fechou/.test((await chatter(simplify(word).toUpperCase(), 2))[0] ?? '');
  assert.ok(won);

  // Ganha letra por letra: testa cada candidata até o tabuleiro fechar.
  const last = await start();
  const common = [...new Set(last.flatMap(({ word }) => [...simplify(word)]))].sort(
    (x, y) => last.filter(({ word }) => simplify(word).includes(y)).length - last.filter(({ word }) => simplify(word).includes(x)).length,
  );
  let result = '';
  for (const letter of common) result = (await chatter(letter, 3))[0] ?? result;
  if (last.length === 1) assert.match(result, /Fechou/);
  else assert.match(result, /Fechou|Enforcado/);
});

test('jogos de primeira resposta: bandeira, conta, charada e anagrama', async (t) => {
  const { say, chatter } = setup(t);
  const flag = (await say('/bandeira')).text;
  const country = countries.find((c) => flag.includes(c.flag))!;
  assert.deepEqual(await chatter('Narnia', 2), []);
  assert.match((await chatter(country.name.toUpperCase(), 2))[0]!, new RegExp(`Acertou! Era \\*${country.name}`));

  for (let i = 0; i < 20; i++) {
    const [, a, b, op, c] = /(\d+) × (\d+) ([+−]) (\d+)/.exec((await say('/matematica')).text)!;
    const result = Number(a) * Number(b) + (op === '+' ? Number(c) : -Number(c));
    assert.deepEqual(await chatter(String(result + 1), 3), []);
    assert.match((await chatter(String(result), 3))[0]!, /Acertou/);
  }

  const riddle = (await say('/charada')).text;
  const { accept } = riddles.find((r) => riddle.includes(r.question))!;
  assert.match((await chatter(`é o ${accept[0]}?`, 2))[0]!, /Acertou/);

  const mixed = (await say('/anagrama')).text;
  const letters = /Desembaralhe:\* (.+)/.exec(mixed)![1]!.replaceAll(' ', '').toLowerCase();
  const sorted = (value: string) => [...value].sort().join('');
  const options = words.filter(({ word }) => sorted(simplify(word)) === sorted(letters));
  assert.equal(options.length, 1);
  assert.notEqual(simplify(options[0]!.word), letters);
  assert.match((await chatter(options[0]!.word, 2))[0]!, /Acertou/);
});

test('adedonha: três respostas com a letra certa', async (t) => {
  const { say, chatter } = setup(t);
  const letter = /letra (\w)/.exec((await say('/adedonha')).text)![1]!;
  assert.deepEqual(await chatter(`${letter}ana, ${letter}bc`, 2), []);
  assert.deepEqual(await chatter(`${letter}ana, ${letter}bc, 1xy`, 2), []);
  assert.match((await chatter(`${letter}ana, ${letter.toLowerCase()}bc,${letter}de`, 2))[0]!, /STOP/);
});

test('velha: turnos, casa ocupada, vitória, empate e abandono', async (t) => {
  const { say, tagging, chatter, wait, sent, chat } = setup(t);
  assert.match((await say('/velha')).text, /Usa assim/);
  assert.deepEqual((await tagging('/velha @2', '2@lid')).mentions, ['1@lid', '2@lid']);
  assert.deepEqual(await chatter('1', 2), [], 'não é a vez');
  assert.deepEqual(await chatter('1', 3), [], 'não está jogando');
  assert.match((await chatter('1', 1))[0]!, /^❌2️⃣3️⃣\n[^]*Vez de @2 ⭕/u);
  assert.deepEqual(await chatter('1', 2), ['🚫']);
  for (const [cell, person] of [['4', 2], ['2', 1], ['5', 2]] as const) await chatter(cell, person);
  assert.match((await chatter('3', 1))[0]!, /❌❌❌[^]*@1 ganhou/);
  assert.equal(balance(chat, 1), 1050);

  await tagging('/velha @2', '2@lid');
  let last: string[] = [];
  for (const [i, cell] of [...'123546879'].entries()) last = await chatter(cell, 1 + (i % 2));
  assert.match(last[0]!, /Deu velha/);

  await tagging('/velha @2', '2@lid');
  await chatter('5', 1);
  wait(180_000);
  assert.match(sent.at(-1)!.text, /@2 sumiu/);
});

test('prêmio dos jogos tem limite por dia, mas a vitória conta', () => {
  store.getUser('limite', 'u', 'Ana');
  let paid = 0;
  for (let i = 0; i < 12; i++) paid += store.awardGame('limite', 'u', 95, '2030-01-01').paid;
  assert.equal(paid, 1000);
  assert.equal(store.awardGame('limite', 'u', 95, '2030-01-02').paid, 95);
  assert.equal(store.topPlayers('limite')[0]!.game_wins, 13);
});

test('roleta: ordem dos argumentos, pagamentos e zero', async (t) => {
  const { say, draw } = setup(t);
  for (const [option, count] of [['vermelho', 18], ['preto', 18], ['par', 18], ['impar', 18], ['verde', 1], ['0', 1], ['17', 1]] as const) {
    const { wins, multiplier } = findRouletteBet(option)!;
    assert.equal(Array.from({ length: 37 }, (_, n) => n).filter(wins).length, count, option);
    assert.equal(multiplier, count === 18 ? 2 : 36);
    assert.equal(wins(0), option === 'verde' || option === '0');
  }
  for (const option of ['37', '-1', '100', 'azul', '']) assert.equal(findRouletteBet(option), undefined);

  draw(1);
  assert.match((await say('/roleta vermelho 100')).text, /\*1\* 🔴[^]*Ganhou 100/);
  draw(3);
  assert.match((await say('/roleta 50 ÍMPAR')).text, /Ganhou 50/);
  draw(17);
  assert.match((await say('/roleta 17 10')).text, /\*17\* ⚫[^]*Ganhou 350/);
  draw(0);
  assert.match((await say('/dnv')).text, /\*0\* 🟢[^]*Perdeu 10/);
  assert.match((await say('/roleta 100')).text, /Usa assim[^]*0 a 36/);
});

test('corrida e ppt', async (t) => {
  const { say, draw } = setup(t);
  draw(2, 0, 1, 2, 3);
  assert.match((await say('/corrida 3 100')).text, /🏁[^]*Venceu o \*3\. Boleto Vencido[^]*Ganhou 375/);
  assert.match((await say('/corrida 6 100')).text, /Escolha um cavalo/);
  // O bot joga pedra (0), papel (1) e tesoura (2).
  for (const [hand, bot, result] of [['papel', 0, 'Ganhou'], ['papel', 1, 'Recuperou'], ['papel', 2, 'Perdeu'], ['pedra', 2, 'Ganhou'], ['tesoura', 0, 'Perdeu'], ['tesoura', 1, 'Ganhou']] as const) {
    draw(bot);
    assert.match((await say(`/ppt ${hand} 10`)).text, new RegExp(result), `${hand} contra ${bot}`);
  }
});

test('raspadinha: retorno de 96%, cartela honesta e aposta de sempre intacta', async (t) => {
  const { say } = setup(t);
  assert.equal(SCRATCH_PRIZES.reduce((sum, { prize, chance }) => sum + prize * chance, 0) / 1000, SCRATCH_PRICE * 0.96);
  await say('/cara 30');
  for (let i = 0; i < 40; i++) {
    const { text } = await say(i % 2 ? '/dnv' : '/raspadinha');
    if (/custa/.test(text)) break;
    const card = text.split('\n\n')[1]!.split(/\s/);
    assert.equal(card.length, 9);
    const triples = SCRATCH_PRIZES.filter(({ symbol }) => card.filter((cell) => cell === symbol).length >= 3);
    assert.equal(triples.length, /Prêmio/.test(text) ? 1 : 0);
  }
  assert.match((await say('/cassino')).text, /o de sempre: 30 moedas/);
});

test('blackjack: valor da mão', () => {
  const hand = (...ranks: number[]) => handValue(ranks.map((rank) => ({ rank })));
  assert.deepEqual([hand(0, 12), hand(0, 0), hand(0, 5, 9), hand(9, 9, 1), hand(0, 0, 8), hand(12, 11, 10)], [21, 12, 17, 22, 21, 30]);
});

test('blackjack: ganhar, estourar, empatar, natural e reserva', async (t) => {
  const { say, draw, chat } = setup(t);
  // Cada carta usa dois sorteios: valor e naipe. 9 é o dez, 0 é o ás.
  const cards = (...ranks: number[]) => draw(...ranks.flatMap((rank) => [rank, 0]));

  cards(9, 8, 9, 7); // 19 contra 18
  const open = (await say('/blackjack 100')).text;
  assert.match(open, /Você: 10♠️ 9♠️ \(\*19\*\)\nBot: 10♠️ 🂠/);
  assert.equal(balance(chat, 1), 900, 'a aposta fica reservada');
  assert.match((await say('/slot 950')).text, /só tem 900/);
  assert.match((await say('/bj 100')).text, /mão aberta/);
  assert.match((await say('/parar')).text, /Bot: 10♠️ 8♠️ \(\*18\*\)[^]*Ganhou 100[^]*1\.100/);

  cards(9, 5, 9, 6);
  await say('/dnv');
  cards(9);
  assert.match((await say('/pedir')).text, /Estourou[^]*1\.000/);

  cards(9, 9, 9, 5, 3); // 20 contra 16, que compra 4 e faz 20
  await say('/blackjack 100');
  cards(3);
  assert.match((await say('/parar')).text, /Empate[^]*1\.000/);

  cards(0, 12, 9, 8);
  assert.match((await say('/blackjack 100')).text, /BLACKJACK[^]*Ganhou 150[^]*1\.150/);
  cards(9, 9, 0, 9);
  assert.match((await say('/blackjack 100')).text, /O bot fez blackjack[^]*1\.050/);
  cards(0, 9, 0, 9);
  assert.match((await say('/blackjack 100')).text, /Empate[^]*1\.050/);
  assert.match((await say('/pedir')).text, /não tem mão aberta/);

  cards(9, 1, 9, 9);
  await say('/blackjack tudo');
  assert.equal(balance(chat, 1), 0);
  cards(8);
  assert.match((await say('/pedir')).text, /21[^]*Ganhou 1\.050[^]*2\.100/, 'com 21 para sozinho');
});

test('blackjack: o casino não perde no longo prazo, e o saldo sempre fecha', () => {
  // Estratégia simples: pede até 17. A casa deve ficar com uma margem pequena.
  let paid = 0;
  const rounds = 200_000;
  const card = () => ({ rank: rng.int(13) });
  for (let i = 0; i < rounds; i++) {
    const [me, bot] = [[card(), card()], [card(), card()]];
    const [mine, his] = [handValue(me) === 21, handValue(bot) === 21];
    if (mine || his) {
      paid += mine && his ? 1 : mine ? 2.5 : 0;
      continue;
    }
    while (handValue(me) < 17) me.push(card());
    if (handValue(me) > 21) continue;
    while (handValue(bot) < 17) bot.push(card());
    paid += handValue(bot) > 21 || handValue(me) > handValue(bot) ? 2 : handValue(me) === handValue(bot) ? 1 : 0;
  }
  assert.ok(paid / rounds > 0.9 && paid / rounds < 1, String(paid / rounds));
});

test('reiniciar com blackjack aberto devolve a aposta', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bot-'));
  try {
    const path = join(dir, 'bot.db');
    const first = openStore(path);
    first.getUser('g', 'u', 'Ana');
    first.reserve('g', 'u', 400);
    assert.throws(() => first.reserve('g', 'u', 100));
    assert.equal(first.getUser('g', 'u', '').balance, 600);
    first.close();
    const second = openStore(path);
    assert.equal(second.getUser('g', 'u', '').balance, 1000);
    second.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fora de um jogo, conversa normal não é lida', async (t) => {
  const { chatter, fetches } = setup(t);
  for (const text of ['a', 'B', '5', 'brasil', '']) assert.deepEqual(await chatter(text), []);
  assert.equal(fetches(), 0);
});
