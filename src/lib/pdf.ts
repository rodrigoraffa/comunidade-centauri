import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

/**
 * Gerador simples de PDF (relatório do assistente e certificados), sem serviço
 * externo e sem custo. Usa as fontes padrão do PDF (Helvetica), que cobrem os
 * acentos do português; caracteres fora do conjunto WinAnsi viram "-".
 */

const NAVY = rgb(0x31 / 255, 0x34 / 255, 0x64 / 255);
const ORANGE = rgb(0xf4 / 255, 0x97 / 255, 0x27 / 255);
const TEXT = rgb(0.13, 0.13, 0.15);
const MUTED = rgb(0.38, 0.38, 0.42);

const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

/** Troca o que a fonte padrão não sabe desenhar. */
export function pdfSafe(text: string): string {
  return text
    .replace(/\r/g, "")
    .replace(/\t/g, "  ")
    .replace(/[≥]/g, ">=")
    .replace(/[≤]/g, "<=")
    .split("")
    .map((c) => (c === "\n" || (c >= " " && c.charCodeAt(0) <= 0xff) || CP1252_EXTRA.has(c) ? c : "-"))
    .join("");
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const para of pdfSafe(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) line = candidate;
      else {
        if (line) lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

export interface ReportPdfOptions {
  title: string;
  subtitle?: string;
  footer: string;
}

/** Documento em retrato (A4) com títulos, parágrafos e listas, quebrando páginas sozinho. */
export class ReportPdf {
  private constructor(
    private readonly doc: PDFDocument,
    private readonly regular: PDFFont,
    private readonly bold: PDFFont,
    private readonly opts: ReportPdfOptions,
  ) {}

  private page!: PDFPage;
  private y = 0;
  private readonly margin = 56;
  private readonly width = 595.28;
  private readonly height = 841.89;

  static async create(opts: ReportPdfOptions) {
    const doc = await PDFDocument.create();
    doc.setTitle(pdfSafe(opts.title));
    doc.setProducer("Comunidade Centauri");
    doc.setCreator("Comunidade Centauri");
    const pdf = new ReportPdf(
      doc,
      await doc.embedFont(StandardFonts.Helvetica),
      await doc.embedFont(StandardFonts.HelveticaBold),
      opts,
    );
    pdf.newPage();
    pdf.cover();
    return pdf;
  }

  private get contentWidth() {
    return this.width - this.margin * 2;
  }

  private newPage() {
    this.page = this.doc.addPage([this.width, this.height]);
    this.page.drawRectangle({ x: 0, y: this.height - 8, width: this.width, height: 8, color: NAVY });
    this.y = this.height - this.margin;
  }

  private ensure(space: number) {
    if (this.y - space < this.margin + 20) this.newPage();
  }

  private cover() {
    this.text(this.opts.title, { font: this.bold, size: 20, color: NAVY, gap: 6 });
    if (this.opts.subtitle) this.text(this.opts.subtitle, { size: 11, color: MUTED, gap: 4 });
    this.page.drawRectangle({ x: this.margin, y: this.y - 4, width: 60, height: 3, color: ORANGE });
    this.y -= 22;
  }

  private text(
    value: string,
    o: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; indent?: number; gap?: number } = {},
  ) {
    const font = o.font ?? this.regular;
    const size = o.size ?? 10.5;
    const indent = o.indent ?? 0;
    const lineHeight = size * 1.4;
    for (const line of wrap(value, font, size, this.contentWidth - indent)) {
      this.ensure(lineHeight);
      this.page.drawText(line, { x: this.margin + indent, y: this.y - size, size, font, color: o.color ?? TEXT });
      this.y -= lineHeight;
    }
    this.y -= o.gap ?? 4;
  }

  heading(value: string) {
    this.ensure(48);
    this.y -= 8;
    this.text(value, { font: this.bold, size: 14, color: NAVY, gap: 6 });
  }

  subheading(value: string) {
    this.ensure(32);
    this.text(value, { font: this.bold, size: 11, gap: 2 });
  }

  paragraph(value: string, muted = false) {
    this.text(value, { color: muted ? MUTED : TEXT, gap: 6 });
  }

  bullets(items: string[]) {
    for (const item of items) {
      const lines = wrap(item, this.regular, 10.5, this.contentWidth - 14);
      this.ensure(14.7 * Math.min(lines.length, 2));
      this.page.drawText("•", { x: this.margin + 2, y: this.y - 10.5, size: 10.5, font: this.regular, color: ORANGE });
      this.text(item, { indent: 14, gap: 3 });
    }
    this.y -= 4;
  }

  async bytes(): Promise<Uint8Array> {
    const pages = this.doc.getPages();
    pages.forEach((p, i) => {
      const footer = pdfSafe(`${this.opts.footer} · página ${i + 1} de ${pages.length}`);
      p.drawText(footer, { x: this.margin, y: 28, size: 8, font: this.regular, color: MUTED });
    });
    return this.doc.save();
  }
}

export interface CertificatePdfData {
  holderName: string;
  body: string;
  code: string;
  validationUrl: string;
  issuedOn: string;
}

/** Certificado em paisagem (A4), com código e endereço de validação. */
export async function certificatePdf(d: CertificatePdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(`Certificado ${d.code}`));
  doc.setProducer("Comunidade Centauri");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const width = 841.89;
  const height = 595.28;
  const page = doc.addPage([width, height]);
  page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: NAVY, borderWidth: 3 });
  page.drawRectangle({ x: 34, y: 34, width: width - 68, height: height - 68, borderColor: ORANGE, borderWidth: 1 });

  const center = (text: string, y: number, font: PDFFont, size: number, color = TEXT) => {
    const t = pdfSafe(text);
    page.drawText(t, { x: (width - font.widthOfTextAtSize(t, size)) / 2, y, size, font, color });
  };
  center("COMUNIDADE CENTAURI", height - 100, bold, 14, ORANGE);
  center("Certificado", height - 150, bold, 36, NAVY);
  center("Certificamos que", height - 200, regular, 13, MUTED);
  center(d.holderName, height - 240, bold, 26, TEXT);

  let y = height - 285;
  for (const line of wrap(d.body, regular, 13, width - 200)) {
    center(line, y, regular, 13);
    y -= 20;
  }
  center(d.issuedOn, 130, regular, 11, MUTED);
  center("Clube de Astronomia Centauri", 108, bold, 11, NAVY);
  center(`Código de validação: ${d.code}`, 72, bold, 10, TEXT);
  center(`Confira a autenticidade em ${d.validationUrl}`, 56, regular, 9, MUTED);
  return doc.save();
}

