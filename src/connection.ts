import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  type WASocket,
} from 'baileys';
import { pino } from 'pino';
import qrcode from 'qrcode-terminal';
import { config } from './config.js';
import { welcome } from './group/moderation.js';
import { cachedMetadata, forgetGroup } from './members.js';
import { handleMessage } from './router.js';
import { setSchedulerSocket } from './scheduler.js';
import { setAsideSession } from './session.js';

const MAX_RETRY_MS = 60_000;
const logger = pino({ level: process.env.LOG_LEVEL ?? 'silent' });

/** Nestes casos reconectar não resolve: alguém precisa agir. */
const FATAL: Record<number, string> = {
  [DisconnectReason.loggedOut]: 'O WhatsApp encerrou a sessão. Ligue o bot de novo para parear outra vez.',
  [DisconnectReason.forbidden]: 'O WhatsApp recusou o acesso. O número pode ter sido banido.',
  [DisconnectReason.connectionReplaced]: 'O bot foi aberto em outro lugar com a mesma sessão. Deixe só um rodando.',
};

/** Tempo para o Baileys terminar de gravar a sessão no disco. */
const SAVE_MS = 1_000;

export async function startBot(): Promise<{ stop(): Promise<void> }> {
  // Lida uma vez só: reler do disco ao reconectar poderia pegar um arquivo ainda não salvo.
  const { state, saveCreds } = await useMultiFileAuthState(config.authPath);
  let failures = 0;
  let current: WASocket | undefined;
  let stopping = false;

  async function connect(): Promise<void> {
    // Um pareamento que não terminou deixa `me` preenchido, e o login seguinte falharia.
    if (!state.creds.account) state.creds.me = undefined;

    const { version } = await fetchLatestBaileysVersion();
    const sock = makeWASocket({
      version,
      auth: state,
      logger,
      browser: Browsers.ubuntu('Chrome'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      cachedGroupMetadata: cachedMetadata,
    });
    current = sock;
    let codeRequested = false;

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      if (qr && !config.phoneNumber) {
        console.log('\nEscaneie em WhatsApp > Aparelhos conectados > Conectar aparelho:\n');
        qrcode.generate(qr, { small: true });
      } else if (qr && !codeRequested) {
        codeRequested = true;
        try {
          const code = await sock.requestPairingCode(config.phoneNumber);
          console.log(`\nCódigo de pareamento: ${code.slice(0, 4)}-${code.slice(4)}`);
          console.log('Digite em WhatsApp > Aparelhos conectados > Conectar com número de telefone\n');
        } catch (error) {
          console.error('Não consegui gerar o código de pareamento:', describe(error));
          console.error('Confira o PHONE_NUMBER, ou deixe vazio para usar QR code.');
        }
      }

      if (connection === 'open') {
        failures = 0;
        setSchedulerSocket(sock);
        console.log(`✅ Conectado como ${sock.user?.id}`);
      }

      if (connection === 'close') {
        setSchedulerSocket(undefined);
        if (stopping) return;
        const status = statusOf(lastDisconnect?.error);
        const fatal = status === undefined ? undefined : FATAL[status];
        if (fatal) {
          console.error(`❌ ${fatal}`);
          if (status === DisconnectReason.loggedOut) setAsideSession(config.authPath);
          process.exit(config.logoutExitCode);
        }
        // 515 é normal: o WhatsApp pede para reabrir a conexão logo após parear.
        const delay = status === DisconnectReason.restartRequired ? 0 : Math.min(1_000 * 2 ** failures++, MAX_RETRY_MS);
        console.log(`Conexão caiu (${describe(lastDisconnect?.error)}). Reconectando em ${delay / 1000}s...`);
        setTimeout(connect, delay);
      }
    });

    sock.ev.on('group-participants.update', ({ id, participants, action }) => {
      forgetGroup(id);
      if (action === 'add') {
        welcome(sock, id, participants.map((person) => person.id)).catch((error) => console.error('Erro nas boas-vindas:', error));
      }
    });
    sock.ev.on('groups.update', (groups) => groups.forEach(({ id }) => forgetGroup(id)));

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return;
      for (const msg of messages) {
        try {
          await handleMessage(sock, msg);
        } catch (error) {
          console.error('Erro ao processar mensagem:', error);
        }
      }
    });
  }

  await connect();
  return {
    async stop() {
      stopping = true;
      await current?.end(undefined);
      await new Promise((resolve) => setTimeout(resolve, SAVE_MS));
    },
  };
}

/** O Baileys usa erros do @hapi/boom, que guardam o código em output.statusCode. */
function statusOf(error: unknown): number | undefined {
  return (error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : 'sem detalhes';
}
