import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import opentype from 'opentype.js';
import sharp from 'sharp';
import { openImage } from './convert.js';

const require = createRequire(import.meta.url);
const packageFolder = (name: string) => dirname(require.resolve(`${name}/package.json`));

/** O texto vira desenho com esta fonte, então não depende das fontes do computador. */
const fontFile = readFileSync(join(packageFolder('@fontsource/anton'), 'files/anton-latin-400-normal.woff'));
const font = opentype.parse(fontFile.buffer.slice(fontFile.byteOffset, fontFile.byteOffset + fontFile.byteLength));
const emojiFolder = packageFolder('@twemoji/svg');

/** Só o que a fonte sabe desenhar. Tira emoji, por exemplo. */
const drawable = (text: string) =>
  [...text.replace(/\s+/g, ' ')].filter((char) => char === ' ' || font.charToGlyphIndex(char) > 0).join('').replace(/ +/g, ' ').trim();

type Align = 'left' | 'center' | 'right';

/** Texto como `<path>`, encolhendo para caber em `maxWidth`. */
function textPath(text: string, x: number, y: number, size: number, style: string, options: { maxWidth?: number; align?: Align } = {}): string {
  const clean = drawable(text);
  const width = font.getAdvanceWidth(clean, size);
  const fitted = options.maxWidth && width > options.maxWidth ? (size * options.maxWidth) / width : size;
  const shift = { left: 0, center: 0.5, right: 1 }[options.align ?? 'left'] * font.getAdvanceWidth(clean, fitted);
  // A fonte não fecha os contornos. Sem o Z, falta um lado da borda das letras.
  const outline = font.getPath(clean, x - shift, y, fitted).toPathData(2).replace(/(?!^)M/g, 'ZM');
  return `<path d="${outline}Z" ${style}/>`;
}

/** Quebra o texto no número de linhas que deixa a letra maior. */
function bestLines(text: string, box: number): { lines: string[]; size: number } {
  const words = text.split(' ');
  let best = { lines: [text], size: 0 };
  for (let count = 1; count <= Math.min(words.length, 8); count++) {
    const target = text.length / count;
    const lines: string[] = [''];
    for (const word of words) {
      const line = lines.at(-1)!;
      if (line && lines.length < count && line.length + word.length / 2 > target) lines.push(word);
      else lines[lines.length - 1] = line ? `${line} ${word}` : word;
    }
    const widest = Math.max(...lines.map((line) => font.getAdvanceWidth(line, 100)));
    const size = Math.min((box / widest) * 100, box / (lines.length * 1.25));
    if (size > best.size) best = { lines, size };
  }
  return best;
}

/** Figurinha com texto. `undefined` se não sobrar nada que dê para desenhar. */
export async function textSticker(text: string): Promise<Buffer | undefined> {
  const clean = drawable(text.toUpperCase());
  if (!clean) return;
  const { lines, size } = bestLines(clean, 480);
  const lineHeight = size * 1.25;
  const top = 256 - (lines.length * lineHeight) / 2;
  const style = `fill="#fff" stroke="#000" stroke-width="${Math.max(4, size / 9)}" stroke-linejoin="round" paint-order="stroke"`;
  const paths = lines.map((line, i) => textPath(line, 256, top + lineHeight * i + size * 1.05, size, style, { align: 'center' }));
  return render(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">${paths.join('')}</svg>`).webp({ quality: 90 }).toBuffer();
}

const render = (svg: string) => sharp(Buffer.from(svg));

/** Os emojis do texto, um a um. */
export const findEmojis = (text: string): string[] =>
  [...new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }).segment(text)]
    .map(({ segment }) => segment)
    .filter((segment) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(segment));

/** Miolo do SVG do emoji, em uma área de 36x36. */
function emojiArt(emoji: string): string | undefined {
  const codes = [...emoji].map((char) => char.codePointAt(0)!.toString(16));
  const file = [codes, codes.filter((code) => code !== 'fe0f')].map((parts) => join(emojiFolder, `${parts.join('-')}.svg`)).find(existsSync);
  return file && readFileSync(file, 'utf8').replace(/^[^]*?<svg[^>]*>/, '').replace('</svg>', '');
}

const FACE = /^<(?:circle|path)[^>]*fill="#FFCC4D"[^>]*\/>/;

