import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import QRCode from 'qrcode';
import sharp from 'sharp';

/**
 * The two lines printed under the code, in the owner's own words: Latin on the
 * first line, Arabic on the second, reading as one block. Copy his centres read
 * and print, so it is a constant here rather than something composed at run time:
 * changing it is a decision, not a parameter.
 */
export const BRANCH_CARD_LATIN = 'Scan QR';
export const BRANCH_CARD_ARABIC = 'واحجز ميعادك';

/**
 * The mark inside the code, always the STYLEK comb. The artwork carries the art
 * gold; it is swapped for the app's brand gold in memory, so the file on disk
 * stays exactly as the app ships it.
 */
const MARK_PATH = join(__dirname, '..', '..', '..', 'assets', 'brand', 'stylek-mark-gold.svg');
const ART_GOLD = '#C99A52';
const BRAND_GOLD = '#C89A52';

const INK = '#1B1310';
const MUTED = '#6B5B4E';

/** 300 dpi, so the millimetre sizes below are what comes out of a printer. */
const DPI = 300;
const mm = (value: number): number => Math.round((value * DPI) / 25.4);

/** The plate the mark sits on, a little larger than the mark itself. */
const PLATE_OVERLAP = 1.12;

/** The mark inside the code, as a share of the code's width. */
const MARK_SHARE = 0.22;

/**
 * And as a count of the code's own squares. A short address makes a smaller
 * version of the code, where a mark measured only in pixels covers more of the
 * modules and the strictest decoder loses the timing pattern across the middle.
 * Capping it at this many modules keeps the code readable whatever length the
 * address turns out to be: the short slug still scans where the long UUID did.
 */
const MARK_MODULES_MAX = 10;

/**
 * The comb. A missing asset must not take the card down: a code without a mark
 * still books, and that is better than no code at all.
 */
export const stylekMark = (): Buffer | null => {
  try {
    const svg = readFileSync(MARK_PATH, 'utf8');
    return Buffer.from(svg.split(ART_GOLD).join(BRAND_GOLD));
  } catch {
    return null;
  }
};

/**
 * The branch code with the comb inside it.
 *
 * Error correction H, because the mark covers part of the code and the code has
 * to survive being printed and then photographed by a cheap camera. At H this URL
 * is version 8, 49 modules; with the mark at 22% of the width the code still
 * decoded in two independent decoders at every size, blur, tilt and JPEG quality
 * tried, down to a 220px capture. A short slug is a smaller version of the code,
 * so the mark is capped by modules as well as by width.
 */
