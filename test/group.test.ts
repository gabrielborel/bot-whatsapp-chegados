import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { WASocket } from 'baileys';
import { BOT, PEOPLE, setup } from './helpers.js';

const { store } = await import('../src/db.js');
const { hasLink, welcome } = await import('../src/group/moderation.js');
const { formatDuration, parseDayMonth, parseWhen } = await import('../src/group/time.js');
const { sendBirthdays, sendReminders } = await import('../src/scheduler.js');

const from = (n: number, tagged?: string) => ({ from: { participant: `${n}@lid` }, contextInfo: tagged ? { mentionedJid: [tagged] } : undefined });

/** Grupo em que o bot é admin. `removed` guarda quem ele tirou. */
function moderated(t: TestContext) {
  const group = setup(t, PEOPLE.map((person) => (person.id === BOT ? { ...person, admin: 'admin' as const } : person)));
  const removed: string[] = [];
  Object.assign(group.sock, {
    groupParticipantsUpdate: async (_: string, jids: string[]) => jids.map((jid) => (removed.push(jid), { jid, status: '200' })),
  });
  /** Quantas mensagens foram apagadas até agora. */
  const deleted = () => group.sent.filter(({ content }) => content.delete).length;
  return { ...group, removed, deleted };
}

test('hasLink: pega links e perdoa erro de digitação', () => {
  for (const text of ['https://x.y', 'entra www.site', 'loja.com.br', 'veja site.com/oi', 'olha site.com', 'wa.me/5511', 'bit.ly/abc', 'chat.whatsapp.com/ABC']) {
    assert.ok(hasLink(text, 'todos'), text);
  }
  for (const text of ['falei.com ele ontem', 'ok.me liga', 'R$ 10.50', 'fim.tchau', 'v2.0', '']) assert.ok(!hasLink(text, 'todos'), text);
  assert.ok(hasLink('chat.whatsapp.com/ABC', 'convites') && !hasLink('https://youtube.com', 'convites'));
});

test('comandos de admin: só admin, e só se o bot também for', async (t) => {
  const { say, tagging } = setup(t);
  for (const text of ['/ban', '/adv', '/mute', '/antilink on', '/bloqcmd slot', '/bemvindo on', '/marcar', '/regras novas']) {
    assert.match((await say(text, from(2, '3@lid'))).text, /Só admin/, text);
  }
  for (const text of ['/ban @2', '/adv @2', '/mute @2', '/antilink on', '/antiflood on']) assert.match((await tagging(text, '2@lid')).text, /preciso ser admin/, text);
});

test('/ban: remove, e protege admin e bot', async (t) => {
  const { say, tagging, removed, sock } = moderated(t);
  assert.match((await say('/ban')).text, /Usa assim/);
  assert.match((await tagging('/ban @1', '1@lid')).text, /é admin/);
  assert.match((await tagging('/ban @9', BOT)).text, /Jamais/);
  assert.deepEqual(removed, []);
  assert.match((await tagging('/ban @2', '2@lid')).text, /@2 foi de base/);
  assert.deepEqual(removed, ['2@lid']);
  Object.assign(sock, { groupParticipantsUpdate: async () => [{ status: '403' }] });
  assert.match((await tagging('/ban @3', '3@lid')).text, /não deixou/);
});

test('/adv: três advertências removem, e /perdoar zera', async (t) => {
  const { tagging, removed } = moderated(t);
  assert.match((await tagging('/adv @2 Falou mal do Bot', '2@lid')).text, /@2: Falou mal do Bot. Advertência \*1 de 3/);
  await tagging('/perdoar @2', '2@lid');
  await tagging('/adv @2', '2@lid');
  assert.match((await tagging('/adv @2', '2@lid')).text, /2 de 3/);
  assert.deepEqual(removed, []);
  assert.match((await tagging('/adv @2', '2@lid')).text, /3 de 3[^]*removido/);
  assert.deepEqual(removed, ['2@lid']);
  assert.match((await tagging('/adv @2', '2@lid')).text, /1 de 3/, 'se voltar, começa do zero');
});