/** Mistura dois emojis. `undefined` se não tiver o desenho de um deles. */
export async function mixEmojis(first: string, second: string): Promise<Buffer | undefined> {
  const [a, b] = [emojiArt(first), emojiArt(second)];
  if (!a || !b) return;
  const [faceA, faceB] = [FACE.exec(a)?.[0], FACE.exec(b)?.[0]];

  let art: string;
  if (faceA && faceB) {
    // Olhos do primeiro com a boca do segundo.
    const half = (id: string, y: number) => `<clipPath id="${id}"><rect x="-4" y="${y}" width="44" height="23"/></clipPath>`;
    art = `${half('top', -4)}${half('bottom', 19)}${faceA}<g clip-path="url(#top)">${a.slice(faceA.length)}</g><g clip-path="url(#bottom)">${b.slice(faceB.length)}</g>`;
  } else if (faceA || faceB) {
    // A cara de um no corpo do outro.
    const face = faceA ? a.slice(faceA.length) : b.slice(faceB!.length);
    art = `${faceA ? b : a}<g transform="translate(5.4 6.4) scale(.7)">${face}</g>`;
  } else {
    art = `${a}<g transform="translate(16 16) scale(.6)">${b}</g>`;
  }
  return render(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="-1 -1 38 38">${art}</svg>`).webp({ quality: 90 }).toBuffer();
}

const photo = (input: Buffer, width: number, height: number) =>
  openImage(input).rotate().resize(width, height, { fit: 'cover', position: 'attention' });

/** Carta de jogador, com os atributos em volta da foto. */
export async function playerCard(input: Buffer, name: string, overall: number, stats: { label: string; value: number }[]): Promise<Buffer> {
  const dark = 'fill="#3b2a08"';
  const background = render(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="900">
    <defs><linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbe7a1"/><stop offset=".5" stop-color="#d9a93a"/><stop offset="1" stop-color="#f6d77a"/></linearGradient></defs>
    <rect width="640" height="900" rx="48" fill="#3b2a08"/><rect x="12" y="12" width="616" height="876" rx="38" fill="url(#gold)"/>
    <path d="M12 520 L628 330 V560 L12 750 Z" fill="#fff" opacity=".18"/></svg>`);
  const mask = Buffer.from('<svg width="420" height="420"><rect width="420" height="420" rx="36"/></svg>');
  const portrait = await photo(input, 420, 420).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
  const cells = stats.map(({ label, value }, i) => {
    const [x, y] = [110 + (i % 3) * 165, 710 + Math.floor(i / 3) * 85];
    return textPath(String(value), x, y, 52, dark) + textPath(label, x + 62, y, 34, 'fill="#3b2a08" opacity=".75"');
  });
  const text = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="900">
    ${textPath(String(overall), 95, 150, 110, dark, { align: 'center' })}${textPath('GERAL', 95, 195, 30, dark, { align: 'center' })}
    ${textPath(name.toUpperCase(), 320, 610, 88, dark, { align: 'center', maxWidth: 540 })}
    <rect x="80" y="635" width="480" height="4" ${dark} opacity=".5"/>${cells.join('')}</svg>`;
  return background.composite([{ input: portrait, left: 180, top: 70 }, { input: Buffer.from(text) }]).png().toBuffer();
}

/** Capa de revista com três manchetes. */
export async function magazineCover(input: Buffer, title: string, name: string, headlines: string[]): Promise<Buffer> {
  const shadow = 'stroke="#000" stroke-opacity=".55" stroke-width="7" stroke-linejoin="round" paint-order="stroke"';
  const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960">
    <defs><linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-opacity=".5"/><stop offset=".3" stop-opacity="0"/><stop offset=".55" stop-opacity=".1"/><stop offset="1" stop-opacity=".85"/></linearGradient></defs>
    <rect width="720" height="960" fill="url(#shade)"/>
    ${textPath(title.toUpperCase(), 360, 195, 170, `fill="#ffdd33" ${shadow}`, { align: 'center', maxWidth: 660 })}
    ${textPath(name.toUpperCase(), 40, 720, 90, `fill="#fff" ${shadow}`, { maxWidth: 640 })}
    ${headlines.map((line, i) => textPath(line, 40, 785 + i * 56, 38, `fill="${i ? '#fff' : '#ffdd33'}" ${shadow}`, { maxWidth: 640 })).join('')}
    <rect x="20" y="20" width="680" height="920" fill="none" stroke="#ffdd33" stroke-width="6"/></svg>`;
  return photo(input, 720, 960).composite([{ input: Buffer.from(overlay) }]).jpeg({ quality: 88 }).toBuffer();
}
