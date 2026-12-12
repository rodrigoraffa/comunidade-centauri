"use server";

import { revalidatePath } from "next/cache";
import { fetchFeed, fetchPageHead } from "@/adapters/feeds";
import { getDb } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { errorToFormState, type FormState } from "@/lib/form-state";
import { requireAdmin } from "@/modules/accounts/session";
import { blogSitemapUrl, configuredSources, curateContent, importBlogArchiveNow, importNow } from "@/modules/content";

export async function importNowAction(): Promise<FormState> {
  try {
    const actor = await requireAdmin("content.manage");
    const sources = configuredSources(serverEnv());
    if (sources.length === 0)
      return { status: "error", message: "Nenhum feed configurado (BLOG_FEED_URL, PODCAST_FEED_URL)." };
    const results = await importNow(getDb(), fetchFeed, actor, sources);
    revalidatePath("/", "layout");
    const failed = results.filter((r) => !r.ok);
    return failed.length
      ? { status: "error", message: `Falha em ${failed.map((f) => `${f.source}: ${f.error}`).join("; ")}` }
      : { status: "success", message: results.map((r) => `${r.source}: ${r.itemsNew} novos`).join(" · ") };
  } catch (e) {
    return errorToFormState(e);
  }
}

/** Um lote do arquivo completo do blog (até 50 artigos por clique). */
export async function importBlogArchiveAction(): Promise<FormState> {
  try {
    const actor = await requireAdmin("content.manage");
    const sitemap = blogSitemapUrl(serverEnv());
    if (!sitemap) return { status: "error", message: "Blog não configurado (BLOG_FEED_URL ou BLOG_SITEMAP_URL)." };
    const r = await importBlogArchiveNow(getDb(), { sitemap: fetchFeed, page: fetchPageHead }, actor, sitemap);
    revalidatePath("/", "layout");
    if (!r.ok) return { status: "error", message: `Falha no arquivo do blog: ${r.error}` };
    const rest = r.remaining > 0 ? ` Faltam ${r.remaining}: clique de novo.` : " Arquivo completo.";
    return { status: "success", message: `${r.itemsNew} artigos importados.${rest}` };
  } catch (e) {
    return errorToFormState(e);
  }
}

export async function curateContentAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await requireAdmin("content.manage");
    const field = String(fd.get("field") ?? "");
    const value = String(fd.get("value") ?? "") === "true";
    await curateContent(getDb(), actor, {
      id: String(fd.get("id") ?? ""),
      ...(field === "hidden" ? { hidden: value } : {}),
      ...(field === "featured" ? { featured: value } : {}),
      ...(field === "edit" ? { title: String(fd.get("title") ?? ""), summary: String(fd.get("summary") ?? "") } : {}),
    });
    revalidatePath("/", "layout");
    return { status: "success", message: "Salvo." };
  } catch (e) {
    return errorToFormState(e);
  }
}