test('/mute: apaga tudo, inclusive comandos, até acabar', async (t) => {
  const { tagging, chatter, wait, deleted, chat } = moderated(t);
  assert.match((await tagging('/mute @2 8d', '2@lid')).text, /máximo/);
  assert.match((await tagging('/mute @2 5m', '2@lid')).text, /por 5 min/);
  for (const text of ['oi', '/saldo']) assert.deepEqual(await chatter(text, 2), [''], 'só apaga');
  assert.equal(deleted(), 2);
  assert.equal(store.activityOf(chat, '2@lid'), undefined, 'apagada não conta');
  assert.deepEqual(await chatter('oi', 3), []);
  wait(5 * 60_000);
  assert.deepEqual(await chatter('voltei', 2), []);
  await tagging('/mute @2', '2@lid');
  assert.match((await tagging('/desmute @2', '2@lid')).text, /pode falar/);
  assert.deepEqual(await chatter('oi', 2), []);
});

test('/antilink: apaga, adverte, e admin passa', async (t) => {
  const { say, chatter, removed, deleted } = moderated(t);
  assert.match((await say('/antilink')).text, /desligado/);
  assert.deepEqual(await chatter('https://x.y', 2), []);
  await say('/antilink on');
  assert.match((await chatter('https://x.y', 2))[1]!, /mandou link. Advertência \*1 de 3/);
  assert.match((await chatter('/ https://x.y', 2))[1]!, /2 de 3/, 'prefixo não engana');
  assert.deepEqual(await chatter('https://x.y', 1), [], 'admin pode');
  assert.match((await chatter('www.x.y', 2))[1]!, /removido/);
  assert.deepEqual([deleted(), removed], [3, ['2@lid']]);
  await say('/antilink convites');
  assert.deepEqual(await chatter('https://x.y', 3), []);
  await say('/antilink off');
  assert.deepEqual(await chatter('chat.whatsapp.com/abc', 3), []);
});

test('/antiflood: um aviso, e nada durante um jogo', async (t) => {
  const { say, chatter, wait } = moderated(t);
  await say('/antiflood on');
  const replies: string[] = [];
  for (let i = 0; i < 12; i++) replies.push(...(await chatter('spam', 2)));
  assert.equal(replies.filter((text) => /Calma/.test(text)).length, 1);
  assert.equal(replies.filter((text) => text === '').length, 4);
  wait(2 * 60_000 + 1);
  assert.deepEqual(await chatter('oi', 2), []);
  for (let i = 0; i < 8; i++) {
    assert.deepEqual(await chatter('devagar', 3), []);
    wait(2_000);
  }
  await say('/charada');
  for (let i = 0; i < 12; i++) assert.deepEqual(await chatter('zzz', 4), []);
});

test('/bloqcmd: por qualquer nome, e não bloqueia a si mesmo', async (t) => {
  const { say } = setup(t);
  assert.match((await say('/bloqcmd x1')).text, /\/duelo\* bloqueado/);
  assert.equal((await say('/duelar')).text, '🚫');
  assert.match((await say('/bloqcmd')).text, /Bloqueados: \/duelo/);
  assert.match((await say('/bloqcmd /bloqcmd')).text, /não dá pra bloquear/);
  assert.match((await say('/bloqcmd nada')).text, /Não conheço/);
  assert.match((await say('/desbloqcmd /duelo')).text, /liberado/);
  assert.match((await say('/duelo')).text, /Usa assim/);
});

test('/bemvindo e /regras', async (t) => {
  const { say, sock, chat, sent } = setup(t);
  await welcome(sock, chat, ['2@lid']);
  assert.equal(sent.length, 0, 'começa desligado');
  await say('/bemvindo on');
  await welcome(sock, chat, ['5522@s.whatsapp.net', '3@lid', BOT]);
  assert.match(sent.at(-1)!.text, /Fala, @2, @3! Chegou no \*Teste\*. Manda \*\/menu\*/);
  await say('/bemvindo Oi {nome}!\nLeia as Regras');
  await welcome(sock, chat, ['2@lid']);
  assert.equal(sent.at(-1)!.text, 'Oi @2!\nLeia as Regras');
  await say('/bemvindo off');
  const before = sent.length;
  await welcome(sock, chat, ['2@lid']);
  assert.equal(sent.length, before);

  assert.match((await say('/regras', from(2))).text, /não tem regras/);
  await say('/regras 1. Sem Áudio longo\n2. Respeito');
  assert.match((await say('/regras', from(2))).text, /1\. Sem Áudio longo\n2\. Respeito/);
  await say('/regras apagar');
  assert.match((await say('/regras')).text, /não tem regras/);
});

