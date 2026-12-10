import { describe, expect, it } from "vitest";
import {
  checkLogo,
  detectLogoType,
  logoContentType,
  logoPathFor,
  logoUrl,
  MAX_LOGO_BYTES,
  stripLogoMetadata,
} from "./logo";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const gif = new TextEncoder().encode("GIF89a......");

describe("logo de organização", () => {
  it("reconhece PNG, JPEG e WebP pelo conteúdo", () => {
    expect(detectLogoType(png)).toBe("png");
    expect(detectLogoType(jpeg)).toBe("jpeg");
    expect(detectLogoType(webp)).toBe("webp");
  });

  it("recusa SVG, GIF, arquivo vazio e arquivo grande", () => {
    expect(checkLogo(svg)).toMatchObject({ ok: false });
    expect(checkLogo(gif)).toMatchObject({ ok: false });
    expect(checkLogo(new Uint8Array())).toMatchObject({ ok: false });
    const big = new Uint8Array(MAX_LOGO_BYTES + 1);
    big.set(png);
    expect(checkLogo(big)).toEqual({ ok: false, reason: "O logo passa de 1 MB. Use uma imagem menor." });
  });

  it("aceita imagem válida no limite de tamanho", () => {
    const max = new Uint8Array(MAX_LOGO_BYTES);
    max.set(png);
    expect(checkLogo(max)).toEqual({ ok: true, type: "png" });
  });

  it("monta caminho, tipo de conteúdo e endereço com versão", () => {
    const id = "0b9c2d3e-1111-4222-8333-444455556666";
    const path = logoPathFor(id, "jpeg");
    expect(path).toBe(`org-logos/${id}.jpg`);
    expect(logoContentType(path)).toBe("image/jpeg");
    expect(logoContentType(logoPathFor(id, "webp"))).toBe("image/webp");
    expect(logoUrl("clube-centauri", path)).toBe("/o/clube-centauri/logo?v=0b9c2d3e");
    expect(logoUrl("clube-centauri", null)).toBeNull();
  });

  describe("remoção de metadados", () => {
    // Imagens 4x4 geradas com EXIF (campo "Make" = CameraTest).
    const fixtures = {
      jpeg: "/9j/4AAQSkZJRgABAQAAAQABAAD/4QAuRXhpZgAATU0AKgAAAAgAAQEPAAIAAAALAAAAGgAAAABDYW1lcmFUZXN0AAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDzmiiivojzj//Z",
      png: "iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAJmVYSWZNTQAqAAAACAABAQ8AAgAAAAsAAAAaAAAAAENhbWVyYVRlc3QAAOsHOkMAAAAVSURBVHheY5S3qmWAASY4i4EBDwcAKnIA3lCDOucAAAAASUVORK5CYII=",
      webp: "UklGRnYAAABXRUJQVlA4WAoAAAAIAAAAAwAAAwAAVlA4ICoAAACQAQCdASoEAAQAAUAmJaACdLoAA5gA/vgEP/8lP67vKLnu+6DLOGcwAABFWElGJgAAAE1NACoAAAAIAAEBDwACAAAACwAAABoAAAAAQ2FtZXJhVGVzdAAA",
    } as const;
    const has = (b: Uint8Array, text: string) => Buffer.from(b).includes(Buffer.from(text));

    for (const type of ["jpeg", "png", "webp"] as const) {
      it(`tira o EXIF de ${type} e mantém uma imagem válida`, () => {
        const original = new Uint8Array(Buffer.from(fixtures[type], "base64"));
        expect(has(original, "CameraTest")).toBe(true);
        const clean = stripLogoMetadata(type, original)!;
        expect(clean).not.toBeNull();
        expect(has(clean, "CameraTest")).toBe(false);
        expect(has(clean, "Exif")).toBe(false);
        expect(clean.length).toBeLessThan(original.length);
        expect(detectLogoType(clean)).toBe(type);
      });
    }

    it("recusa arquivo com estrutura corrompida", () => {
      const original = new Uint8Array(Buffer.from(fixtures.png, "base64"));
      expect(stripLogoMetadata("png", original.subarray(0, 40))).toBeNull();
      expect(stripLogoMetadata("jpeg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 99]))).toBeNull();
    });
  });
});
