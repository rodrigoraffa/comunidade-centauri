import { Icon, type IconName } from "@/components/icons";

const ICONS = new Set<IconName>([
  "radar",
  "eye",
  "target",
  "telescope",
  "shield",
  "sparkles",
  "rocket",
  "medal",
  "star",
  "orbit",
]);

/** Medalha da galeria: colorida quando desbloqueada, apagada com cadeado quando não. */
export function Badge({
  name,
  description,
  icon,
  unlockedAt,
}: {
  name: string;
  description: string;
  icon: string;
  unlockedAt: Date | null;
}) {
  const i = (ICONS.has(icon as IconName) ? icon : "medal") as IconName;
  const on = Boolean(unlockedAt);
  return (
    <div
      className={`flex h-full flex-col items-center gap-3 rounded-xl border p-5 text-center ${on ? "border-star-400/50 bg-gradient-to-b from-star-400/15 to-transparent" : "border-white/10 bg-white/[0.03]"}`}
    >
      <span
        className={`relative flex h-20 w-20 items-center justify-center rounded-full border-2 ${on ? "border-star-400 bg-brand-800 text-star-400 shadow-[0_0_24px_rgba(244,151,39,0.35)]" : "border-white/15 bg-space-950 text-white/25"}`}
      >
        <Icon name={i} className="h-9 w-9" />
        {!on ? (
          <span className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-space-950 text-brand-200 ring-1 ring-white/20">
            <Icon name="lock" className="h-4 w-4" />
          </span>
        ) : null}
      </span>
      <div>
        <p className={`font-semibold uppercase tracking-wide ${on ? "text-white" : "text-brand-200"}`}>{name}</p>
        <p className="mt-1 text-xs text-brand-100">{description}</p>
        <p className={`mt-2 text-xs font-semibold ${on ? "text-star-400" : "text-brand-200"}`}>
          {on
            ? `Desbloqueada em ${unlockedAt!.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`
            : "Bloqueada"}
        </p>
      </div>
    </div>
  );
}