export interface CampaignCertificatePdfData {
  holderName: string;
  /** Texto do modelo, já com os marcadores trocados. */
  body: string;
  campaignTitle: string;
  code: string;
  validationUrl: string;
  issuedOn: string;
  signerName: string;
  signerRole: string;
  /** Menção à colaboração (ex.: IASC), conforme as regras de uso da marca. Vazio: não aparece. */
  partnerLine: string | null;
  /** Logo do Clube (PNG), opcional. */
  logoPng?: Uint8Array | null;
}

/** Certificado de participação da Defesa Planetária (D-046), A4 paisagem. */
export async function campaignCertificatePdf(d: CampaignCertificatePdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(`Certificado ${d.code}`));
  doc.setProducer("Comunidade Centauri");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const width = 841.89;
  const height = 595.28;
  const page = doc.addPage([width, height]);
  const SPACE = rgb(0x0c / 255, 0x16 / 255, 0x33 / 255);
  const BLUE = rgb(0x1f / 255, 0x3a / 255, 0x7d / 255);
  page.drawRectangle({ x: 0, y: height - 96, width, height: 96, color: SPACE });
  page.drawRectangle({ x: 0, y: height - 100, width, height: 4, color: ORANGE });
  page.drawRectangle({ x: 24, y: 24, width: width - 48, height: height - 48, borderColor: BLUE, borderWidth: 2 });

  if (d.logoPng) {
    try {
      const img = await doc.embedPng(d.logoPng);
      const s = 64 / img.height;
      page.drawImage(img, { x: 48, y: height - 82, width: img.width * s, height: 64 });
    } catch {
      // Logo opcional: sem ele, o certificado sai do mesmo jeito.
    }
  }
  const center = (text: string, y: number, font: PDFFont, size: number, color = TEXT) => {
    const t = pdfSafe(text);
    page.drawText(t, { x: (width - font.widthOfTextAtSize(t, size)) / 2, y, size, font, color });
  };
  center("DEFESA PLANETÁRIA", height - 50, bold, 22, rgb(1, 1, 1));
  center("Comunidade Centauri · Clube de Astronomia Centauri", height - 72, regular, 11, ORANGE);

  center("Certificado de Participação", height - 150, bold, 30, BLUE);
  center("Certificamos que", height - 190, regular, 13, MUTED);
  center(d.holderName, height - 228, bold, 26, TEXT);
  let y = height - 266;
  for (const line of wrap(d.body, regular, 13, width - 200)) {
    center(line, y, regular, 13);
    y -= 20;
  }
  if (d.partnerLine) {
    y -= 6;
    center(d.partnerLine, y, bold, 11, BLUE);
  }

  if (d.signerName) {
    const lineW = 220;
    page.drawLine({
      start: { x: (width - lineW) / 2, y: 148 },
      end: { x: (width + lineW) / 2, y: 148 },
      thickness: 0.8,
      color: MUTED,
    });
    center(d.signerName, 132, bold, 11, TEXT);
    if (d.signerRole) center(d.signerRole, 118, regular, 10, MUTED);
  }
  center(d.issuedOn, 92, regular, 10, MUTED);
  center(`Código de validação: ${d.code}`, 62, bold, 10, TEXT);
  center(`Confira a autenticidade em ${d.validationUrl}`, 48, regular, 9, MUTED);
  center(
    "Certificado de participação em atividade de ciência cidadã; não é certificação da NASA nem da IASC.",
    34,
    regular,
    7,
    MUTED,
  );
  return doc.save();
}
