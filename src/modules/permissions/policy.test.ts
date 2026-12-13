/**
 * Testes da matriz de permissões (docs/USER_ROLES_PERMISSIONS.md).
 *
 * Cada `row(...)` abaixo corresponde a uma linha da matriz. As colunas são as
 * personas. Códigos:
 *   S  permitido em qualquer contexto
 *   -  negado em qualquer contexto
 *   P  permitido na própria organização, negado em outra
 *   F  permitido só com filiação/direito ativo
 *   PF permitido na própria organização e só com filiação ativa
 *   own permitido só sobre o que é seu (filiação, chamado)
 * Para cada célula testamos o caso permitido e o negado.
 */
import { describe, expect, it } from "vitest";
import { ANONYMOUS, authorize, decide, ForbiddenError, type Action } from "./policy";
import type { Actor, ActorMembership, OrganizationRef, PlatformRole, Resource } from "./types";

// ---------------------------------------------------------------------------
// Cenário: escola S com clube C; grupo independente G; e outra escola/grupo/clube.
// ---------------------------------------------------------------------------
const school: OrganizationRef = { id: "school-s", type: "school", ancestorIds: [] };
const club: OrganizationRef = { id: "club-c", type: "club", ancestorIds: ["school-s"] };
const group: OrganizationRef = { id: "group-g", type: "independent_group", ancestorIds: [] };
const otherSchool: OrganizationRef = { id: "school-x", type: "school", ancestorIds: [] };
const otherClub: OrganizationRef = { id: "club-x", type: "club", ancestorIds: ["school-x"] };
const otherGroup: OrganizationRef = { id: "group-x", type: "independent_group", ancestorIds: [] };

const withAffiliation = (o: OrganizationRef): OrganizationRef => ({ ...o, hasActiveAffiliation: true });

function member(org: OrganizationRef, role: ActorMembership["role"]): ActorMembership {
  return { organizationId: org.id, organizationAncestorIds: org.ancestorIds, role, status: "active" };
}

function actor(id: string, opts: { roles?: PlatformRole[]; memberships?: ActorMembership[] } = {}): Actor {
  return {
    userId: id,
    status: "active",
    platformRoles: opts.roles ?? [],
    memberships: opts.memberships ?? [],
    entitlements: { exclusiveMaterials: false, supporter: false },
    isSealEvaluator: false,
  };
}

const PERSONAS = {
  visitante: ANONYMOUS,
  cadastrado: actor("u-cadastrado"),
  admGrupo: actor("u-admgrupo", { memberships: [member(group, "group_admin")] }),
  coordClube: actor("u-coord", { memberships: [member(club, "club_coordinator")] }),
  admInst: actor("u-adminst", { memberships: [member(school, "institutional_admin")] }),
  professor: actor("u-prof", { memberships: [member(club, "teacher")] }),
  moderador: actor("u-mod", { roles: ["moderator"] }),
  admCentauri: actor("u-admc", { roles: ["centauri_admin"] }),
  superadm: actor("u-super", { roles: ["super_admin"] }),
} satisfies Record<string, Actor>;
type Persona = keyof typeof PERSONAS;
const PERSONA_NAMES = Object.keys(PERSONAS) as Persona[];

/** A organização "própria" de cada persona com papel em organização. */
const OWN_ORG: Partial<Record<Persona, OrganizationRef>> = {
  admGrupo: group,
  coordClube: club,
  admInst: school,
  professor: club,
};
const OTHER_ORG: Partial<Record<Persona, OrganizationRef>> = {
  admGrupo: otherGroup,
  coordClube: otherClub,
  admInst: otherSchool,
  professor: otherClub,
};
const ownOrg = (p: Persona) => OWN_ORG[p] ?? group;
const otherOrg = (p: Persona) => OTHER_ORG[p] ?? otherGroup;

type Code = "S" | "-" | "P" | "F" | "PF" | "own";
type Ctx = "own" | "other";
type ResourceFor = (p: Persona, ctx: Ctx, affiliated: boolean) => Resource;

