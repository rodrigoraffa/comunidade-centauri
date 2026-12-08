import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import type { FileStorage } from "./types";

const BUCKET = "materials";

/**
 * Supabase Storage com a chave secreta (só no servidor). O bucket é privado:
 * nada é público; download só por URL assinada de curta duração.
 */
export class SupabaseStorage implements FileStorage {
  private client: SupabaseClient;

  constructor(url: string, secretKey: string) {
    this.client = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  async createUploadUrl(path: string) {
    const { data, error } = await this.client.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) throw new Error(`Falha ao preparar envio: ${error?.message ?? "sem dados"}`);
    return { signedUrl: data.signedUrl, token: data.token };
  }

  async read(path: string) {
    const { data, error } = await this.client.storage.from(BUCKET).download(path);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  }

  async remove(paths: string[]) {
    if (paths.length === 0) return;
    await this.client.storage.from(BUCKET).remove(paths);
  }

  async downloadUrl(path: string, opts: { expiresIn: number; fileName: string }) {
    const { data, error } = await this.client.storage
      .from(BUCKET)
      .createSignedUrl(path, opts.expiresIn, { download: opts.fileName });
    if (error || !data) throw new Error(`Falha ao gerar link: ${error?.message ?? "sem dados"}`);
    return data.signedUrl;
  }
}

let instance: FileStorage | null | undefined;

/** Armazenamento configurado, ou null quando SUPABASE_SECRET_KEY não foi definida (envio desligado). */
export function getFileStorage(): FileStorage | null {
  if (instance !== undefined) return instance;
  const env = serverEnv();
  instance = env.SUPABASE_SECRET_KEY
    ? new SupabaseStorage(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY)
    : null;
  return instance;
}
