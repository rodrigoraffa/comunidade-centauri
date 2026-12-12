import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import type { FileStorage } from "./types";

export type Bucket = "materials" | "tickets" | "seal" | "logos" | "organization-requests";

/**
 * Supabase Storage com a chave secreta (só no servidor). O bucket é privado:
 * nada é público; download só por URL assinada de curta duração.
 */
export class SupabaseStorage implements FileStorage {
  private client: SupabaseClient;

  constructor(
    url: string,
    secretKey: string,
    private bucket: Bucket = "materials",
  ) {
    this.client = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  async createUploadUrl(path: string) {
    const { data, error } = await this.client.storage.from(this.bucket).createSignedUploadUrl(path);
    if (error || !data) throw new Error(`Falha ao preparar envio: ${error?.message ?? "sem dados"}`);
    return { signedUrl: data.signedUrl, token: data.token };
  }

  async upload(path: string, bytes: Uint8Array, contentType: string) {
    const { error } = await this.client.storage.from(this.bucket).upload(path, bytes, { contentType, upsert: false });
    if (error) throw new Error(`Falha ao guardar arquivo: ${error.message}`);
  }

  async read(path: string) {
    const { data, error } = await this.client.storage.from(this.bucket).download(path);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  }

  async remove(paths: string[]) {
    if (paths.length === 0) return;
    await this.client.storage.from(this.bucket).remove(paths);
  }

  async downloadUrl(path: string, opts: { expiresIn: number; fileName: string }) {
    const { data, error } = await this.client.storage
      .from(this.bucket)
      .createSignedUrl(path, opts.expiresIn, { download: opts.fileName });
    if (error || !data) throw new Error(`Falha ao gerar link: ${error?.message ?? "sem dados"}`);
    return data.signedUrl;
  }
}

const instances = new Map<Bucket, FileStorage | null>();

/** Armazenamento configurado, ou null quando SUPABASE_SECRET_KEY não foi definida (envio desligado). */
export function getFileStorage(bucket: Bucket = "materials"): FileStorage | null {
  if (instances.has(bucket)) return instances.get(bucket)!;
  const env = serverEnv();
  const instance = env.SUPABASE_SECRET_KEY
    ? new SupabaseStorage(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, bucket)
    : null;
  instances.set(bucket, instance);
  return instance;
}