const orgResource: ResourceFor = (p, ctx, aff) => {
  const o = ctx === "own" ? ownOrg(p) : otherOrg(p);
  return { kind: "organization", organization: aff ? withAffiliation(o) : o };
};
const none: ResourceFor = () => ({ kind: "none" });

function withEntitlement(a: Actor, on: boolean): Actor {
  return { ...a, entitlements: { exclusiveMaterials: on, supporter: on } };
}

function row(action: Action, resourceFor: ResourceFor, cells: Record<Persona, Code>) {
  describe(action, () => {
    for (const p of PERSONA_NAMES) {
      const code = cells[p];
      const a = PERSONAS[p];
      const check = (who: Actor, ctx: Ctx, aff: boolean) => decide(who, action, resourceFor(p, ctx, aff)).allowed;
      it(`${p}: ${code}`, () => {
        switch (code) {
          case "S":
            expect(check(a, "own", false)).toBe(true);
            expect(check(a, "other", false)).toBe(true);
            break;
          case "-":
            expect(check(withEntitlement(a, true), "own", true)).toBe(false);
            expect(check(withEntitlement(a, true), "other", true)).toBe(false);
            break;
          case "P":
            expect(check(a, "own", false)).toBe(true);
            expect(check(a, "other", false)).toBe(false);
            break;
          case "F":
            expect(check(withEntitlement(a, false), "own", false)).toBe(false);
            expect(check(withEntitlement(a, true), "own", false)).toBe(true);
            break;
          case "PF":
            expect(check(a, "own", false)).toBe(false);
            expect(check(a, "own", true)).toBe(true);
            expect(check(a, "other", true)).toBe(false);
            break;
          case "own":
            expect(check(a, "own", false)).toBe(true);
            expect(check(a, "other", false)).toBe(false);
            break;
        }
      });
    }
  });
}