export const qrWithLogo = async (url: string, options: { size: number; logo?: Buffer | null }): Promise<Buffer> => {
  const { size, logo } = options;
  const plain = await QRCode.toBuffer(url, {
    type: 'png',
    width: size,
    margin: 4,
    errorCorrectionLevel: 'H',
    color: { dark: '#000000ff', light: '#ffffffff' },
  });
  if (!logo) return plain;

  const grid = QRCode.create(url, { errorCorrectionLevel: 'H' }).modules.size;
  const modulePx = size / (grid + 8);
  const markWidth = Math.round(Math.min(size * MARK_SHARE, modulePx * MARK_MODULES_MAX));
  const inset = Math.round(markWidth * 0.06);
  const drawn = await sharp(logo)
    .resize({ width: markWidth - inset * 2, fit: 'inside', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const info = await sharp(drawn).metadata();
  const drawnWidth = info.width ?? markWidth - inset * 2;
  const drawnHeight = info.height ?? markWidth - inset * 2;
  const plateWidth = Math.round((drawnWidth + inset * 2) * PLATE_OVERLAP);
  const plateHeight = Math.round((drawnHeight + inset * 2) * PLATE_OVERLAP);
  const plate = await sharp({
    create: { width: plateWidth, height: plateHeight, channels: 4, background: '#ffffff' },
  })
    .png()
    .toBuffer();

  return sharp(plain)
    .composite([
      { input: plate, left: Math.round((size - plateWidth) / 2), top: Math.round((size - plateHeight) / 2) },
      { input: drawn, left: Math.round((size - drawnWidth) / 2), top: Math.round((size - drawnHeight) / 2) },
    ])
    .png()
    .toBuffer();
};

const escapeXml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The address, split so it fits the card and stays readable when printed. It is
 * cut at the last slash, which keeps the host on one line and the branch on the
 * next: whoever types it can see where one ends and the other begins.
 */
const linkLines = (link: string): string[] => {
  if (link.length <= 44) return [link];
  const cut = link.lastIndexOf('/');
  if (cut <= 0) return [link];
  return [link.slice(0, cut + 1), link.slice(cut + 1)];
};

export type CardInput = {
  /** The centre's name, at the top of the card. */
  title: string;
  /** The centre's own logo for the header, when it has uploaded one. */
  headerLogo?: Buffer | null;
  latin: string;
  arabic: string;
  link: string;
  qrPng: Buffer;
  /** Millimetres across; everything else is sized from it. */
  widthMm?: number;
};

/**
 * The printed card: the centre's name and logo, the code with the comb inside it,
 * his two lines, and the page address as text.
 *
 * Drawn as SVG and rasterised, so the bytes the endpoint returns are the bytes a
 * preview shows. The address is text rather than a picture of text: whoever picks
 * the card up can read it and type it, and it is the page address itself, not a
 * redirect that could stop working.
 */
export const branchCard = async (input: CardInput): Promise<Buffer> => {
  const width = mm(input.widthMm ?? 90);
  const pad = Math.round(width * 0.075);
  const qrSize = width - pad * 2;
  const qr = await sharp(input.qrPng).resize(qrSize, qrSize).png().toBuffer();
  const qrData = `data:image/png;base64,${qr.toString('base64')}`;

  // Header: the centre's logo above its name when it has one, the name alone when
  // it does not. No STYLEK mark here - the comb is already inside the code.
  const titleSize = Math.round(width * 0.05);
  const headerLogoWidth = Math.round(width * 0.16);
  let headerSvg = '';
  let cursor = pad;
  if (input.headerLogo) {
    const logo = await sharp(input.headerLogo)
      .resize({ width: headerLogoWidth, fit: 'inside', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    const info = await sharp(logo).metadata();
    const logoWidth = info.width ?? headerLogoWidth;
    const logoHeight = info.height ?? headerLogoWidth;
    const logoData = `data:image/png;base64,${logo.toString('base64')}`;
    headerSvg += `<image x="${Math.round((width - logoWidth) / 2)}" y="${cursor}" width="${logoWidth}" height="${logoHeight}" xlink:href="${logoData}"/>\n  `;
    cursor += logoHeight + Math.round(titleSize * 0.5);
  }
  const titleY = Math.round(cursor + titleSize);
  headerSvg += `<text x="${width / 2}" y="${titleY}" text-anchor="middle" font-family="Noto Naskh Arabic"
        font-size="${titleSize}" fill="${INK}">${escapeXml(input.title)}</text>`;
  const qrTop = Math.round(titleY + titleSize * 0.9);

  // The two lines read as one block: the Latin line sits directly over the Arabic
  // one, and the Arabic is set larger because Naskh's ink is smaller than a Latin
  // face at the same point size, which is what makes them look like one unit.
  const lineSize = Math.round(width * 0.046);
  const arabicSize = Math.round(lineSize * 1.3);
  const latinY = Math.round(qrTop + qrSize + lineSize * 1.25);
  const arabicY = Math.round(latinY + lineSize * 1.5);
  const linkSize = Math.round(width * 0.03);
  const lines = linkLines(input.link);
  const linkY = Math.round(arabicY + arabicSize * 1.15 + linkSize);
  const height = Math.round(linkY + linkSize * (lines.length - 1) * 1.45 + linkSize * 1.6);

  const linkText = lines
    .map(
      (line, index) =>
        `<text x="${width / 2}" y="${Math.round(linkY + index * linkSize * 1.45)}" text-anchor="middle"` +
        ` font-family="DejaVu Sans Mono, monospace" font-size="${linkSize}" fill="${MUTED}"` +
        ` direction="ltr">${escapeXml(line)}</text>`,
    )
    .join('\n  ');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
     width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#ffffff"/>
  ${headerSvg}
  <image x="${pad}" y="${qrTop}" width="${qrSize}" height="${qrSize}" xlink:href="${qrData}"/>
  <text x="${width / 2}" y="${latinY}" text-anchor="middle" font-family="DejaVu Sans, sans-serif"
        font-size="${lineSize}" font-weight="600" fill="${INK}" direction="ltr">${escapeXml(input.latin)}</text>
  <text x="${width / 2}" y="${arabicY}" text-anchor="middle" font-family="Noto Naskh Arabic"
        font-size="${arabicSize}" fill="${INK}">${escapeXml(input.arabic)}</text>
  ${linkText}
</svg>`;
  // The SVG is already in pixels, so it is rasterised one to one: what the file
  // says is what the card measures at 300 dpi.
  return sharp(Buffer.from(svg)).png().toBuffer();
};
