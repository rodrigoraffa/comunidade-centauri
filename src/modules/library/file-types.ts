/**
 * Tipos de arquivo aceitos na Biblioteca e nos Makers e verificação do conteúdo
 * real (assinatura dos primeiros bytes), sem confiar na extensão nem no tipo
 * informado pelo navegador. Vídeos não entram: só link do YouTube (regra aprovada).
 */

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export const FILE_TYPE_INFO = {
  pdf: { label: "PDF", extensions: ["pdf"] },
  docx: { label: "Word", extensions: ["docx"] },
  pptx: { label: "PowerPoint", extensions: ["pptx"] },
  xlsx: { label: "Excel", extensions: ["xlsx"] },
  stl: { label: "STL (impressão 3D)", extensions: ["stl"] },
  png: { label: "Imagem PNG", extensions: ["png"] },
  jpeg: { label: "Imagem JPEG", extensions: ["jpg", "jpeg"] },
  webp: { label: "Imagem WebP", extensions: ["webp"] },
  gif: { label: "Imagem GIF", extensions: ["gif"] },
  zip: { label: "Arquivo ZIP", extensions: ["zip"] },
} as const;

export type AllowedFileType = keyof typeof FILE_TYPE_INFO;

export const ACCEPT_ATTRIBUTE = Object.values(FILE_TYPE_INFO)
  .flatMap((i) => i.extensions.map((e) => `.${e}`))
  .join(",");

export function extensionOf(name: string): string {
  const m = /\.([A-Za-z0-9]{1,8})$/.exec(name);
  return m ? m[1]!.toLowerCase() : "";
}

/** Tipo esperado pela extensão do nome, ou null se a extensão não é aceita. */
export function typeFromName(name: string): AllowedFileType | null {
  const ext = extensionOf(name);
  for (const [type, info] of Object.entries(FILE_TYPE_INFO)) {
    if ((info.extensions as readonly string[]).includes(ext)) return type as AllowedFileType;
  }
  return null;
}

const startsWith = (b: Uint8Array, sig: number[], offset = 0) => sig.every((v, i) => b[offset + i] === v);
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

function isZip(b: Uint8Array) {
  return startsWith(b, [0x50, 0x4b, 0x03, 0x04]) || startsWith(b, [0x50, 0x4b, 0x05, 0x06]);
}

/** Arquivos do Office (docx/pptx/xlsx) são ZIP com uma pasta típica. */
function officeFolder(b: Uint8Array): "word" | "ppt" | "xl" | null {
  // Procura o nome da pasta nos primeiros 64 KB (cabeçalhos locais do ZIP).
  const head = ascii(b, 0, Math.min(b.length, 65536));
  if (head.includes("word/")) return "word";
  if (head.includes("ppt/")) return "ppt";
  if (head.includes("xl/")) return "xl";
  return null;
}

function isStl(b: Uint8Array) {
  if (b.length >= 84) {
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const triangles = view.getUint32(80, true);
    if (triangles > 0 && 84 + triangles * 50 === b.length) return true; // binário
  }
  const start = ascii(b, 0, Math.min(b.length, 512)).trimStart().toLowerCase();
  return start.startsWith("solid") && /facet\s+normal/i.test(ascii(b, 0, Math.min(b.length, 4096)));
}

/** Confere se o conteúdo é mesmo do tipo indicado pela extensão. */
export function contentMatches(type: AllowedFileType, b: Uint8Array): boolean {
  switch (type) {
    case "pdf":
      return startsWith(b, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    case "png":
      return startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "jpeg":
      return startsWith(b, [0xff, 0xd8, 0xff]);
    case "gif":
      return ascii(b, 0, 6) === "GIF87a" || ascii(b, 0, 6) === "GIF89a";
    case "webp":
      return ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP";
    case "zip":
      return isZip(b);
    case "docx":
      return isZip(b) && officeFolder(b) === "word";
    case "pptx":
      return isZip(b) && officeFolder(b) === "ppt";
    case "xlsx":
      return isZip(b) && officeFolder(b) === "xl";
    case "stl":
      return isStl(b);
  }
}

export type FileCheck = { ok: true; type: AllowedFileType } | { ok: false; reason: string };

/** Verificação completa: tipo aceito, tamanho e conteúdo. */
export function checkFile(name: string, bytes: Uint8Array): FileCheck {
  const type = typeFromName(name);
  if (!type) return { ok: false, reason: "Tipo de arquivo não aceito. Vídeos entram só como link do YouTube." };
  if (bytes.length === 0) return { ok: false, reason: "O arquivo está vazio." };
  if (bytes.length > MAX_FILE_BYTES) return { ok: false, reason: "O arquivo passa de 50 MB." };
  if (!contentMatches(type, bytes)) return { ok: false, reason: "O conteúdo do arquivo não corresponde à extensão." };
  return { ok: true, type };
}

/** Nome seguro para guardar e para o download (sem caminho, sem caracteres estranhos). */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "arquivo";
  const ext = extensionOf(base);
  const stem = base
    .slice(0, ext ? -(ext.length + 1) : undefined)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return `${stem || "arquivo"}${ext ? `.${ext}` : ""}`;
}

/** Link de vídeo aceito: só YouTube. Devolve o id do vídeo ou null. */
export function youTubeId(url: string): string | null {
  const m = /^https:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{6,20})/.exec(url.trim());
  return m ? m[1]! : null;
}
