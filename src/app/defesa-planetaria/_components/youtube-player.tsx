"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";

/**
 * Miniatura do YouTube com botão de reprodução; o player (youtube-nocookie) só
 * carrega quando a pessoa clica, para a página abrir rápido e sem cookies.
 */
export function YoutubePlayer({ id, title }: { id: string; title: string }) {
  const [playing, setPlaying] = useState(false);
  if (playing)
    return (
      <div className="aspect-video overflow-hidden rounded-lg border border-white/10 bg-black">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="h-full w-full"
        />
      </div>
    );
  return (
    <button
      type="button"
      onClick={() => setPlaying(true)}
      className="group relative block aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-black"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- miniatura externa do YouTube */}
      <img
        src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
        alt=""
        className="h-full w-full object-cover opacity-80 transition group-hover:opacity-100"
      />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-star-400 text-brand-900 shadow-lg">
          <Icon name="play" className="h-9 w-9" />
        </span>
      </span>
      <span className="sr-only">Reproduzir o vídeo: {title}</span>
    </button>
  );
}