test('/marcar: todos menos o bot, com intervalo', async (t) => {
  const { say, wait } = setup(t);
  const { text, mentions } = await say('/marcar Futebol hoje!');
  assert.match(text, /\*Futebol hoje!\*/);
  assert.deepEqual(mentions, ['1@lid', '2@lid', '3@lid', '4@lid']);
  assert.match((await say('/marcar')).text, /Espera 4 min/);
  wait(5 * 60_000);
  assert.match((await say('/marcar')).text, /Atenção, grupo/);
});

test('/afk: avisa quem chama, sem repetir, e sai ao falar', async (t) => {
  const { say, chatter, wait, sock, chat, sent } = setup(t);
  await say('/afk Tomando Banho', from(2));
  const { handleMessage } = await import('../src/router.js');
  const mention = async (jid: string) => {
    const before = sent.length;
    const message = { extendedTextMessage: { text: 'cadê', contextInfo: { mentionedJid: [jid] } } };
    await handleMessage(sock, { key: { remoteJid: chat, participant: '3@lid', id: 'x' }, message, messageTimestamp: Date.now() / 1000 } as never);
    return sent.slice(before).map(({ text }) => text);
  };
  wait(3 * 60_000);
  assert.deepEqual(await mention('4@lid'), []);
  assert.deepEqual(await mention('5522@s.whatsapp.net'), ['😴 Ana está ausente há 3 min: Tomando Banho']);
  assert.deepEqual(await mention('2@lid'), []);
  wait(10 * 60_000);
  assert.equal((await mention('2@lid')).length, 1);
  assert.deepEqual(await chatter('voltei', 2), ['👋']);
  assert.deepEqual(await chatter('oi', 2), []);
  wait(10 * 60_000);
  assert.deepEqual(await mention('2@lid'), []);
});

test('/lista: abrir, responder, mudar de ideia e fechar', async (t) => {
  const { say } = setup(t);
  assert.match((await say('/vou')).text, /Não tem lista/);
  assert.match((await say('/lista')).text, /Não tem lista/);
  assert.match((await say('/lista Churrasco Sábado', from(2))).text, /\*Churrasco Sábado\*/);
  assert.match((await say('/lista outra')).text, /Já tem uma lista/);
  assert.equal((await say('/vou', from(3))).text, '✅');
  await say('/vou', from(4));
  assert.equal((await say('/nãovou', from(4))).text, '❌');
  assert.match((await say('/lista')).text, /Vão \(1\): Ana\n❌ Não vão \(1\): Ana/);
  assert.match((await say('/lista fechar', from(3))).text, /Só quem criou/);
  assert.match((await say('/lista fechar', from(2))).text, /Vão \(1\)[^]*Lista fechada/);
  await say('/lista Nova');
  assert.match((await say('/lista')).text, /Vão \(0\)/);
});

test('/enquete: formatos e limites', async (t) => {
  const { say } = setup(t);
  assert.equal((await say('/enquete Onde vai ser? Bar, Casa do João,Praia')).text, 'Onde vai ser?\nBar\nCasa do João\nPraia');
  assert.equal((await say('/enquete Hoje, sim? ou não | Sim | Não | Sim')).text, 'Hoje, sim? ou não\nSim\nNão');
  assert.equal((await say('/enquete Vamos?\nBora\nNem')).text, 'Vamos?\nBora\nNem');
  assert.match((await say('/enquete Vamos?')).text, /Usa assim/);
  assert.match((await say(`/enquete Qual? ${Array.from({ length: 13 }, (_, i) => i).join(',')}`)).text, /12 opções/);
});

