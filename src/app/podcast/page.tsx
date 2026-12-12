import { redirect } from "next/navigation";

/** O CentauriCast completo fica em "Conteúdos do Clube" (blog, podcast e cursos juntos). */
export default function PodcastPage() {
  redirect("/conteudos?tipo=podcast");
}
