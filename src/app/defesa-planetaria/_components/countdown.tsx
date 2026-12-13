"use client";

import { useEffect, useState } from "react";
import { countdownParts } from "@/modules/planetary-defense/rules";

/**
 * Contador regressivo até um instante calculado das datas da campanha.
 * O texto inicial vem do servidor; com JavaScript, atualiza a cada segundo.
 * Leitores de tela ouvem só o resumo (sem anunciar cada segundo).
 */
export function Countdown({ label, target, initialNow }: { label: string; target: string; initialNow: string }) {
  const [now, setNow] = useState(() => new Date(initialNow));
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const p = countdownParts(new Date(target), now);
  const units = [
    { v: p.days, l: "dias" },
    { v: p.hours, l: "h" },
    { v: p.minutes, l: "min" },
    { v: p.seconds, l: "s" },
  ];
  const day = new Date(target).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "long" });
  return (
    <div className="rounded-lg border border-star-400/30 bg-star-400/5 px-3 py-2">
      <p className="text-xs font-semibold uppercase tracking-wider text-star-400">{label}</p>
      <p className="sr-only">
        {p.total === 0 ? `${label}: já começou.` : `${label} em ${p.days} dias, no dia ${day}.`}
      </p>
      <div aria-hidden="true" className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
        {units.map((u) => (
          <span key={u.l} className="text-lg font-bold text-white">
            {String(u.v).padStart(u.l === "dias" ? 1 : 2, "0")}
            <span className="ml-0.5 text-xs font-normal text-brand-200">{u.l}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
