/**
 * Logo de organização: só PNG, JPEG ou WebP, até 1 MB, com o conteúdo conferido
 * pelos primeiros bytes (não confia na extensão nem no tipo informado pelo navegador).
 * SVG fica de fora porque pode conter script.
 */

export const MAX_LOGO_BYTES = 1024 * 1024;

export const LOGO_ACCEPT = ".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp";

export const LOGO_TYPES = {
  png: { ext: "png", contentType: "image/png" },
  jpeg: { ext: "jpg", contentType: "image/jpeg" },
  webp: { ext: "webp", contentType: "image/webp" },
} as const;

export type LogoType = keyof typeof LOGO_TYPES;

export type LogoCheck = { ok: true; type: LogoType } | { ok: false; reason: string };

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

/** Tipo real da imagem pelos primeiros bytes, ou null. */
export function detectLogoType(b: Uint8Array): LogoType | null {
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "jpeg";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "webp";
  return null;
}

export function checkLogo(bytes: Uint8Array): LogoCheck {
  if (bytes.length === 0) return { ok: false, reason: "O arquivo do logo está vazio." };
  if (bytes.length > MAX_LOGO_BYTES) return { ok: false, reason: "O logo passa de 1 MB. Use uma imagem menor." };
  const type = detectLogoType(bytes);
  if (!type) return { ok: false, reason: "O logo precisa ser uma imagem PNG, JPEG ou WebP." };
  return { ok: true, type };
}

// ---------------------------------------------------------------------------
// Remoção de metadados (EXIF, XMP, textos): o logo é público e uma foto pode
// carregar a localização de onde foi tirada (SECURITY_PRIVACY_LGPD.md).
// ---------------------------------------------------------------------------

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

/** JPEG sem segmentos APP1 (EXIF/XMP) e APP13 (IPTC). */
function stripJpeg(b: Uint8Array): Uint8Array | null {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === undefined) return null;
    if (marker === 0xff) {
      i += 1; // bytes de preenchimento
      continue;
    }
    if (marker === 0xd9) return concat([...parts, b.subarray(i, i + 2)]);
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      parts.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 4 > b.length) return null;
    const len = (b[i + 2]! << 8) | b[i + 3]!;
    if (len < 2 || i + 2 + len > b.length) return null;
    if (marker === 0xda) return concat([...parts, b.subarray(i)]); // início dos dados da imagem
    if (marker !== 0xe1 && marker !== 0xed) parts.push(b.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return null;
}

const PNG_DROP = new Set(["eXIf", "tEXt", "zTXt", "iTXt"]);

/** PNG sem blocos de EXIF e de texto. */
function stripPng(b: Uint8Array): Uint8Array | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= b.length) {
    const len = view.getUint32(i);
    const end = i + 12 + len;
    if (end > b.length) return null;
    const type = ascii(b, i + 4, i + 8);
    if (!PNG_DROP.has(type)) parts.push(b.subarray(i, end));
    i = end;
    if (type === "IEND") return concat(parts);
  }
  return null;
}

/** WebP sem blocos EXIF e XMP (e com os avisos correspondentes desligados no VP8X). */
function stripWebp(b: Uint8Array): Uint8Array | null {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const parts: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const fourcc = ascii(b, i, i + 4);
    const size = view.getUint32(i + 4, true);
    const end = i + 8 + size + (size % 2);
    if (i + 8 + size > b.length) return null;
    const chunk = b.slice(i, Math.min(end, b.length));
    if (fourcc === "VP8X" && size >= 1) chunk[8] = chunk[8]! & ~0x0c;
    if (fourcc !== "EXIF" && fourcc !== "XMP ") parts.push(chunk);
    i = end;
  }
  const body = concat(parts);
  const header = new Uint8Array(12);
  header.set(b.subarray(0, 12));
  new DataView(header.buffer).setUint32(4, body.length + 4, true);
  return concat([header, body]);
}

/** Cópia da imagem sem metadados, ou null se a estrutura do arquivo estiver corrompida. */
export function stripLogoMetadata(type: LogoType, bytes: Uint8Array): Uint8Array | null {
  if (type === "jpeg") return stripJpeg(bytes);
  if (type === "png") return stripPng(bytes);
  return stripWebp(bytes);
}

/** Caminho no bucket a partir do tipo da imagem real. */
export function logoPathFor(id: string, type: LogoType): string {
  return `org-logos/${id}.${LOGO_TYPES[type].ext}`;
}

/** Tipo de conteúdo pelo caminho guardado. */
export function logoContentType(path: string): string {
  if (path.endsWith(".png")) return LOGO_TYPES.png.contentType;
  if (path.endsWith(".webp")) return LOGO_TYPES.webp.contentType;
  return LOGO_TYPES.jpeg.contentType;
}

/** Endereço público da imagem; a parte final do caminho muda quando o logo muda (evita cache velho). */
export function logoUrl(slug: string, logoPath: string | null): string | null {
  if (!logoPath) return null;
  const version = logoPath.slice("org-logos/".length, "org-logos/".length + 8);
  return `/o/${encodeURIComponent(slug)}/logo?v=${version}`;
}
