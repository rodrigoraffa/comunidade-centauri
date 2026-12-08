import { describe, expect, it } from "vitest";
import { checkFile, MAX_FILE_BYTES, safeFileName, typeFromName, youTubeId } from "./file-types";

const bytes = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));

function binaryStl(triangles: number) {
  const b = new Uint8Array(84 + triangles * 50);
  new DataView(b.buffer).setUint32(80, triangles, true);
  return b;
}

describe("verificação de arquivos", () => {
  it("aceita conteúdos que batem com a extensão", () => {
    expect(checkFile("guia.pdf", bytes("%PDF-1.7\n"))).toEqual({ ok: true, type: "pdf" });
    expect(checkFile("foto.PNG", bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toMatchObject({
      ok: true,
    });
    expect(checkFile("foto.jpg", bytes([0xff, 0xd8, 0xff, 0xe0]))).toMatchObject({ ok: true, type: "jpeg" });
    expect(checkFile("peca.stl", binaryStl(2))).toMatchObject({ ok: true, type: "stl" });
    expect(checkFile("peca.stl", bytes("solid x\n facet normal 0 0 1\n"))).toMatchObject({ ok: true });
    expect(checkFile("aula.docx", bytes([0x50, 0x4b, 3, 4], "....word/document.xml"))).toMatchObject({ type: "docx" });
    expect(checkFile("aula.pptx", bytes([0x50, 0x4b, 3, 4], "....ppt/slides"))).toMatchObject({ type: "pptx" });
  });

  it("recusa extensão não aceita, vídeo, vazio, grande demais e conteúdo disfarçado", () => {
    expect(checkFile("virus.exe", bytes("MZ"))).toMatchObject({ ok: false });
    expect(checkFile("aula.mp4", bytes("....ftyp"))).toMatchObject({
      ok: false,
      reason: expect.stringContaining("YouTube"),
    });
    expect(checkFile("vazio.pdf", new Uint8Array())).toMatchObject({ ok: false });
    expect(checkFile("grande.pdf", new Uint8Array(MAX_FILE_BYTES + 1))).toMatchObject({ ok: false });
    expect(checkFile("falso.pdf", bytes("<html><script>"))).toMatchObject({ ok: false });
    expect(checkFile("falso.docx", bytes([0x50, 0x4b, 3, 4], "....xl/workbook"))).toMatchObject({ ok: false });
    expect(checkFile("falso.stl", binaryStl(2).subarray(0, 100))).toMatchObject({ ok: false });
  });

  it("nomes e links", () => {
    expect(typeFromName("a.JPEG")).toBe("jpeg");
    expect(typeFromName("semextensao")).toBeNull();
    expect(safeFileName("../../Guia de Observação (v2).pdf")).toBe("Guia-de-Observacao-v2.pdf");
    expect(youTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youTubeId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(youTubeId("https://vimeo.com/123")).toBeNull();
    expect(youTubeId("http://youtube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });
});