describe("matriz de permissões", () => {
  row("public.view", none, {
    visitante: "S",
    cadastrado: "S",
    admGrupo: "S",
    coordClube: "S",
    admInst: "S",
    professor: "S",
    moderador: "S",
    admCentauri: "S",
    superadm: "S",
  });
  row("forum.public.read", none, {
    visitante: "S",
    cadastrado: "S",
    admGrupo: "S",
    coordClube: "S",
    admInst: "S",
    professor: "S",
    moderador: "S",
    admCentauri: "S",
    superadm: "S",
  });
  row("forum.public.post", none, {
    visitante: "-",
    cadastrado: "S",
    admGrupo: "S",
    coordClube: "S",
    admInst: "S",
    professor: "S",
    moderador: "S",
    admCentauri: "S",
    superadm: "S",
  });
  row("group.create", none, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "-",
    admInst: "-",
    professor: "-",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });
  row("membership.request", none, {
    visitante: "-",
    cadastrado: "S",
    admGrupo: "S",
    coordClube: "S",
    admInst: "S",
    professor: "S",
    moderador: "S",
    admCentauri: "S",
    superadm: "S",
  });
  row("membership.manage", orgResource, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "P",
    coordClube: "P",
    admInst: "P",
    professor: "-",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });
  row("organization.page.edit", orgResource, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "P",
    coordClube: "P",
    admInst: "P",
    professor: "-",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });
  row("organization.projects.edit", orgResource, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "P",
    coordClube: "P",
    admInst: "P",
    professor: "P",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });
  row(
    "club.create_in_school",
    (p, ctx) => ({ kind: "organization", organization: ctx === "own" && p === "admInst" ? school : otherSchool }),
    {
      visitante: "-",
      cadastrado: "-",
      admGrupo: "-",
      coordClube: "-",
      admInst: "P",
      professor: "-",
      moderador: "-",
      admCentauri: "S",
      superadm: "S",
    },
  );
  row("forum.private.create", orgResource, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "PF",
    coordClube: "-",
    admInst: "PF",
    professor: "-",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });
  row("material.exclusive.download", none, {
    visitante: "-",
    cadastrado: "F",
    admGrupo: "F",
    coordClube: "F",
    admInst: "F",
    professor: "F",
    moderador: "F",
    admCentauri: "S",
    superadm: "S",
  });
  row("material.submit", none, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "S",
    admInst: "S",
    professor: "S",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });
  row("material.approve", none, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "-",
    admInst: "-",
    professor: "-",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });

  // Ver filiação: "próprios" para pessoa; P para administradores de grupo e institucional.
  const affiliationRes: ResourceFor = (p, ctx) => {
    if (p === "admGrupo" || p === "admInst") {
      return {
        kind: "affiliation",
        holder: { kind: "organization", organization: ctx === "own" ? ownOrg(p) : otherOrg(p) },
      };
    }
    const a = PERSONAS[p];
    return {
      kind: "affiliation",
      holder: { kind: "user", userId: ctx === "own" && a.userId ? a.userId : "someone-else" },
    };
  };
  row("affiliation.view", affiliationRes, {
    visitante: "-",
    cadastrado: "own",
    admGrupo: "P",
    coordClube: "own",
    admInst: "P",
    professor: "own",
    moderador: "own",
    admCentauri: "S",
    superadm: "S",
  });
  row("affiliation.purchase", affiliationRes, {
    visitante: "-",
    cadastrado: "own",
    admGrupo: "P",
    coordClube: "own",
    admInst: "P",
    professor: "own",
    moderador: "own",
    admCentauri: "S",
    superadm: "S",
  });

  const sealRes: ResourceFor = (p, ctx, aff) => {
    const s = ctx === "own" && p === "admInst" ? school : otherSchool;
    return { kind: "seal_application", school: aff ? withAffiliation(s) : s };
  };
  row("seal.request", sealRes, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "-",
    admInst: "PF",
    professor: "-",
    moderador: "-",
    admCentauri: "-",
    superadm: "-",
  });

  row("post.moderate", (p, ctx) => ({ kind: "forum", organization: ctx === "own" ? ownOrg(p) : otherOrg(p) }), {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "P",
    coordClube: "-",
    admInst: "P",
    professor: "-",
    moderador: "S",
    admCentauri: "S",
    superadm: "S",
  });
  row("user.block", none, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "-",
    admInst: "-",
    professor: "-",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });
  row("user.block.propose", none, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "-",
    admInst: "-",
    professor: "-",
    moderador: "S",
    admCentauri: "S",
    superadm: "S",
  });
  row("plans.manage", none, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "-",
    admInst: "-",
    professor: "-",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });
  row("platform.settings", none, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "-",
    admInst: "-",
    professor: "-",
    moderador: "-",
    admCentauri: "-",
    superadm: "S",
  });
  row("platform_roles.manage", none, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "-",
    admInst: "-",
    professor: "-",
    moderador: "-",
    admCentauri: "-",
    superadm: "S",
  });
  row("audit.read", none, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "-",
    admInst: "-",
    professor: "-",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });

  const ticketRes: ResourceFor = (p, ctx) => {
    const a = PERSONAS[p];
    return { kind: "ticket", ownerUserId: ctx === "own" && a.userId ? a.userId : "someone-else" };
  };
  row("ticket.view", ticketRes, {
    visitante: "-",
    cadastrado: "own",
    admGrupo: "own",
    coordClube: "own",
    admInst: "own",
    professor: "own",
    moderador: "own",
    admCentauri: "S",
    superadm: "S",
  });

  row("admin.panel.access", none, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "-",
    admInst: "-",
    professor: "-",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });
  row("users.list", none, {
    visitante: "-",
    cadastrado: "-",
    admGrupo: "-",
    coordClube: "-",
    admInst: "-",
    professor: "-",
    moderador: "-",
    admCentauri: "S",
    superadm: "S",
  });
});

