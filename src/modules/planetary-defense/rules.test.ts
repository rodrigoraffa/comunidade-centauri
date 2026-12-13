import { describe, expect, it } from "vitest";
import {
  campaignCountdowns,
  campaignStatus,
  canApplyNow,
  countdownParts,
  formatPeriod,
  groupCampaigns,
  parseYoutubeId,
  rankingName,
  todayInSaoPaulo,
  unlockedAchievementIds,
  type CampaignDates,
} from "./rules";

// Campanhas informadas pelo Rodrigo (13/12/2026).
const c1: CampaignDates = {
  registrationStartsOn: null,
  registrationEndsOn: null,
  startsOn: "2026-11-05",
  endsOn: "2026-12-09",
  statusOverride: null,
};
const c2: CampaignDates = {
  registrationStartsOn: "2027-01-10",
  registrationEndsOn: "2027-01-20",
  startsOn: "2027-02-01",
  endsOn: "2027-02-25",
  statusOverride: null,
};
const c3: CampaignDates = {
  registrationStartsOn: "2027-04-01",
  registrationEndsOn: "2027-04-10",
  startsOn: "2027-04-30",
  endsOn: "2027-05-25",
  statusOverride: null,
};

/** Instante a partir de data e hora de São Paulo. */
const sp = (s: string) => new Date(`${s}-03:00`);

describe("status das campanhas pelas datas (fuso de São Paulo)", () => {
  it("hoje no fuso de São Paulo, não em UTC", () => {
    // 02:00 UTC de 13/12 ainda é 12/12 em São Paulo.
    expect(todayInSaoPaulo(new Date("2026-12-13T02:00:00Z"))).toBe("2026-12-12");
  });

  it("Campanha 01 concluída depois de 09/12/2026", () => {
    expect(campaignStatus(c1, sp("2026-12-09T23:59"))).toBe("in_progress");
    expect(campaignStatus(c1, sp("2026-12-10T00:00"))).toBe("completed");
  });

  it("Campanha 02: aguardando, inscrições abertas, encerradas, em andamento, concluída", () => {
    expect(campaignStatus(c2, sp("2026-12-13T10:00"))).toBe("awaiting_registration");
    expect(campaignStatus(c2, sp("2027-01-10T00:00"))).toBe("registration_open");
    expect(campaignStatus(c2, sp("2027-01-20T23:59"))).toBe("registration_open");
    expect(campaignStatus(c2, sp("2027-01-21T00:00"))).toBe("registration_closed");
    expect(campaignStatus(c2, sp("2027-02-01T00:00"))).toBe("in_progress");
    expect(campaignStatus(c2, sp("2027-02-26T00:00"))).toBe("completed");
  });

  it("status manual vence o calculado", () => {
    expect(campaignStatus({ ...c2, statusOverride: "cancelled" }, sp("2026-12-13T10:00"))).toBe("cancelled");
  });

  it("sem período de inscrições, antes do início = inscrições encerradas", () => {
    expect(campaignStatus(c1, sp("2026-10-01T10:00"))).toBe("registration_closed");
  });

  it("inscrição pelo site só no período e no modo interno", () => {
    const internal = { ...c2, registrationMode: "internal" };
    expect(canApplyNow(internal, sp("2027-01-15T10:00"))).toBe(true);
    expect(canApplyNow(internal, sp("2027-01-25T10:00"))).toBe(false);
    expect(canApplyNow({ ...c2, registrationMode: "external" }, sp("2027-01-15T10:00"))).toBe(false);
  });
});

describe("contadores regressivos", () => {
  it("nenhum contador para campanha concluída", () => {
    expect(campaignCountdowns(c1, sp("2026-12-13T10:00"))).toEqual([]);
  });

  it("abertura das inscrições e início, calculados das datas", () => {
    const list = campaignCountdowns(c2, sp("2026-12-13T10:00"));
    expect(list.map((c) => c.label)).toEqual(["Abertura das inscrições", "Início da campanha"]);
    expect(list[0]!.target).toBe("2027-01-10T03:00:00.000Z");
    expect(list[1]!.target).toBe("2027-02-01T03:00:00.000Z");
  });

  it("com inscrições abertas, só o contador do início", () => {
    expect(campaignCountdowns(c2, sp("2027-01-12T10:00")).map((c) => c.label)).toEqual(["Início da campanha"]);
  });

  it("partes do contador e zero depois do alvo", () => {
    const parts = countdownParts(new Date("2027-01-10T03:00:00Z"), new Date("2027-01-08T01:58:57Z"));
    expect(parts).toMatchObject({ days: 2, hours: 1, minutes: 1, seconds: 3 });
    expect(countdownParts(new Date("2020-01-01"), new Date()).total).toBe(0);
  });
});

describe("campanha atual, próxima e histórico", () => {
  it("em 13/12/2026: 01 no histórico, 02 é a próxima", () => {
    const g = groupCampaigns([c3, c1, c2], sp("2026-12-13T10:00"));
    expect(g.current).toEqual([]);
    expect(g.next).toBe(c2);
    expect(g.upcoming).toEqual([c2, c3]);
    expect(g.past).toEqual([c1]);
  });

  it("campanhas simultâneas aparecem juntas como atuais", () => {
    const other = { ...c2, registrationStartsOn: "2027-01-01", registrationEndsOn: "2027-01-31" };
    const g = groupCampaigns([c2, other], sp("2027-01-15T10:00"));
    expect(g.current).toHaveLength(2);
  });
});

describe("textos", () => {
  it("período por extenso", () => {
    expect(formatPeriod("2026-11-05", "2026-12-09")).toBe("05 de novembro a 09 de dezembro de 2026");
    expect(formatPeriod("2026-12-20", "2027-01-05")).toBe("20 de dezembro de 2026 a 05 de janeiro de 2027");
  });
});

describe("YouTube", () => {
  it("aceita URL ou identificador", () => {
    expect(parseYoutubeId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeId("https://youtu.be/dQw4w9WgXcQ?si=x")).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeId("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeId("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("recusa outros sites e textos", () => {
    expect(parseYoutubeId("https://vimeo.com/123456")).toBeNull();
    expect(parseYoutubeId("https://evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(parseYoutubeId("não é vídeo")).toBeNull();
  });
});

describe("conquistas", () => {
  const list = [
    { id: "primeiro", criterion: "training_completed" as const, threshold: 1, active: true },
    { id: "duas", criterion: "campaigns_validated" as const, threshold: 2, active: true },
    { id: "elite", criterion: "manual" as const, threshold: 1, active: true },
    { id: "inativa", criterion: "training_completed" as const, threshold: 1, active: false },
  ];
  it("desbloqueia pelos critérios; manual e inativa nunca automáticas", () => {
    const stats = {
      trainingCompleted: 1,
      campaignsJoined: 3,
      campaignsValidated: 1,
      detectionsValidated: 5,
      xpTotal: 999,
    };
    expect(unlockedAchievementIds(stats, list)).toEqual(["primeiro"]);
    expect(unlockedAchievementIds({ ...stats, campaignsValidated: 2 }, list)).toEqual(["primeiro", "duas"]);
  });
});

describe("ranking", () => {
  it("menores e quem não quer aparecer ficam reservados", () => {
    expect(rankingName({ displayName: "Ana", isMinor: false, showInRanking: true })).toBe("Ana");
    expect(rankingName({ displayName: "Bia", isMinor: true, showInRanking: true })).toBeNull();
    expect(rankingName({ displayName: "Caio", isMinor: false, showInRanking: false })).toBeNull();
  });
});
