import type { ReactNode } from "react";

/**
 * Ilustrações próprias dos recursos digitais (D-032): uma cena em SVG por categoria,
 * em traço branco com destaque laranja sobre o céu estrelado do site. São decorativas
 * (o título do cartão diz o que é), não dependem de imagens de terceiros e não pesam.
 */

const O = "#f49727"; // laranja da marca
const W = "#ffffff";

const s = { stroke: W, strokeWidth: 2.2, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" } as const;
const a = { ...s, stroke: O } as const;
const fo = { fill: O } as const;
const fw = { fill: W } as const;

const SCENES: Record<string, ReactNode> = {
  // ---- Recursos digitais ----
  simuladores: (
    <>
      <circle cx="80" cy="42" r="16" {...s} />
      <ellipse cx="80" cy="42" rx="34" ry="9" {...a} transform="rotate(-15 80 42)" />
      <path d="M68 34a14 14 0 0 1 10-6" {...s} strokeWidth={1.5} />
      <circle cx="124" cy="22" r="4" {...fo} />
      <circle cx="36" cy="60" r="2.5" {...fw} />
    </>
  ),
  "foguetes-orbitas-missoes": (
    <>
      <path d="M30 70C60 66 104 44 128 14" {...s} strokeDasharray="3 6" />
      <g transform="rotate(40 96 40)">
        <path d="M96 22c6 6 8 14 8 24H88c0-10 2-18 8-24z" {...s} />
        <path d="M88 40l-6 8h6M104 40l6 8h-6" {...s} />
        <circle cx="96" cy="34" r="3" {...a} />
        <path d="M92 50l4 9 4-9" {...a} />
      </g>
      <circle cx="30" cy="70" r="5" {...fo} />
    </>
  ),
  "observacao-planejamento": (
    <>
      <path d="M50 52l44-20 4 9-44 20z" {...s} />
      <path d="M94 32l8-4 5 11-8 4" {...s} />
      <path d="M70 56l-12 20M70 56l12 20M70 56v20" {...s} />
      <path d="M126 14a12 12 0 1 0 8 20 10 10 0 0 1-8-20z" {...a} />
    </>
  ),
  "imagens-e-dados": (
    <>
      <rect x="44" y="14" width="72" height="52" rx="5" {...s} />
      <path d="M80 40c0-6 8-8 12-2 3 6-4 14-12 12-10-2-12-16-2-20 10-5 22 2 22 12" {...a} />
      <circle cx="56" cy="26" r="1.8" {...fw} />
      <circle cx="104" cy="58" r="1.5" {...fw} />
      <path d="M44 56l14-10 10 8" {...s} strokeWidth={1.5} />
    </>
  ),
  "ciencia-cidada": (
    <>
      <circle cx="58" cy="30" r="7" {...s} />
      <path d="M44 62c0-10 6-16 14-16s14 6 14 16" {...s} />
      <circle cx="96" cy="34" r="12" {...a} />
      <path d="M105 43l12 12" {...a} strokeWidth={3} />
      <circle cx="96" cy="34" r="2" {...fo} />
      <circle cx="126" cy="20" r="1.8" {...fw} />
    </>
  ),
  "planos-de-aula": (
    <>
      <rect x="40" y="14" width="80" height="46" rx="3" {...s} />
      <path d="M56 70l8-10M104 70l-8-10" {...s} />
      <circle cx="66" cy="36" r="8" {...a} />
      <path d="M82 30h24M82 38h20M82 46h14" {...s} strokeWidth={1.8} />
    </>
  ),
  "atividades-praticas": (
    <>
      <path d="M70 14v18L54 62a5 5 0 0 0 4 8h44a5 5 0 0 0 4-8L90 32V14" {...s} />
      <path d="M66 14h28" {...s} />
      <path d="M60 54h40" {...a} />
      <circle cx="74" cy="62" r="2.5" {...fo} />
      <circle cx="86" cy="58" r="2" {...fo} />
      <circle cx="116" cy="22" r="1.8" {...fw} />
    </>
  ),
  "materiais-para-clubes": (
    <>
      <circle cx="56" cy="34" r="7" {...s} />
      <circle cx="104" cy="34" r="7" {...s} />
      <circle cx="80" cy="28" r="8" {...a} />
      <path d="M42 66c0-9 6-14 14-14M118 66c0-9-6-14-14-14M64 66c0-10 7-16 16-16s16 6 16 16" {...s} />
      <path d="M80 8l2 4 4 .5-3 3 .8 4-3.8-2-3.8 2 .8-4-3-3 4-.5z" {...fo} />
    </>
  ),
  "jogos-educativos": (
    <>
      <path
        d="M50 34h60a12 12 0 0 1 12 12v4a10 10 0 0 1-18 6l-4-6H60l-4 6a10 10 0 0 1-18-6v-4a12 12 0 0 1 12-12z"
        {...s}
      />
      <path d="M60 42v10M55 47h10" {...s} />
      <circle cx="100" cy="44" r="2.5" {...fo} />
      <circle cx="108" cy="50" r="2.5" {...fo} />
      <path d="M80 12l1.6 3.4 3.6.4-2.7 2.5.7 3.6L80 20l-3.2 1.9.7-3.6-2.7-2.5 3.6-.4z" {...fw} />
    </>
  ),
  "cursos-gratuitos": (
    <>
      <path d="M80 16L40 34l40 18 40-18z" {...s} />
      <path d="M56 42v14c8 8 40 8 48 0V42" {...s} />
      <path d="M120 34v18" {...a} />
      <circle cx="120" cy="56" r="3" {...fo} />
    </>
  ),
  "livros-digitais": (
    <>
      <path d="M44 18h22a14 14 0 0 1 14 14v38a10 10 0 0 0-10-10H44z" {...s} />
      <path d="M116 18H94a14 14 0 0 0-14 14v38a10 10 0 0 1 10-10h26z" {...s} />
      <circle cx="98" cy="36" r="6" {...a} />
      <path d="M54 30h16M54 38h14" {...s} strokeWidth={1.6} />
    </>
  ),
  "apostilas-e-ebooks": (
    <>
      <rect x="52" y="12" width="46" height="58" rx="4" {...s} />
      <rect x="62" y="18" width="46" height="58" rx="4" {...a} />
      <path d="M72 34h26M72 42h26M72 50h18" {...s} strokeWidth={1.6} />
      <path d="M72 26h12" {...a} />
    </>
  ),
  "artigos-acesso-aberto": (
    <>
      <path d="M52 12h40l16 16v42H52z" {...s} />
      <path d="M92 12v16h16" {...s} />
      <path d="M62 38h36M62 46h36M62 54h24" {...s} strokeWidth={1.6} />
      <path d="M114 50a10 10 0 0 1 10-10 10 10 0 0 1 10 10v4" {...a} />
      <rect x="110" y="54" width="28" height="18" rx="3" {...a} />
    </>
  ),
  "revistas-divulgacao": (
    <>
      <rect x="48" y="12" width="56" height="60" rx="3" {...s} />
      <path d="M56 22h40" {...a} strokeWidth={3} />
      <circle cx="76" cy="46" r="12" {...s} />
      <ellipse cx="76" cy="46" rx="20" ry="5" {...a} transform="rotate(-20 76 46)" />
      <path d="M112 24v40" {...s} strokeWidth={1.6} />
    </>
  ),
  "apresentacoes-licenca-aberta": (
    <>
      <rect x="40" y="14" width="80" height="48" rx="4" {...s} />
      <path d="M80 62v12M68 74h24" {...s} />
      <path d="M52 52l14-14 10 8 16-18 16 14" {...a} />
      <circle cx="58" cy="26" r="3" {...fo} />
    </>
  ),
  "infograficos-e-posteres": (
    <>
      <rect x="54" y="10" width="52" height="64" rx="3" {...s} />
      <circle cx="80" cy="34" r="10" {...a} />
      <path d="M62 56h10v10H62zM76 52h10v14H76zM90 58h8v8h-8z" {...s} strokeWidth={1.6} />
      <path d="M54 10l-6 6M106 10l6 6" {...s} />
    </>
  ),
  "modelos-3d": (
    <>
      <path d="M80 12l30 16v30L80 74 50 58V28z" {...s} />
      <path d="M50 28l30 16 30-16M80 44v30" {...s} />
      <path d="M80 44l30-16" {...a} />
      <circle cx="80" cy="44" r="3" {...fo} />
    </>
  ),
  "softwares-cientificos": (
    <>
      <rect x="38" y="14" width="84" height="54" rx="5" {...s} />
      <path d="M38 26h84" {...s} />
      <path d="M52 40l8 6-8 6M66 54h18" {...a} />
      <path d="M94 56l8-16 6 10 6-6" {...s} strokeWidth={1.8} />
    </>
  ),
  aplicativos: (
    <>
      <rect x="62" y="8" width="36" height="66" rx="7" {...s} />
      <path d="M76 66h8" {...s} />
      <circle cx="80" cy="36" r="10" {...a} />
      <path d="M80 26v20M70 36h20" {...a} strokeWidth={1.5} />
      <circle cx="116" cy="24" r="1.8" {...fw} />
      <circle cx="44" cy="54" r="2.2" {...fw} />
    </>
  ),
  "podcasts-youtube-documentarios": (
    <>
      <rect x="40" y="18" width="58" height="40" rx="8" {...s} />
      <path d="M64 30v16l12-8z" {...fo} />
      <rect x="108" y="20" width="14" height="24" rx="7" {...a} />
      <path d="M102 38a13 13 0 0 0 26 0M115 51v10M108 62h14" {...a} />
    </>
  ),
  "rss-blogs-portais": (
    <>
      <circle cx="58" cy="60" r="5" {...fo} />
      <path d="M54 40a20 20 0 0 1 24 24" {...s} />
      <path d="M54 22a38 38 0 0 1 42 42" {...s} />
      <path d="M54 8a52 52 0 0 1 56 56" {...a} />
    </>
  ),
  "atividades-para-eventos": (
    <>
      <circle cx="112" cy="26" r="13" {...a} />
      <path d="M106 22a3 3 0 1 0 0 .1M116 30a2 2 0 1 0 0 .1" {...a} strokeWidth={1.4} />
      <circle cx="54" cy="44" r="6" {...s} />
      <path d="M44 72c0-9 4-14 10-14s10 5 10 14" {...s} />
      <circle cx="80" cy="46" r="6" {...s} />
      <path d="M70 72c0-9 4-14 10-14s10 5 10 14M58 38l46-10" {...s} />
    </>
  ),
  olimpiadas: (
    <>
      <path d="M62 14h36v14a18 18 0 0 1-36 0z" {...a} />
      <path d="M62 20H50a10 10 0 0 0 14 14M98 20h12a10 10 0 0 1-14 14" {...s} />
      <path d="M80 46v12M68 70h24l-3-12H71z" {...s} />
      <path d="M80 20l1.6 3.4 3.6.4-2.7 2.5.7 3.6L80 28l-3.2 1.9.7-3.6-2.7-2.5 3.6-.4z" {...fw} />
    </>
  ),
  "espectroscopia-radio-astrofoto": (
    <>
      <path d="M44 60a30 30 0 0 1 42-30z" {...s} />
      <path d="M64 46l24-20M88 26l4 4M60 60l-6 12M54 72h20" {...s} />
      <path d="M100 30h40" stroke="#7c9cff" strokeWidth={4} />
      <path d="M100 40h40" stroke={O} strokeWidth={4} />
      <path d="M100 50h40" stroke="#ff6b6b" strokeWidth={4} />
      <path d="M108 26v28M126 26v28" stroke="#0c1633" strokeWidth={1.5} />
    </>
  ),
  "portais-mestres": (
    <>
      <circle cx="80" cy="42" r="26" {...s} />
      <path d="M54 42h52M80 16c-10 10-10 42 0 52M80 16c10 10 10 42 0 52" {...s} strokeWidth={1.6} />
      <circle cx="80" cy="42" r="6" {...fo} />
      <path d="M112 14l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" {...fo} />
    </>
  ),
  // ---- Conteúdos do Clube ----
  observacao: (
    <>
      <path d="M44 66l20-36 14 22 10-12 26 26z" {...s} />
      <circle cx="108" cy="22" r="10" {...a} />
      <path d="M52 22l1.4 3 3 .4-2.2 2 .6 3L52 29l-2.8 1.4.6-3-2.2-2 3-.4z" {...fw} />
    </>
  ),
  centauricast: (
    <>
      <rect x="68" y="10" width="24" height="38" rx="12" {...a} />
      <path d="M58 38a22 22 0 0 0 44 0M80 60v12M68 72h24" {...s} />
      <path d="M44 28a40 40 0 0 0 0 20M116 28a40 40 0 0 1 0 20" {...s} strokeWidth={1.6} />
    </>
  ),
  educacao: (
    <>
      <path d="M80 16L40 34l40 18 40-18z" {...a} />
      <path d="M56 42v14c8 8 40 8 48 0V42" {...s} />
      <circle cx="124" cy="22" r="2" {...fw} />
    </>
  ),
};
const FALLBACK = SCENES["portais-mestres"];

/** Tons do brilho de fundo; cada recurso ganha uma variação própria. */
const GLOWS = ["244 151 39", "124 156 255", "94 214 196", "255 120 150", "190 140 255"];

/** Número estável a partir de um texto (o mesmo recurso sempre sai igual). */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function ResourceArt({ category, seed }: { category: string; seed: string }) {
  const h = hash(seed);
  const glow = GLOWS[h % GLOWS.length];
  const glowX = 30 + ((h >>> 3) % 41);
  const mirror = ((h >>> 7) & 1) === 1;
  const stars = [0, 1, 2, 3].map((i) => {
    const v = hash(`${seed}:${i}`);
    return { x: 6 + (v % 148), y: 4 + ((v >>> 8) % 74), r: 0.6 + ((v >>> 16) % 10) / 10 };
  });
  return (
    <div className="starfield relative -mx-5 -mt-5 mb-1 overflow-hidden rounded-t-xl">
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 55% 70% at ${glowX}% 55%, rgb(${glow} / 0.32), transparent 70%)`,
        }}
      />
      <svg
        viewBox="0 0 160 82"
        className="relative mx-auto block h-28 w-full max-w-xs"
        aria-hidden="true"
        focusable="false"
      >
        {stars.map((st, i) => (
          <circle key={i} cx={st.x} cy={st.y} r={st.r} fill="#ffffff" opacity={0.7} />
        ))}
        <g transform={mirror ? "matrix(-1 0 0 1 160 0)" : undefined}>{SCENES[category] ?? FALLBACK}</g>
      </svg>
    </div>
  );
}