test('datas e durações', (t) => {
  // 26/12/2030, 12:00 em Brasília.
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2030-12-26T15:00:00Z') });
  const at = (text: string) => {
    const when = parseWhen(text.split(' '));
    return when && [new Date(when.at).toISOString().slice(0, 16), text.split(' ').slice(when.used).join(' ')];
  };
  assert.deepEqual(at('10m bolo'), ['2030-12-26T15:10', 'bolo']);
  assert.deepEqual(at('em 2h Ligar'), ['2030-12-26T17:00', 'Ligar']);
  assert.deepEqual(at('18:30 futebol'), ['2030-12-26T21:30', 'futebol']);
  assert.deepEqual(at('às 9h15 café'), ['2030-12-27T12:15', 'café'], 'já passou, então é amanhã');
  assert.deepEqual(at('amanhã às 8:00 médico'), ['2030-12-27T11:00', 'médico']);
  assert.deepEqual(at('amanhã a reunião'), ['2030-12-27T12:00', 'a reunião']);
  assert.deepEqual(at('dia 31/12 23:59 virada'), ['2031-01-01T02:59', 'virada']);
  assert.deepEqual(at('25/12 ligar'), ['2031-12-25T12:00', 'ligar']);
  for (const bad of ['', 'bolo', '31/02 x', '25:00 x', '0m x', '29/02 x']) assert.equal(at(bad), undefined, bad);
  assert.deepEqual(['25/12', '1/2', '29/02', '30/02', '12-25', undefined].map(parseDayMonth), ['12-25', '02-01', '02-29', undefined, undefined, undefined]);
  assert.deepEqual([30_000, 90_000, 3_600_000, 5_400_000, 86_400_000, 200_000_000].map(formatDuration), ['menos de 1 min', '1 min', '1h', '1h30', '1 dia', '2 dias']);
});

test('/lembrete: criar, listar, apagar e entregar uma vez', async (t) => {
  const { say, wait, sock, sent } = setup(t);
  await sendReminders({ sendMessage: async () => {}, groupMetadata: async () => ({ participants: [] }) } as unknown as WASocket);
  assert.match((await say('/lembrete')).text, /Usa assim/);
  assert.match((await say('/lembrete 10m')).text, /Usa assim/);
  assert.match((await say('/lembrete 10m Tirar o Bolo')).text, /Combinado, 26\/12 às 12:10: Tirar o Bolo/);
  await say('/lembrete 1h outro');
  assert.match((await say('/lembretes')).text, /1\. 26\/12 às 12:10: Tirar o Bolo\n2\./);
  assert.match((await say('/lembretes', from(2))).text, /não tem lembretes/);
  assert.match((await say('/lembrete apagar 2')).text, /apagado: outro/);
  assert.match((await say('/lembrete apagar 2')).text, /Qual\?/);

  const before = sent.length;
  await sendReminders(sock);
  assert.equal(sent.length, before, 'ainda não é hora');
  wait(10 * 60_000);
  await sendReminders({ ...sock, sendMessage: async () => assert.fail('sem internet') } as unknown as WASocket).catch(() => {});
  await sendReminders(sock);
  await sendReminders(sock);
  assert.equal(sent.length, before + 1, 'tenta de novo se falhou, e só entrega uma vez');
  assert.deepEqual({ text: sent.at(-1)!.text, mentions: sent.at(-1)!.mentions }, { text: '⏰ @1, lembrete: *Tirar o Bolo*', mentions: ['1@lid'] });
});

test('/niver: guarda, lista e dá parabéns uma vez, depois das 9h', async (t) => {
  const { say, sock, sent, setTime } = setup(t);
  assert.match((await say('/niver 31/02')).text, /Usa assim/);
  assert.match((await say('/niver 28/12')).text, /28\/12/);
  await say('/niver 28/12', from(3));
  assert.match((await say('/nivers')).text, /28\/12: Ana\n28\/12: Ana/);
  assert.match((await say('/niver apagar', from(4))).text, /nem sabia/);

  const before = sent.length;
  setTime('12-28T03:30:00');
  await sendBirthdays(sock);
  assert.equal(sent.length, before, 'meia-noite e meia ainda não');
  setTime('12-28T12:01:00');
  await sendBirthdays(sock);
  await sendBirthdays(sock);
  assert.equal(sent.length, before + 1);
  assert.match(sent.at(-1)!.text, /aniversário de @1 e @3! Parabéns/);
});
