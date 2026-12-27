import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import bundledFfmpeg from 'ffmpeg-static';
import sharp from 'sharp';

const SIZE = 512;
const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };
/** Acima disso o WhatsApp pode não mostrar a figurinha. */
const MAX_STATIC_BYTES = 100_000;
const MAX_ANIMATED_BYTES = 500_000;
const FRAME_BYTES = SIZE * SIZE * 4;
const FFMPEG_TIMEOUT_MS = 30_000;
/** Vale para qualquer imagem recebida: uma foto minúscula em bytes pode ser gigante aberta. */
const MAX_PIXELS = 50_000_000;

// O bot precisa caber em um servidor de 512 MB: menos memória vale mais que velocidade.
sharp.cache(false);
sharp.concurrency(1);

export const openImage = (input: Buffer) => sharp(input, { limitInputPixels: MAX_PIXELS });

/** Foto → figurinha 512x512, com as bordas transparentes. */
export async function imageToSticker(input: Buffer): Promise<Buffer> {
  const image = openImage(input).rotate().resize(SIZE, SIZE, { fit: 'contain', background: TRANSPARENT });
  let sticker = Buffer.alloc(0);
  for (const quality of [80, 60, 40, 20]) {
    sticker = await image.clone().webp({ quality }).toBuffer();
    if (sticker.length <= MAX_STATIC_BYTES) break;
  }
  return sticker;
}

/** Do melhor para o mais leve. Usa o primeiro que couber no limite. */
const VIDEO_ATTEMPTS = [
  { fps: 12, seconds: 6, quality: 50 },
  { fps: 10, seconds: 6, quality: 25 },
  { fps: 8, seconds: 5, quality: 10 },
  { fps: 6, seconds: 3, quality: 5 },
];

/** Vídeo ou GIF → figurinha animada com os primeiros segundos. `undefined` se não couber no limite. */
export async function videoToSticker(input: Buffer): Promise<Buffer | undefined> {
  const folder = await mkdtemp(join(tmpdir(), 'bot-video-'));
  try {
    const file = join(folder, 'video');
    await writeFile(file, input);
    for (const { fps, seconds, quality } of VIDEO_ATTEMPTS) {
      const filter = `fps=${fps},scale=${SIZE}:${SIZE}:force_original_aspect_ratio=decrease,format=rgba,pad=${SIZE}:${SIZE}:-1:-1:color=0x00000000`;
      const maxFrames = fps * seconds;
      const frames = await ffmpeg(
        ['-threads', '1', '-t', String(seconds), '-i', file, '-an', '-vf', filter, '-frames:v', String(maxFrames), '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'],
        maxFrames * FRAME_BYTES,
      );
      const count = Math.floor(frames.length / FRAME_BYTES);
      if (count === 0) throw new Error('Vídeo sem imagem');
      const sticker = await sharp(frames, {
        raw: { width: SIZE, height: SIZE * count, channels: 4, pageHeight: SIZE },
        limitInputPixels: false,
      })
        .webp({ quality, loop: 0, delay: Array<number>(count).fill(Math.round(1_000 / fps)), effort: 3 })
        .toBuffer();
      if (sticker.length <= MAX_ANIMATED_BYTES) return sticker;
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Figurinha → foto. Das animadas sai o primeiro quadro. */
export const stickerToImage = (input: Buffer): Promise<Buffer> => openImage(input).png().toBuffer();

/** `maxBytes` já é reservado no começo: juntar os pedaços no fim usaria o dobro da memória. */
function ffmpeg(args: string[], maxBytes: number): Promise<Buffer> {
  // Se o download do ffmpeg falhou no `npm install`, tenta o do sistema.
  const path = bundledFfmpeg as unknown as string | null;
  const command = path && existsSync(path) ? path : 'ffmpeg';
  return new Promise((resolve, reject) => {
    // O arquivo veio de outra pessoa: só pode ler arquivo local, nunca abrir endereço da internet.
    const child = spawn(command, ['-v', 'error', '-nostdin', '-protocol_whitelist', 'file,pipe', ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: FFMPEG_TIMEOUT_MS,
      killSignal: 'SIGKILL',
    });
    const output = Buffer.allocUnsafeSlow(maxBytes);
    let length = 0;
    let errors = '';
    child.stdout.on('data', (chunk: Buffer) => (length += chunk.copy(output, length)));
    child.stderr.on('data', (chunk: Buffer) => (errors = (errors + chunk).slice(-500)));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(output.subarray(0, length)) : reject(new Error(`ffmpeg falhou: ${errors.trim() || code}`))));
  });
}

let queue: Promise<unknown> = Promise.resolve();

/** Uma conversão por vez, para o servidor não ficar sem memória. */
export function oneAtATime<T>(run: () => Promise<T>): Promise<T> {
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}