describe("matriz de permissões — Fase 3", () => {
  const S9 = (v: Code) => Object.fromEntries(PERSONA_NAMES.map((p) => [p, v])) as Record<Persona, Code>;
  row("school.request", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
  row("organization.review", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
  row("organization.superclub.assign", none, { ...S9("-"), superadm: "S" });
  row("organization.members.view", orgResource, {
    ...S9("-"),
    admGrupo: "P",
    coordClube: "P",
    admInst: "P",
    professor: "P",
    admCentauri: "S",
    superadm: "S",
  });
  row("forum.public.create", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
  const privateForum: ResourceFor = (p, ctx) => ({
    kind: "forum",
    organization: ctx === "own" ? ownOrg(p) : otherOrg(p),
    access: "organization",
  });
  row("forum.private.read", privateForum, {
    ...S9("-"),
    admGrupo: "P",
    coordClube: "P",
    admInst: "P",
    professor: "P",
    moderador: "S",
    admCentauri: "S",
    superadm: "S",
  });
  row("forum.private.post", privateForum, {
    ...S9("-"),
    admGrupo: "P",
    coordClube: "P",
    admInst: "P",
    professor: "P",
    moderador: "S",
    admCentauri: "S",
    superadm: "S",
  });
  row("report.create", none, { ...S9("S"), visitante: "-" });
  row("moderation.queue", orgResource, {
    ...S9("-"),
    admGrupo: "P",
    admInst: "P",
    moderador: "S",
    admCentauri: "S",
    superadm: "S",
  });
  row("user.warn", none, { ...S9("-"), moderador: "S", admCentauri: "S", superadm: "S" });
  row("user.suspend", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
});

describe("fórum privado com acesso selecionado", () => {
  const res = (onAccessList: boolean): Resource => ({
    kind: "forum",
    organization: club,
    access: "selected",
    onAccessList,
  });
  it("participante comum só entra se estiver na lista", () => {
    const m = actor("u", { memberships: [member(club, "member")] });
    expect(decide(m, "forum.private.read", res(false)).allowed).toBe(false);
    expect(decide(m, "forum.private.read", res(true)).allowed).toBe(true);
  });
  it("estar na lista sem participar da organização não basta", () => {
    expect(decide(PERSONAS.cadastrado, "forum.private.read", res(true)).allowed).toBe(false);
  });
  it("gestores da organização e de cima sempre entram", () => {
    expect(decide(PERSONAS.coordClube, "forum.private.read", res(false)).allowed).toBe(true);
    expect(decide(PERSONAS.admInst, "forum.private.read", res(false)).allowed).toBe(true);
  });
});

describe("suspensão de publicação", () => {
  const future = new Date(Date.now() + 86_400_000);
  const past = new Date(Date.now() - 1000);
  it("impede publicar em fórum público e privado, mas não ler", () => {
    const a: Actor = { ...PERSONAS.professor, postingSuspendedUntil: future };
    const res: Resource = { kind: "forum", organization: club, access: "organization" };
    expect(decide(a, "forum.public.post").allowed).toBe(false);
    expect(decide(a, "forum.private.post", res).allowed).toBe(false);
    expect(decide(a, "forum.private.read", res).allowed).toBe(true);
  });
  it("suspensão vencida não vale mais", () => {
    expect(decide({ ...PERSONAS.cadastrado, postingSuspendedUntil: past }, "forum.public.post").allowed).toBe(true);
  });
});

describe("regras adicionais", () => {
  it("administrador Centauri gerencia planos só com aprovação registrada", () => {
    expect(decide(PERSONAS.admCentauri, "plans.manage").requiresApproval).toBe(true);
    expect(decide(PERSONAS.superadm, "plans.manage").requiresApproval).toBeUndefined();
  });

  it("auditoria é parcial para administrador Centauri e completa para superadministrador", () => {
    expect(decide(PERSONAS.admCentauri, "audit.read").scope).toBe("partial");
    expect(decide(PERSONAS.superadm, "audit.read").scope).toBe("full");
  });

  it("papel herdado: administrador institucional gerencia o clube da escola", () => {
    expect(decide(PERSONAS.admInst, "membership.manage", { kind: "organization", organization: club }).allowed).toBe(
      true,
    );
  });

  it("papel não desce para cima: coordenador do clube não gerencia a escola", () => {
    expect(
      decide(PERSONAS.coordClube, "membership.manage", { kind: "organization", organization: school }).allowed,
    ).toBe(false);
  });

  it("participação pendente, convidada ou removida não dá papel", () => {
    for (const status of ["pending", "invited", "removed"] as const) {
      const a = actor("u", { memberships: [{ ...member(school, "institutional_admin"), status }] });
      expect(decide(a, "membership.manage", { kind: "organization", organization: school }).allowed).toBe(false);
    }
  });

  it("conta bloqueada só lê conteúdo público", () => {
    const blocked: Actor = { ...PERSONAS.superadm, status: "blocked" };
    expect(decide(blocked, "public.view").allowed).toBe(true);
    expect(decide(blocked, "forum.public.read").allowed).toBe(true);
    expect(decide(blocked, "forum.public.post").allowed).toBe(false);
    expect(decide(blocked, "admin.panel.access").allowed).toBe(false);
  });

  it("fórum privado: papel precisa combinar com o tipo da organização", () => {
    const g = { ...group, hasActiveAffiliation: true };
    const s = { ...school, hasActiveAffiliation: true };
    const instInGroup = actor("u1", { memberships: [member(group, "institutional_admin")] });
    const groupAdminInSchool = actor("u2", { memberships: [member(school, "group_admin")] });
    expect(decide(instInGroup, "forum.private.create", { kind: "organization", organization: g }).allowed).toBe(false);
    expect(decide(groupAdminInSchool, "forum.private.create", { kind: "organization", organization: s }).allowed).toBe(
      false,
    );
  });

  it("clube vinculado só pode ser criado dentro de escola", () => {
    const a = actor("u", { memberships: [member(group, "institutional_admin")] });
    expect(decide(a, "club.create_in_school", { kind: "organization", organization: group }).allowed).toBe(false);
  });

  it("filiação de grupo só pelo administrador do grupo (não pelo institucional)", () => {
    const res: Resource = { kind: "affiliation", holder: { kind: "organization", organization: group } };
    const a = actor("u", { memberships: [member(group, "institutional_admin")] });
    expect(decide(a, "affiliation.purchase", res).allowed).toBe(false);
    expect(decide(PERSONAS.admGrupo, "affiliation.purchase", res).allowed).toBe(true);
  });

  describe("avaliação do Selo", () => {
    const res: Resource = { kind: "seal_application", school };
    it("administrador Centauri só avalia se designado", () => {
      expect(decide(PERSONAS.admCentauri, "seal.evaluate", res).allowed).toBe(false);
      expect(decide({ ...PERSONAS.admCentauri, isSealEvaluator: true }, "seal.evaluate", res).allowed).toBe(true);
    });
    it("superadministrador avalia", () => {
      expect(decide(PERSONAS.superadm, "seal.evaluate", res).allowed).toBe(true);
    });
    it("avaliador não avalia escola da qual participa (inclusive por clube da escola)", () => {
      const evaluator: Actor = {
        ...PERSONAS.admCentauri,
        isSealEvaluator: true,
        memberships: [member(club, "teacher")],
      };
      expect(decide(evaluator, "seal.evaluate", res).allowed).toBe(false);
      expect(decide(evaluator, "seal.evaluate", { kind: "seal_application", school: otherSchool }).allowed).toBe(true);
    });
    it("demais perfis não avaliam", () => {
      for (const p of ["visitante", "cadastrado", "admInst", "moderador"] as const) {
        expect(decide({ ...PERSONAS[p], isSealEvaluator: true }, "seal.evaluate", res).allowed).toBe(false);
      }
    });
  });

  it("authorize lança ForbiddenError quando negado", () => {
    expect(() => authorize(ANONYMOUS, "admin.panel.access")).toThrow(ForbiddenError);
    expect(authorize(PERSONAS.superadm, "admin.panel.access").allowed).toBe(true);
  });
});

describe("matriz de permissões — Fase 4", () => {
  const S9 = (v: Code) => Object.fromEntries(PERSONA_NAMES.map((p) => [p, v])) as Record<Persona, Code>;
  const material =
    (access: "public" | "registered" | "affiliates"): ResourceFor =>
    () => ({ kind: "material", access });
  row("material.download", material("public"), S9("S"));
  row("material.download", material("registered"), { ...S9("S"), visitante: "-" });
  row("material.download", material("affiliates"), {
    ...S9("F"),
    visitante: "-",
    admCentauri: "S",
    superadm: "S",
  });
  row("content.manage", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
  row("calendar.manage", none, { ...S9("-"), admCentauri: "S", superadm: "S" });

  it("download de material com recurso inválido é negado", () => {
    expect(decide(PERSONAS.superadm, "material.download", { kind: "none" }).allowed).toBe(false);
  });
});

describe("matriz de permissões — Fase 5", () => {
  const S9 = (v: Code) => Object.fromEntries(PERSONA_NAMES.map((p) => [p, v])) as Record<Persona, Code>;
  row("plans.approve", none, { ...S9("-"), superadm: "S" });
  row("finance.view", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
  row("finance.refund", none, { ...S9("-"), superadm: "S" });
  row("ticket.create", none, { ...S9("S"), visitante: "-" });
  row("ticket.manage", none, { ...S9("-"), admCentauri: "S", superadm: "S" });

  it("conta bloqueada ainda abre e vê o próprio chamado (recurso)", () => {
    const blocked = { ...PERSONAS.cadastrado, status: "blocked" as const };
    expect(decide(blocked, "ticket.create").allowed).toBe(true);
    expect(decide(blocked, "ticket.view", { kind: "ticket", ownerUserId: blocked.userId! }).allowed).toBe(true);
    expect(
      decide(blocked, "affiliation.purchase", {
        kind: "affiliation",
        holder: { kind: "user", userId: blocked.userId! },
      }).allowed,
    ).toBe(false);
  });

  it("fórum privado exige plano com fóruns privados", () => {
    const org = { id: "11111111-1111-1111-1111-111111111111", type: "independent_group" as const, ancestorIds: [] };
    const admin = {
      ...PERSONAS.cadastrado,
      memberships: [
        {
          organizationId: org.id,
          organizationAncestorIds: [],
          role: "group_admin" as const,
          status: "active" as const,
        },
      ],
    };
    const res = (o: object) => ({ kind: "organization" as const, organization: { ...org, ...o } });
    expect(decide(admin, "forum.private.create", res({ hasActiveAffiliation: false })).allowed).toBe(false);
    expect(
      decide(admin, "forum.private.create", res({ hasActiveAffiliation: true, privateForums: false })).allowed,
    ).toBe(false);
    expect(
      decide(admin, "forum.private.create", res({ hasActiveAffiliation: true, privateForums: true })).allowed,
    ).toBe(true);
  });
});

describe("matriz de permissões — Fase 6", () => {
  const S9 = (v: Code) => Object.fromEntries(PERSONA_NAMES.map((p) => [p, v])) as Record<Persona, Code>;
  // Pedido do Selo: a escola "própria" do adm. institucional; para os demais, a escola S
  // (onde não são administradores institucionais).
  const sealApp: ResourceFor = (p, ctx) => ({
    kind: "seal_application",
    school: p === "admInst" ? (ctx === "own" ? school : otherSchool) : ctx === "own" ? school : otherSchool,
  });
  row("wizard.use", none, { ...S9("S"), visitante: "-" });
  row("course.register", none, { ...S9("S"), visitante: "-" });
  row("courses.manage", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
  row("courses.approve", none, { ...S9("-"), superadm: "S" });
  row("seal.manage", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
  row("seal.criteria.manage", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
  row("seal.criteria.approve", none, { ...S9("-"), superadm: "S" });
  row("seal.evaluators.manage", none, { ...S9("-"), superadm: "S" });
  row("seal.application.view", sealApp, { ...S9("-"), admInst: "P", admCentauri: "S", superadm: "S" });

  it("critérios do Selo pelo adm. Centauri exigem aprovação", () => {
    expect(decide(PERSONAS.admCentauri, "seal.criteria.manage").requiresApproval).toBe(true);
    expect(decide(PERSONAS.superadm, "seal.criteria.manage").requiresApproval).toBeFalsy();
  });

  it("conta bloqueada não usa o assistente nem se inscreve", () => {
    const blocked = { ...PERSONAS.cadastrado, status: "blocked" as const };
    expect(decide(blocked, "wizard.use").allowed).toBe(false);
    expect(decide(blocked, "course.register").allowed).toBe(false);
  });
});

describe("matriz de permissões — Membro Apoiador (D-039)", () => {
  const S9 = (v: Code) => Object.fromEntries(PERSONA_NAMES.map((p) => [p, v])) as Record<Persona, Code>;
  // "F" aqui = só com o direito de Membro Apoiador em vigor.
  row("supporter.area.view", none, { ...S9("F"), visitante: "-", admCentauri: "S", superadm: "S" });
  row("forum.exclusive.read", none, {
    ...S9("F"),
    visitante: "-",
    moderador: "S",
    admCentauri: "S",
    superadm: "S",
  });
  row("forum.exclusive.post", none, {
    ...S9("F"),
    visitante: "-",
    moderador: "S",
    admCentauri: "S",
    superadm: "S",
  });
  row("supporter_link.request", none, { ...S9("S"), visitante: "-" });
  row("supporters.manage", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
  // D-042: link de assinatura e perguntas frequentes das páginas públicas.
  row("site.manage", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
  row("organization_request.contact", none, S9("S"));
  row("organization_request.submit", none, { ...S9("S"), visitante: "-" });
  row("organization_request.review", none, { ...S9("-"), admCentauri: "S", superadm: "S" });
  row("guardian_consent.decide", none, { ...S9("S"), visitante: "-" });
  row("guardian_panel.view", none, { ...S9("S"), visitante: "-" });
  // D-046: Defesa Planetária.
  row("planetary.member", none, { ...S9("S"), visitante: "-" });
  row("planetary.campaign.apply", none, { ...S9("S"), visitante: "-" });
  row("planetary.manage", none, { ...S9("-"), admCentauri: "S", superadm: "S" });

  const supporter: Actor = { ...PERSONAS.cadastrado, entitlements: { exclusiveMaterials: false, supporter: true } };
  const audience = (level: "public" | "registered" | "supporters"): Resource => ({ kind: "audience", level });

  it("nível de acesso: público, cadastrado e apoiador", () => {
    expect(decide(ANONYMOUS, "audience.view", audience("public")).allowed).toBe(true);
    expect(decide(ANONYMOUS, "audience.view", audience("registered")).allowed).toBe(false);
    expect(decide(ANONYMOUS, "audience.view", audience("supporters")).allowed).toBe(false);
    expect(decide(PERSONAS.cadastrado, "audience.view", audience("registered")).allowed).toBe(true);
    expect(decide(PERSONAS.cadastrado, "audience.view", audience("supporters")).allowed).toBe(false);
    expect(decide(supporter, "audience.view", audience("supporters")).allowed).toBe(true);
    expect(decide(PERSONAS.admCentauri, "audience.view", audience("supporters")).allowed).toBe(true);
    // Moderador não ganha conteúdo exclusivo por ser moderador (só os fóruns, para moderar).
    expect(decide(PERSONAS.moderador, "audience.view", audience("supporters")).allowed).toBe(false);
    expect(decide(supporter, "audience.view", { kind: "none" }).allowed).toBe(false);
  });

  it("visitante com direito forjado continua bloqueado (exige cadastro)", () => {
    const forged: Actor = { ...ANONYMOUS, entitlements: { exclusiveMaterials: false, supporter: true } };
    expect(decide(forged, "supporter.area.view").allowed).toBe(false);
    expect(decide(forged, "audience.view", audience("supporters")).allowed).toBe(false);
  });

  it("apoiador suspenso ou vencido (direito desligado) perde o acesso exclusivo", () => {
    const lapsed: Actor = { ...supporter, entitlements: { exclusiveMaterials: false, supporter: false } };
    expect(decide(lapsed, "supporter.area.view").allowed).toBe(false);
    expect(decide(lapsed, "forum.exclusive.read").allowed).toBe(false);
    expect(decide(lapsed, "audience.view", audience("supporters")).allowed).toBe(false);
    expect(decide(lapsed, "material.download", { kind: "material", access: "affiliates" }).allowed).toBe(false);
  });

  it("conta bloqueada perde o acesso de apoiador", () => {
    const blocked: Actor = { ...supporter, status: "blocked" };
    expect(decide(blocked, "supporter.area.view").allowed).toBe(false);
    expect(decide(blocked, "audience.view", audience("supporters")).allowed).toBe(false);
  });

  it("apoiador baixa material exclusivo da Biblioteca", () => {
    expect(decide(supporter, "material.download", { kind: "material", access: "affiliates" }).allowed).toBe(true);
  });

  it("apoiador com publicação suspensa lê, mas não publica no fórum exclusivo", () => {
    const muted: Actor = { ...supporter, postingSuspendedUntil: new Date(Date.now() + 86_400_000) };
    expect(decide(muted, "forum.exclusive.read").allowed).toBe(true);
    expect(decide(muted, "forum.exclusive.post").allowed).toBe(false);
  });

  it("apoiador não se aprova nem gerencia apoiadores", () => {
    expect(decide(supporter, "supporters.manage").allowed).toBe(false);
    expect(decide(PERSONAS.moderador, "supporters.manage").allowed).toBe(false);
  });
});

describe("menores de idade (D-045)", () => {
  const forum: Resource = { kind: "none" };
  const teen: Actor = { ...PERSONAS.cadastrado, ageBand: "teen" };
  const child: Actor = { ...PERSONAS.cadastrado, ageBand: "child" };
  const pending: Actor = { ...PERSONAS.cadastrado, status: "pending_guardian", ageBand: "teen" };

  it("conta aguardando o responsável não faz nada além de suporte e leitura pública", () => {
    expect(decide(pending, "forum.public.post", forum).allowed).toBe(false);
    expect(decide(pending, "forum.public.post", forum).reason).toContain("responsável");
    expect(decide(pending, "course.register").allowed).toBe(false);
    expect(decide(pending, "wizard.use").allowed).toBe(false);
    expect(decide(pending, "ticket.create").allowed).toBe(true);
    expect(decide(pending, "forum.public.read").allowed).toBe(true);
  });

  it("menor usa o modo leitor: lê e baixa, mas não publica, não cria e não pede entrada", () => {
    const kidInClub: Actor = { ...child, memberships: [member(club, "member")] };
    const priv: Resource = {
      kind: "forum",
      organization: { ...club, privateForums: true, hasActiveAffiliation: true },
      access: "organization",
    };
    for (const a of [teen, child]) {
      for (const action of [
        "forum.public.post",
        "forum.exclusive.post",
        "material.submit",
        "membership.request",
        "wizard.use",
        "supporter_link.request",
        "organization_request.submit",
        "guardian_consent.decide",
        "guardian_panel.view",
      ] as const) {
        expect(decide(a, action).allowed, `${a.ageBand} ${action}`).toBe(false);
      }
      expect(decide(a, "forum.public.read").allowed).toBe(true);
      expect(decide(a, "report.create").allowed).toBe(true);
      expect(decide(a, "ticket.create").allowed).toBe(true);
      expect(decide(a, "course.register").allowed).toBe(true);
    }
    expect(decide(kidInClub, "forum.private.read", priv).allowed).toBe(true);
    expect(decide(kidInClub, "forum.private.post", priv).allowed).toBe(false);
    expect(decide({ ...kidInClub, ageBand: "adult" }, "forum.private.post", priv).allowed).toBe(true);
    expect(decide(PERSONAS.cadastrado, "supporter_link.request").allowed).toBe(true);
  });
});
