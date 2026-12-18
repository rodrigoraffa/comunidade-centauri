"use client";

import "leaflet/dist/leaflet.css";
import type { LatLngTuple, Map as LeafletMap } from "leaflet";
import { useEffect, useRef } from "react";
import type { IssPass } from "@/modules/iss";

const ORANGE = "#F49727";
// Cores da marca (D-030): azul Luminous Blue e laranja.
const NAVY = "#1F3A7D";

/**
 * Mapa visto de cima com o trajeto da ISS numa passagem (Leaflet + OpenStreetMap, D-051).
 * Só é montado quando a pessoa abre o mapa: até lá, nada é pedido ao OpenStreetMap.
 * As coordenadas do observador não saem do navegador; o OpenStreetMap só recebe
 * os pedidos das imagens (blocos) da região mostrada.
 */
export function PassMap({
  pass,
  observer,
  observerLabel,
  timeZone,
}: {
  pass: IssPass;
  observer: { lat: number; lon: number };
  observerLabel: string;
  timeZone: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { lat: obsLat, lon: obsLon } = observer;

  useEffect(() => {
    const formatTime = (d: Date) => d.toLocaleTimeString("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" });
    let map: LeafletMap | null = null;
    let cancelled = false;
    void import("leaflet").then((mod) => {
      const L = (mod as unknown as { default?: typeof mod }).default ?? mod;
      if (cancelled || !ref.current) return;
      map = L.map(ref.current, { scrollWheelZoom: false, worldCopyJump: false });
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 12,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">colaboradores do OpenStreetMap</a>',
      }).addTo(map);

      const all: LatLngTuple[] = pass.track.map((t) => [t.lat, t.lon]);
      const visible: LatLngTuple[] = pass.track.filter((t) => t.visible).map((t) => [t.lat, t.lon]);
      L.polyline(all, { color: NAVY, weight: 2, opacity: 0.7, dashArray: "6 6", interactive: false }).addTo(map);
      L.polyline(visible, { color: ORANGE, weight: 6, opacity: 0.95, interactive: false }).addTo(map);

      const mark = (lat: number, lon: number, text: string, direction: "top" | "bottom") =>
        L.circleMarker([lat, lon], { radius: 6, color: "#fff", weight: 2, fillColor: ORANGE, fillOpacity: 1 })
          .bindTooltip(text, { permanent: true, direction, offset: direction === "top" ? [0, -6] : [0, 6] })
          .addTo(map!);
      // Enquadra o trecho visível e o observador (com folga para os rótulos); o tracejado continua para fora.
      map.fitBounds(L.latLngBounds([...visible, [obsLat, obsLon]]), { padding: [70, 45] });

      // Se o ponto mais alto ficar perto (na tela) do início
      // ou do fim, o rótulo dele se junta ao do ponto mais próximo.
      const { start, max, end } = pass;
      // Acima/abaixo do ponto (à esquerda/direita cortaria o texto em telas estreitas).
      const startSide = start.lat <= end.lat ? "bottom" : "top";
      const endSide = startSide === "bottom" ? "top" : "bottom";
      const px = (p: { lat: number; lon: number }) => map!.latLngToContainerPoint([p.lat, p.lon]);
      const dStart = px(max).distanceTo(px(start));
      const dEnd = px(max).distanceTo(px(end));
      const maxAlone = Math.min(dStart, dEnd) > 70;
      const maxAtStart = !maxAlone && dStart <= dEnd;
      const maxAtEnd = !maxAlone && !maxAtStart;
      mark(
        start.lat,
        start.lon,
        `${maxAtStart ? "Aparece (mais alta)" : "Aparece"} ${formatTime(start.time)}`,
        startSide,
      );
      if (maxAlone) mark(max.lat, max.lon, `Mais alta ${formatTime(max.time)}`, "top");
      mark(end.lat, end.lon, `${maxAtEnd ? "Mais alta e some" : "Some"} ${formatTime(end.time)}`, endSide);
      L.circleMarker([obsLat, obsLon], {
        radius: 7,
        color: "#fff",
        weight: 2,
        fillColor: NAVY,
        fillOpacity: 1,
      })
        // Rótulo do local do lado oposto ao trajeto.
        .bindTooltip(observerLabel, {
          permanent: true,
          direction: px({ lat: obsLat, lon: obsLon }).x >= px(max).x ? "right" : "left",
          offset: px({ lat: obsLat, lon: obsLon }).x >= px(max).x ? [6, 0] : [-6, 0],
        })
        .addTo(map);
    });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [pass, obsLat, obsLon, observerLabel, timeZone]);

  return <div ref={ref} className="h-72 w-full overflow-hidden rounded border border-slate-200 sm:h-80" />;
}
