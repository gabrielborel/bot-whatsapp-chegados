import { coins, rng } from '../casino.js';
import { config } from '../config.js';
import { GAME_DAILY_LIMIT, store } from '../db.js';
import { countries, questions, riddles, STOP_LETTERS, STOP_THEMES, words } from '../games/content.js';
import { endGame, keepAlive, pick, reward, shuffle, startGame } from '../games/engine.js';
import { getMembers, tag, type Member } from '../members.js';
import { simplify } from '../text.js';
import type { Command, Context } from '../types.js';
import { refusal } from './fun.js';

const PRIZE = 50;
const HARD_PRIZE = 100;
const SECOND = 1_000;

type GameCommand = Omit<Command, 'category' | 'groupOnly'>;
const gameCommand = (command: GameCommand): Command => ({ ...command, category: 'jogos', groupOnly: true });

/** Jogo em que a primeira resposta certa ganha. Respostas erradas são ignoradas. */
function firstToAnswer(
  ctx: Context,
  options: { title: string; seconds: number; prize: number; intro: string; answer: string; isRight: (text: string) => boolean },
) {
  const { title, seconds, prize, intro, answer, isRight } = options;
  return startGame(
    ctx,
    {
      title,
      timeoutMs: seconds * SECOND,
      onMessage(guess) {
        if (!isRight(simplify(guess.text))) return;
        endGame(guess.chatId);
        return guess.reply(`🎉 Acertou! Era *${answer}*.\n${reward(guess, prize)}`);
      },
      onTimeout: () => ({ text: `⏰ Acabou o tempo! Era *${answer}*.` }),
    },
    `${intro}\n\n⏱️ ${seconds} segundos. É só mandar a resposta, sem barra.`,
  );
}

export const quiz = gameCommand({
  name: 'quiz',
  aliases: ['trivia'],
  description: 'pergunta com 4 alternativas',
  async run(ctx) {
    const { question, right, wrong } = pick(ctx.chatId, 'quiz', questions);
    const options = shuffle([right, ...wrong]);
    const letter = 'abcd'[options.indexOf(right)]!;
    const answer = `${letter.toUpperCase()}) ${right}`;
    const tried = new Set<string>();

    await startGame(
      ctx,
      {
        title: 'Quiz',
        timeoutMs: 30 * SECOND,
        onMessage(guess) {
          const choice = simplify(guess.text);
          if (!/^[a-d]$/.test(choice) || tried.has(guess.senderId)) return;
          tried.add(guess.senderId);
          if (choice !== letter) return guess.react('❌');
          endGame(guess.chatId);
          return guess.reply(`🎉 Acertou! *${answer}*.\n${reward(guess, PRIZE)}`);
        },
        onTimeout: () => ({ text: `⏰ Acabou o tempo! Era *${answer}*.` }),
      },
      [
        `🧠 *${question}*`,
        options.map((option, i) => `*${'ABCD'[i]})* ${option}`).join('\n'),
        '⏱️ 30 segundos. Mande só a letra, uma chance por pessoa.',
      ].join('\n\n'),
    );
  },
});

const MAX_ERRORS = 6;

export const forca = gameCommand({
  name: 'forca',
  description: 'o grupo adivinha a palavra letra por letra',
  async run(ctx) {
    const { word, hint } = pick(ctx.chatId, 'palavras', words);
    const plain = simplify(word);
    const guessed = new Set<string>();
    const errors: string[] = [];

    const board = () => {
      const letters = [...word].map((letter, i) => (guessed.has(plain[i]!) ? letter.toUpperCase() : '_')).join(' ');
      const lives = '❤️'.repeat(MAX_ERRORS - errors.length) + '🖤'.repeat(errors.length);
      return `\`\`\`${letters}\`\`\`\n\n${lives}${errors.length ? `\nErradas: ${errors.join(' ').toUpperCase()}` : ''}`;
    };

    await startGame(
      ctx,
      {
        title: 'Forca',
        timeoutMs: 120 * SECOND,
        onMessage(guess) {
          const text = simplify(guess.text);
          const isLetter = /^[a-z]$/.test(text);
          // A palavra inteira só conta se estiver certa, para conversa normal não custar vida.
          if (text !== plain && (!isLetter || guessed.has(text) || errors.includes(text))) return;

          if (isLetter && !plain.includes(text)) errors.push(text);
          else if (isLetter) guessed.add(text);
          keepAlive(guess.chatId);

          if (text === plain || [...plain].every((letter) => guessed.has(letter))) {
            endGame(guess.chatId);
            return guess.reply(`🎉 Fechou! A palavra era *${word.toUpperCase()}*.\n${reward(guess, HARD_PRIZE)}`);
          }
          if (errors.length >= MAX_ERRORS) {
            endGame(guess.chatId);
            return guess.reply(`💀 Enforcado! A palavra era *${word.toUpperCase()}*.`);
          }
          return guess.reply(board());
        },
        onTimeout: () => ({ text: `⏰ Ninguém jogou por 2 minutos. A palavra era *${word.toUpperCase()}*.` }),
      },
      `🪢 *Forca*\nDica: *${hint}*\n\n${board()}\n\nMande uma letra, ou a palavra inteira, sem barra.`,
    );
  },
});

