import { and, asc, eq, gte, lt } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db";
import { calendarEvents } from "@/lib/db/schema";
import { DomainError } from "@/lib/errors";
import { parseInput } from "@/lib/validation";
import { recordAudit } from "@/modules/audit";
import { authorize, type Actor } from "@/modules/permissions";
import { localMidnight, monthEvents, type AstroEvent } from "./astro";
import { cityByIbge, customLocation, DEFAULT_CITY, type City } from "./cities";

export { compass, localParts, METEOR_SHOWERS, skyToday, type AstroEvent } from "./astro";
export { CAPITALS, cityByIbge, DEFAULT_CITY, type City } from "./cities";

export const EVENT_KIND_LABELS = {
  meteor_shower: "Chuva de meteoros",
  observation: "Observação",
  community: "Comunidade",
  other: "Outro",
} as const;

export interface CalendarEntry extends Omit<AstroEvent, "kind"> {
  kind: AstroEvent["kind"] | "curated";
  source: "astro" | "curated";
  curatedKind?: keyof typeof EVENT_KIND_LABELS;
}

/**
 * Cidade de referência: escolhida na página (código IBGE ou latitude/longitude),
 * senão o município do perfil, senão São Paulo.
 */
export function resolveCity(
  params: { cidade?: string; lat?: string; lon?: string },
  profileIbge?: string | null,
): City {
  if (params.lat && params.lon) {
    const custom = customLocation(parseFloat(params.lat.replace(",", ".")), parseFloat(params.lon.replace(",", ".")));
    if (custom) return custom;
  }
  return cityByIbge(params.cidade) ?? cityByIbge(profileIbge) ?? DEFAULT_CITY;
}

/** Meses abertos a quem não é Membro Apoiador (D-040): o mês atual e o seguinte. */
export const CALENDAR_PREVIEW_MONTHS = 2;

/** O mês pedido está na prévia aberta? O calendário completo (passado e futuro) é dos Membros Apoiadores. */
export function monthInPreview(today: { year: number; month: number }, year: number, month: number): boolean {
  const diff = (year - today.year) * 12 + (month - today.month);
  return diff >= 0 && diff < CALENDAR_PREVIEW_MONTHS;
}

/** Eventos da comunidade (cadastrados como "Comunidade") ficam para Membros Apoiadores (D-040). */
export function entriesForAudience(entries: CalendarEntry[], fullCalendar: boolean): CalendarEntry[] {
  return fullCalendar ? entries : entries.filter((e) => e.curatedKind !== "community");
}

/** Eventos do mês. Sem banco (`db` nulo ou fora do ar), mostra só os eventos calculados. */
export async function getMonth(db: Db | null, year: number, month: number, city: City): Promise<CalendarEntry[]> {
  const start = localMidnight(year, month, 1, city.timeZone);
  const end =
    month === 12 ? localMidnight(year + 1, 1, 1, city.timeZone) : localMidnight(year, month + 1, 1, city.timeZone);
  const curated = db
    ? await db
        .select()
        .from(calendarEvents)
        .where(
          and(eq(calendarEvents.hidden, false), gte(calendarEvents.startsAt, start), lt(calendarEvents.startsAt, end)),
        )
        .orderBy(asc(calendarEvents.startsAt))
        .catch((err: unknown) => {
          console.error("[calendario] eventos próprios indisponíveis", err);
          return [];
        })
    : [];
  const entries: CalendarEntry[] = [
    ...monthEvents(year, month, city).map((e) => ({ ...e, source: "astro" as const })),
    ...curated.map((c) => ({
      id: c.id,
      kind: "curated" as const,
      title: c.title,
      description: [c.description, c.locationNote].filter(Boolean).join(" · "),
      time: c.startsAt,
      scope: "local" as const,
      source: "curated" as const,
      curatedKind: c.kind,
    })),
  ];
  return entries.sort((a, b) => a.time.getTime() - b.time.getTime());
}

const eventSchema = z.object({
  kind: z.enum(["meteor_shower", "observation", "community", "other"]),
  title: z.string().trim().min(3, "Informe o título.").max(160),
  description: z.string().trim().max(2000).optional(),
  startsAt: z.coerce.date({ error: "Informe data e hora." }),
  endsAt: z.union([z.literal("").transform(() => undefined), z.coerce.date()]).optional(),
  locationNote: z.string().trim().max(200).optional(),
});

/** Administração cadastra eventos (observações públicas, eventos da comunidade). */
export async function createCalendarEvent(db: Db, actor: Actor, input: z.input<typeof eventSchema>) {
  authorize(actor, "calendar.manage");
  const data = parseInput(eventSchema, input);
  if (data.endsAt && data.endsAt < data.startsAt) throw new DomainError("dates", "O fim precisa ser depois do início.");
  return db.transaction(async (tx) => {
    const [ev] = await tx
      .insert(calendarEvents)
      .values({
        kind: data.kind,
        title: data.title,
        description: data.description || null,
        startsAt: data.startsAt,
        endsAt: data.endsAt ?? null,
        locationNote: data.locationNote || null,
        createdBy: actor.userId,
      })
      .returning({ id: calendarEvents.id });
    await recordAudit(tx, {
      actorId: actor.userId,
      action: "calendar.create",
      targetType: "calendar_event",
      targetId: ev!.id,
    });
    return ev!;
  });
}

export async function setCalendarEventHidden(db: Db, actor: Actor, id: string, hidden: boolean) {
  authorize(actor, "calendar.manage");
  if (!z.string().uuid().safeParse(id).success) throw new DomainError("not_found", "Evento não encontrado.");
  await db.transaction(async (tx) => {
    const r = await tx
      .update(calendarEvents)
      .set({ hidden })
      .where(eq(calendarEvents.id, id))
      .returning({ id: calendarEvents.id });
    if (r.length === 0) throw new DomainError("not_found", "Evento não encontrado.");
    await recordAudit(tx, {
      actorId: actor.userId,
      action: hidden ? "calendar.hide" : "calendar.show",
      targetType: "calendar_event",
      targetId: id,
    });
  });
}

export async function listCalendarEventsForAdmin(db: Db, actor: Actor) {
  authorize(actor, "calendar.manage");
  return db.select().from(calendarEvents).orderBy(asc(calendarEvents.startsAt)).limit(200);
}
