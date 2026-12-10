/**
 * Armazenamento de arquivos (privado). A aplicação só conhece esta interface;
 * hoje a implementação é o Supabase Storage (D-018), trocável por R2/S3.
 */
export interface FileStorage {
  /** URL assinada para o navegador enviar um arquivo direto ao armazenamento (sem passar pela Vercel). */
  createUploadUrl(path: string): Promise<{ signedUrl: string; token: string }>;
  /** Envio feito pelo servidor (arquivos pequenos, como logos). Não sobrescreve arquivo existente. */
  upload(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** Conteúdo do arquivo, ou null se não existir. */
  read(path: string): Promise<Uint8Array | null>;
  remove(paths: string[]): Promise<void>;
  /** URL assinada de download, válida por poucos minutos. */
  downloadUrl(path: string, opts: { expiresIn: number; fileName: string }): Promise<string>;
}