export const anagrama = gameCommand({
  name: 'anagrama',
  description: 'desembaralhe a palavra',
  async run(ctx) {
    const { word, hint } = pick(ctx.chatId, 'palavras', words);
    const plain = simplify(word);
    let mixed = shuffle([...plain]).join('');
    if (mixed === plain) mixed = plain.slice(1) + plain[0];
    await firstToAnswer(ctx, {
      title: 'Anagrama',
      seconds: 60,
      prize: PRIZE,
      intro: `🔀 *Desembaralhe:* ${[...mixed.toUpperCase()].join(' ')}\nDica: *${hint}*`,
      answer: word.toUpperCase(),
      isRight: (text) => text === plain,
    });
  },
});

export const bandeira = gameCommand({
  name: 'bandeira',
  aliases: ['bandeiras'],
  description: 'de que país é a bandeira?',
  async run(ctx) {
    const country = pick(ctx.chatId, 'bandeiras', countries);
    await firstToAnswer(ctx, {
      title: 'Bandeira',
      seconds: 30,
      prize: PRIZE,
      intro: `🌍 *De que país é essa bandeira?*\n\n${country.flag}`,
      answer: country.name,
      isRight: (text) => country.accept.includes(text),
    });
  },
});

export const matematica = gameCommand({
  name: 'matematica',
  aliases: ['mat', 'conta'],
  description: 'conta rápida, o primeiro que acertar ganha',
  async run(ctx) {
    const [a, b, c] = [3 + rng.int(13), 3 + rng.int(13), 1 + rng.int(50)];
    const minus = rng.int(2) === 1;
    const result = a * b + (minus ? -c : c);
    await firstToAnswer(ctx, {
      title: 'Matemática',
      seconds: 30,
      prize: PRIZE,
      intro: `🧮 *Quanto é ${a} × ${b} ${minus ? '−' : '+'} ${c}?*`,
      answer: String(result),
      isRight: (text) => text.replace('−', '-') === String(result),
    });
  },
});

export const charada = gameCommand({
  name: 'charada',
  aliases: ['enigma', 'adivinha'],
  description: 'o que é, o que é?',
  async run(ctx) {
    const { question, answer, accept } = pick(ctx.chatId, 'charadas', riddles);
    await firstToAnswer(ctx, {
      title: 'Charada',
      seconds: 45,
      prize: PRIZE,
      intro: `🤔 *${question}*`,
      answer,
      isRight: (text) => text.split(/[^a-z0-9]+/).some((word) => accept.includes(word)),
    });
  },
});

export const adedonha = gameCommand({
  name: 'adedonha',
  aliases: ['stop'],
  description: 'uma letra e três temas. O mais rápido ganha',
  async run(ctx) {
    const letter = pick(ctx.chatId, 'letras', STOP_LETTERS);
    const themes = shuffle(STOP_THEMES).slice(0, 3);
    await startGame(
      ctx,
      {
        title: 'Adedonha',
        timeoutMs: 60 * SECOND,
        onMessage(guess) {
          const answers = guess.text.split(/[,;\n]/).map(simplify).filter(Boolean);
          if (answers.length !== 3 || !answers.every((answer) => answer.length > 1 && answer.startsWith(letter.toLowerCase()))) return;
          endGame(guess.chatId);
          return guess.reply(`🛑 *STOP!*\n${reward(guess, PRIZE)}\n\nSe inventou palavra, o grupo que resolva. 👀`);
        },
        onTimeout: () => ({ text: `⏰ Ninguém conseguiu com a letra *${letter}*.` }),
      },
      `🛑 *Adedonha com a letra ${letter}*\n\n${themes.map((theme, i) => `${i + 1}. ${theme}`).join('\n')}\n\n⏱️ 60 segundos. Mande as três respostas em uma mensagem, separadas por vírgula.`,
    );
  },
});

