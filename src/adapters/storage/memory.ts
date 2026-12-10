import type { FileStorage } from "./types";

/** Implementação em memória, para testes. */
export class MemoryStorage implements FileStorage {
  readonly files = new Map<string, Uint8Array>();
  readonly pendingUploads = new Set<string>();

  async createUploadUrl(path: string) {
    this.pendingUploads.add(path);
    return { signedUrl: `memory://upload/${path}`, token: `t-${path}` };
  }

  /** Simula o envio feito pelo navegador. */
  put(path: string, bytes: Uint8Array) {
    this.files.set(path, bytes);
  }

  async upload(path: string, bytes: Uint8Array) {
    if (this.files.has(path)) throw new Error("Arquivo já existe.");
    this.files.set(path, bytes);
  }

  async read(path: string) {
    return this.files.get(path) ?? null;
  }

  async remove(paths: string[]) {
    for (const p of paths) this.files.delete(p);
  }

  async downloadUrl(path: string, opts: { expiresIn: number; fileName: string }) {
    return `memory://download/${path}?expires=${opts.expiresIn}&name=${encodeURIComponent(opts.fileName)}`;
  }
}