const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]] as const;
const MARKS = ['❌', '⭕'] as const;

export const velha = gameCommand({
  name: 'velha',
  aliases: ['jogodavelha'],
  usage: '@fulano',
  description: 'jogo da velha contra alguém',
  async run(ctx) {
    const targetId = ctx.mentioned[0] ?? ctx.quotedSender;
    if (!targetId) return ctx.reply(`Usa assim: *${config.prefix}velha @fulano*`);
    const { find } = await getMembers(ctx.sock, ctx.chatId);
    const [me, target] = [find(ctx.senderId), find(targetId)];
    const problem = refusal(target);
    if (problem || !me || !target) return ctx.reply(problem ?? 'Não achei essa pessoa no grupo.');
    if (me.id === target.id) return ctx.reply('Contra você mesmo dá velha sempre. 😅');

    const players: [Member, Member] = [me, target];
    const cells: (string | undefined)[] = Array(9).fill(undefined);
    let turn = 0;

    const board = () =>
      [0, 3, 6].map((row) => [0, 1, 2].map((column) => cells[row + column] ?? `${row + column + 1}\uFE0F\u20E3`).join('')).join('\n');
    const next = () => `Vez de ${tag(players[turn % 2]!)} ${MARKS[turn % 2]}`;

    await startGame(
      ctx,
      {
        title: 'Jogo da velha',
        timeoutMs: 180 * SECOND,
        onMessage(move) {
          const player = players[turn % 2]!;
          if (move.senderId !== player.id || !/^[1-9]$/.test(move.text)) return;
          const cell = Number(move.text) - 1;
          if (cells[cell]) return move.react('🚫');

          const mark = MARKS[turn % 2]!;
          cells[cell] = mark;
          turn++;
          if (LINES.some((line) => line.every((i) => cells[i] === mark))) {
            endGame(move.chatId);
            return move.reply(`${board()}\n\n🏆 ${tag(player)} ganhou!\n${reward(move, PRIZE)}`, [player.jid]);
          }
          if (turn === 9) {
            endGame(move.chatId);
            return move.reply(`${board()}\n\n👵 Deu velha!`);
          }
          keepAlive(move.chatId);
          return move.reply(`${board()}\n\n${next()}`, [players[turn % 2]!.jid]);
        },
        onTimeout: () => {
          const absent = players[turn % 2]!;
          return { text: `⏰ ${tag(absent)} sumiu. Jogo da velha encerrado.`, mentions: [absent.jid] };
        },
      },
      `❌ ${tag(me)} contra ⭕ ${tag(target)}\n\n${board()}\n\n${next()}. Mande o número da casa, sem barra.`,
      [me.jid, target.jid],
    );
  },
});

export const rankjogos = gameCommand({
  name: 'rankjogos',
  aliases: ['pontos'],
  description: 'quem mais venceu nos jogos',
  async run(ctx) {
    const mentions: string[] = [];
    const lines = store.topPlayers(ctx.chatId).map((user, i) => {
      if (!user.name) mentions.push(user.user_id);
      const wins = user.game_wins === 1 ? '1 vitória' : `${user.game_wins} vitórias`;
      return `${['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`} ${user.name || `@${user.user_id.split('@')[0]}`}: ${wins}`;
    });
    if (lines.length === 0) return ctx.reply(`Ninguém venceu nada ainda. Começa com *${config.prefix}quiz*!`);
    await ctx.reply(['🎮 *Ranking dos jogos*', '', ...lines, '', `Cada um ganha até ${coins(GAME_DAILY_LIMIT)} por dia nos jogos.`].join('\n'), mentions);
  },
});
