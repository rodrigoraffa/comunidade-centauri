import type { Actor, Decision, OrganizationRef, OrganizationRole, PlatformRole, Resource } from "./types";

/**
 * Ações da plataforma. Cada uma corresponde a uma linha da matriz em
 * docs/USER_ROLES_PERMISSIONS.md (as marcadas "fora da matriz" foram
 * acrescentadas para o painel e estão documentadas lá).
 */
export const ACTIONS = [
  "public.view",
  "forum.public.read",
  "forum.public.post",
  "group.create",
  "membership.request",
  "membership.manage",
  "organization.page.edit",
  "organization.projects.edit",
  "club.create_in_school",
  "forum.private.create",
  "material.exclusive.download",
  "material.submit",
  "material.approve",
  "affiliation.view",
  "affiliation.purchase",
  "seal.request",
  "seal.evaluate",
  "post.moderate",
  "user.block",
  "user.block.propose",
  "plans.manage",
  "platform.settings",
  "platform_roles.manage",
  "audit.read",
  "ticket.view",
  // Fora da matriz (painel administrativo):
  "admin.panel.access",
  "users.list",
  // Fase 3:
  "school.request",
  "organization.review",
  "organization.members.view",
  "forum.public.create",
  "forum.private.read",
  "forum.private.post",
  "report.create",
  "moderation.queue",
  "user.warn",
  "user.suspend",
  // Fase 4:
  "material.download",
  "content.manage",
  "calendar.manage",
  // Fase 5:
  "plans.approve",
  "finance.view",
  "finance.refund",
  "ticket.create",
  "ticket.manage",
  // Fase 6:
  "wizard.use",
  "courses.manage",
  "courses.approve",
  "course.register",
  "seal.application.view",
  "seal.manage",
  "seal.criteria.manage",
  "seal.criteria.approve",
  "seal.evaluators.manage",
  // Superclube (D-034):
  "organization.superclub.assign",
  // Membro Apoiador (D-039):
  "audience.view",
  "supporter.area.view",
  "forum.exclusive.read",
  "forum.exclusive.post",
  "supporter_link.request",
  "supporters.manage",
  // D-042: link de assinatura e perguntas frequentes das páginas públicas.
  "site.manage",
  // D-043: organizações entram por solicitação com aprovação da administração.
  "organization_request.contact",
  "organization_request.submit",
  "organization_request.review",
  // D-045: cadastro de menores com aprovação do responsável.
  "guardian_consent.decide",
  "guardian_panel.view",
  // D-046: Defesa Planetária.
  "planetary.member",
  "planetary.campaign.apply",
  "planetary.manage",
] as const;
export type Action = (typeof ACTIONS)[number];

const allow = (reason: string, extra: Partial<Decision> = {}): Decision => ({
  allowed: true,
  reason,
  ...extra,
});
const deny = (reason: string): Decision => ({ allowed: false, reason });

function hasPlatformRole(actor: Actor, ...roles: PlatformRole[]): boolean {
  return actor.platformRoles.some((r) => roles.includes(r));
}

const isCentauriAdmin = (a: Actor) => hasPlatformRole(a, "centauri_admin", "super_admin");
const isSuperAdmin = (a: Actor) => hasPlatformRole(a, "super_admin");
const isRegistered = (a: Actor) => a.userId !== null;
const isModerationTeam = (a: Actor) => hasPlatformRole(a, "moderator", "centauri_admin", "super_admin");
/** Membro Apoiador com direito em vigor (calculado da filiação, nunca gravado no perfil). */
const isSupporter = (a: Actor) => isRegistered(a) && a.entitlements.supporter;

/** Suspensão de publicar em vigor (política de moderação, nível 3). */
export function isPostingSuspended(actor: Actor, now: Date = new Date()): boolean {
  return Boolean(actor.postingSuspendedUntil && actor.postingSuspendedUntil.getTime() > now.getTime());
}

/**
 * Papéis ativos do ator que valem para a organização: os da própria organização
 * e os herdados de organizações acima dela (ex.: o administrador institucional
 * da escola vale nos clubes da escola).
 */
export function rolesInOrganization(actor: Actor, org: OrganizationRef): Set<OrganizationRole> {
  const scope = new Set([org.id, ...org.ancestorIds]);
  const roles = new Set<OrganizationRole>();
  for (const m of actor.memberships) {
    if (m.status === "active" && scope.has(m.organizationId)) roles.add(m.role);
  }
  return roles;
}

function hasOrgRole(actor: Actor, org: OrganizationRef, ...roles: OrganizationRole[]): boolean {
  const mine = rolesInOrganization(actor, org);
  return roles.some((r) => mine.has(r));
}

/** O ator participa (qualquer papel ativo) da organização ou de algo abaixo dela. */
export function participatesIn(actor: Actor, org: OrganizationRef): boolean {
  return actor.memberships.some(
    (m) => m.status === "active" && (m.organizationId === org.id || m.organizationAncestorIds.includes(org.id)),
  );
}

const MANAGERS: OrganizationRole[] = ["group_admin", "club_coordinator", "institutional_admin"];

type Rule = (actor: Actor, resource: Resource) => Decision;

/**
 * Acesso a fórum privado: equipe de moderação e administração; administradores
 * da organização (e de organizações acima); participantes ativos quando o acesso
 * é da organização inteira; ou quem está na lista quando o acesso é selecionado.
 */
function privateForumAccess(a: Actor, r: Resource): Decision {
  if (r.kind !== "forum" || !r.organization) return deny("recurso inválido");
  if (hasPlatformRole(a, "moderator", "centauri_admin", "super_admin")) return allow("moderação da plataforma");
  const roles = rolesInOrganization(a, r.organization);
  if (["institutional_admin", "group_admin", "club_coordinator"].some((x) => roles.has(x as OrganizationRole))) {
    return allow("gestor da organização");
  }
  if (r.access === "selected") {
    return r.onAccessList && roles.size > 0
      ? allow("participante autorizado")
      : deny("fórum restrito a participantes autorizados");
  }
  return roles.size > 0 ? allow("participante da organização") : deny("só participantes da organização");
}

function requireOrg(resource: Resource): OrganizationRef | null {
  if (resource.kind === "organization") return resource.organization;
  if (resource.kind === "forum") return resource.organization;
  return null;
}

const RULES: Record<Action, Rule> = {
  "public.view": () => allow("conteúdo público"),
  "forum.public.read": () => allow("fórum público"),

  "forum.public.post": (a) => {
    if (!isRegistered(a)) return deny("exige cadastro");
    if (isPostingSuspended(a)) return deny("publicação suspensa");
    return allow("usuário cadastrado");
  },
  // D-043: criação direta só pela administração; os demais usam a solicitação.
  "group.create": (a) =>
    isCentauriAdmin(a) ? allow("administração Centauri") : deny("organizações entram por solicitação (D-043)"),
  "membership.request": (a) => (isRegistered(a) ? allow("usuário cadastrado") : deny("exige cadastro")),

  "membership.manage": (a, r) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    const org = requireOrg(r);
    if (org && hasOrgRole(a, org, ...MANAGERS)) return allow("gestor da organização");
    return deny("só gestores da organização");
  },

  "organization.page.edit": (a, r) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    const org = requireOrg(r);
    if (org && hasOrgRole(a, org, ...MANAGERS)) return allow("gestor da organização");
    return deny("só gestores da organização");
  },

  "organization.projects.edit": (a, r) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    const org = requireOrg(r);
    if (org && hasOrgRole(a, org, ...MANAGERS, "teacher")) return allow("gestor ou professor da organização");
    return deny("só gestores e professores da organização");
  },

  "club.create_in_school": (a, r) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    const org = requireOrg(r);
    if (!org || org.type !== "school") return deny("clubes vinculados só dentro de escolas");
    if (hasOrgRole(a, org, "institutional_admin")) return allow("administrador institucional da escola");
    return deny("só o administrador institucional da escola");
  },

  // Escola: administrador institucional. Grupo independente: administrador do grupo (D-013).
  // Nos dois casos, só com filiação ativa da organização.
  "forum.private.create": (a, r) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    const org = requireOrg(r);
    if (!org) return deny("fórum privado precisa de organização");
    const isManager =
      (org.type === "school" && hasOrgRole(a, org, "institutional_admin")) ||
      ((org.type === "independent_group" || org.type === "superclub") && hasOrgRole(a, org, "group_admin"));
    if (!isManager) return deny("só administrador institucional da escola ou administrador do grupo");
    if (!org.hasActiveAffiliation) return deny("exige filiação ativa da organização");
    if (org.privateForums === false) return deny("o plano da filiação não inclui fóruns privados");
    return allow("administrador com filiação ativa");
  },

  "material.exclusive.download": (a) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    if (!isRegistered(a)) return deny("exige cadastro");
    if (a.entitlements.exclusiveMaterials) return allow("filiação ativa com direito");
    if (isSupporter(a)) return allow("Membro Apoiador");
    return deny("exige filiação ativa que dê direito ao material");
  },

  "material.submit": (a) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    const ok = a.memberships.some(
      (m) =>
        m.status === "active" &&
        (m.role === "club_coordinator" || m.role === "institutional_admin" || m.role === "teacher"),
    );
    return ok
      ? allow("coordenador, administrador institucional ou professor")
      : deny("perfil sem permissão de submissão");
  },

  "material.approve": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),

  "affiliation.view": (a, r) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    if (r.kind !== "affiliation") return deny("recurso inválido");
    if (r.holder.kind === "user") {
      return a.userId !== null && a.userId === r.holder.userId
        ? allow("própria filiação")
        : deny("filiação de outra pessoa");
    }
    return hasOrgRole(a, r.holder.organization, "group_admin", "institutional_admin")
      ? allow("administrador da organização titular")
      : deny("só administradores da organização titular");
  },

  "affiliation.purchase": (a, r) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    if (r.kind !== "affiliation") return deny("recurso inválido");
    if (r.holder.kind === "user") {
      return a.userId !== null && a.userId === r.holder.userId
        ? allow("filiação individual própria")
        : deny("só a própria filiação individual");
    }
    const org = r.holder.organization;
    if (org.type === "school") {
      return hasOrgRole(a, org, "institutional_admin")
        ? allow("filiação institucional")
        : deny("só administrador institucional");
    }
    return hasOrgRole(a, org, "group_admin") ? allow("filiação de grupo") : deny("só administrador do grupo");
  },

  // Matriz: só o administrador institucional, com filiação ativa (nem a administração Centauri pede pela escola).
  "seal.request": (a, r) => {
    if (r.kind !== "seal_application" || r.school.type !== "school") return deny("Selo é só para escolas");
    if (!hasOrgRole(a, r.school, "institutional_admin")) return deny("só administrador institucional da escola");
    if (!r.school.hasActiveAffiliation) return deny("exige filiação institucional ativa");
    return allow("administrador institucional com filiação ativa");
  },

  "seal.evaluate": (a, r) => {
    if (r.kind !== "seal_application") return deny("recurso inválido");
    const canEvaluate = isSuperAdmin(a) || (hasPlatformRole(a, "centauri_admin") && a.isSealEvaluator);
    if (!canEvaluate) return deny("só avaliador designado ou superadministrador");
    if (participatesIn(a, r.school)) return deny("avaliador não avalia escola da qual participa");
    return allow("avaliador sem conflito de interesse");
  },

  "post.moderate": (a, r) => {
    if (hasPlatformRole(a, "moderator", "centauri_admin", "super_admin")) return allow("moderação da plataforma");
    const org = requireOrg(r);
    if (r.kind === "forum" && org && hasOrgRole(a, org, "group_admin", "institutional_admin")) {
      return allow("administrador do fórum da própria organização");
    }
    return deny("só moderação ou administradores do fórum");
  },

  "user.block": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),
  "user.block.propose": (a) =>
    hasPlatformRole(a, "moderator", "centauri_admin", "super_admin") ? allow("moderação") : deny("só moderação"),

  "plans.manage": (a) => {
    if (isSuperAdmin(a)) return allow("superadministrador");
    if (hasPlatformRole(a, "centauri_admin")) return allow("administração Centauri", { requiresApproval: true });
    return deny("só administração Centauri");
  },

  "platform.settings": (a) => (isSuperAdmin(a) ? allow("superadministrador") : deny("só superadministrador")),
  "platform_roles.manage": (a) => (isSuperAdmin(a) ? allow("superadministrador") : deny("só superadministrador")),

  "audit.read": (a) => {
    if (isSuperAdmin(a)) return allow("superadministrador", { scope: "full" });
    if (hasPlatformRole(a, "centauri_admin")) return allow("administração Centauri", { scope: "partial" });
    return deny("só administração Centauri");
  },

  "ticket.view": (a, r) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri", { scope: "full" });
    if (r.kind === "ticket" && a.userId !== null && r.ownerUserId === a.userId) return allow("próprio chamado");
    return deny("só os próprios chamados");
  },

  "school.request": (a) =>
    isCentauriAdmin(a) ? allow("administração Centauri") : deny("escolas entram por solicitação (D-043)"),

  "organization.review": (a) =>
    isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri"),

  // Só existe um Superclube; a escolha é do superadministrador (D-034).
  "organization.superclub.assign": (a) =>
    isSuperAdmin(a) ? allow("superadministrador") : deny("só superadministrador"),

  "organization.members.view": (a, r) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    const org = requireOrg(r);
    if (org && rolesInOrganization(a, org).size > 0) return allow("participante da organização");
    return deny("só participantes da organização");
  },

  "forum.public.create": (a) =>
    isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri"),

  "forum.private.read": (a, r) => privateForumAccess(a, r),

  "forum.private.post": (a, r) => {
    const d = privateForumAccess(a, r);
    if (!d.allowed) return d;
    if (isPostingSuspended(a)) return deny("publicação suspensa");
    return d;
  },

  "report.create": (a) => (isRegistered(a) ? allow("usuário cadastrado") : deny("exige cadastro")),

  // Fila de moderação: equipe da plataforma vê tudo; administradores de grupo e
  // institucional veem a fila da própria organização.
  "moderation.queue": (a, r) => {
    if (isModerationTeam(a)) return allow("moderação da plataforma", { scope: "full" });
    const org = requireOrg(r);
    if (org && hasOrgRole(a, org, "group_admin", "institutional_admin")) {
      return allow("administrador da organização", { scope: "partial" });
    }
    return deny("só moderação ou administradores da organização");
  },

  "user.warn": (a) => (isModerationTeam(a) ? allow("moderação") : deny("só moderação")),
  "user.suspend": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),

  // Download conforme o nível do material. "affiliates" segue a regra de material exclusivo.
  "material.download": (a, r) => {
    if (r.kind !== "material") return deny("recurso inválido");
    if (r.access === "public") return allow("material público");
    if (r.access === "registered") return isRegistered(a) ? allow("usuário cadastrado") : deny("exige cadastro");
    return RULES["material.exclusive.download"](a, r);
  },

  "content.manage": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),
  "calendar.manage": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),

  // Fase 5. Aprovar plano (preço) é decisão institucional: só superadministrador (D-022).
  "plans.approve": (a) => (isSuperAdmin(a) ? allow("superadministrador") : deny("só superadministrador")),
  "finance.view": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),
  "finance.refund": (a) => (isSuperAdmin(a) ? allow("superadministrador") : deny("só superadministrador")),
  "ticket.create": (a) => (isRegistered(a) ? allow("usuário cadastrado") : deny("exige cadastro")),
  "ticket.manage": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),

  // Fase 6. Preço de curso pago e critérios do Selo são decisões institucionais:
  // só o superadministrador aprova (mesmo modelo dos planos, D-022).
  "wizard.use": (a) => (isRegistered(a) ? allow("usuário cadastrado") : deny("exige cadastro")),
  "courses.manage": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),
  "courses.approve": (a) => (isSuperAdmin(a) ? allow("superadministrador") : deny("só superadministrador")),
  "course.register": (a) => (isRegistered(a) ? allow("usuário cadastrado") : deny("exige cadastro")),
  "seal.application.view": (a, r) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    if (r.kind !== "seal_application") return deny("recurso inválido");
    return hasOrgRole(a, r.school, "institutional_admin")
      ? allow("administrador institucional da escola")
      : deny("só a escola e a administração Centauri");
  },
  "seal.manage": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),
  "seal.criteria.manage": (a) => {
    if (isSuperAdmin(a)) return allow("superadministrador");
    if (hasPlatformRole(a, "centauri_admin")) return allow("administração Centauri", { requiresApproval: true });
    return deny("só administração Centauri");
  },
  "seal.criteria.approve": (a) => (isSuperAdmin(a) ? allow("superadministrador") : deny("só superadministrador")),
  "seal.evaluators.manage": (a) => (isSuperAdmin(a) ? allow("superadministrador") : deny("só superadministrador")),

  // Membro Apoiador (D-039). Nível de acesso de conteúdo, curso, notícia ou calendário.
  "audience.view": (a, r) => {
    if (r.kind !== "audience") return deny("recurso inválido");
    if (r.level === "public") return allow("conteúdo público");
    if (!isRegistered(a)) return deny("exige cadastro");
    if (r.level === "registered") return allow("usuário cadastrado");
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    return isSupporter(a) ? allow("Membro Apoiador") : deny("exclusivo para Membros Apoiadores");
  },
  // Áreas inteiras exclusivas (painel do membro completo, Makers, Missões, ferramentas).
  "supporter.area.view": (a) => {
    if (isCentauriAdmin(a)) return allow("administração Centauri");
    return isSupporter(a) ? allow("Membro Apoiador") : deny("exclusivo para Membros Apoiadores");
  },
  // Fóruns exclusivos: a moderação lê para moderar; publicar exige ser apoiador.
  "forum.exclusive.read": (a) => {
    if (isModerationTeam(a)) return allow("moderação da plataforma");
    return isSupporter(a) ? allow("Membro Apoiador") : deny("exclusivo para Membros Apoiadores");
  },
  "forum.exclusive.post": (a) => {
    if (!isModerationTeam(a) && !isSupporter(a)) return deny("exclusivo para Membros Apoiadores");
    if (isPostingSuspended(a)) return deny("publicação suspensa");
    return allow(isSupporter(a) ? "Membro Apoiador" : "moderação da plataforma");
  },
  // Pedir a vinculação da assinatura do Instagram: qualquer conta (a aprovação é manual).
  "supporter_link.request": (a) => (isRegistered(a) ? allow("usuário cadastrado") : deny("exige cadastro")),
  // Aprovar, rejeitar, renovar, suspender e ver o histórico de apoiadores. Moderador não.
  "supporters.manage": (a) =>
    isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri"),

  "site.manage": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),

  // Pedido de contato na página pública: qualquer pessoa (limite por IP no serviço).
  "organization_request.contact": () => allow("página pública"),
  // Preencher o formulário: conta cadastrada com o link enviado pelo Clube (conferido no serviço).
  "organization_request.submit": (a) => (isRegistered(a) ? allow("usuário cadastrado") : deny("exige cadastro")),
  // Ver, analisar, aprovar e recusar solicitações (inclui dados do responsável). Moderador não.
  "organization_request.review": (a) =>
    isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri"),

  // D-045: aprovar ou recusar a conta de um menor pelo link (o serviço confere o e-mail
  // confirmado da sessão contra o e-mail informado pelo menor). Só adulto cadastrado.
  "guardian_consent.decide": (a) => (isRegistered(a) ? allow("adulto cadastrado") : deny("exige cadastro")),
  // Painel do responsável: o serviço mostra só os menores ligados à própria conta.
  "guardian_panel.view": (a) => (isRegistered(a) ? allow("adulto cadastrado") : deny("exige cadastro")),

  // D-046: área de membros da Defesa Planetária (treinamento, estação, biblioteca, meu programa).
  // Menores participam (modo leitor não impede estudar nem participar de campanhas).
  "planetary.member": (a) => (isRegistered(a) ? allow("usuário cadastrado") : deny("exige cadastro")),
  "planetary.campaign.apply": (a) => (isRegistered(a) ? allow("usuário cadastrado") : deny("exige cadastro")),
  // Campanhas, conteúdo, validações, XP e certificados: só a administração Centauri (Rodrigo, 13/12/2026).
  "planetary.manage": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),

  "admin.panel.access": (a) =>
    isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri"),
  "users.list": (a) => (isCentauriAdmin(a) ? allow("administração Centauri") : deny("só administração Centauri")),
};

/** Ações que continuam valendo para conta bloqueada (só leitura pública). */
// Conta bloqueada ainda pode abrir e acompanhar chamados (recurso pela Central de Suporte).
const ALLOWED_WHEN_BLOCKED: ReadonlySet<Action> = new Set([
  "public.view",
  "forum.public.read",
  "ticket.create",
  "ticket.view",
]);

/**
 * D-045, "modo leitor": menor de idade lê, baixa materiais, acompanha cursos e calendário,
 * mas não publica, não cria nada, não pede para entrar em organizações, não compra e não
 * age como responsável. Nada que exponha o nome ou dados dele a outras pessoas.
 * Denunciar e abrir chamado continuam permitidos (proteção).
 */
const DENIED_TO_MINORS: ReadonlySet<Action> = new Set([
  "forum.public.post",
  "forum.private.post",
  "forum.exclusive.post",
  "forum.public.create",
  "forum.private.create",
  "material.submit",
  "group.create",
  "school.request",
  "club.create_in_school",
  "organization.page.edit",
  "organization.projects.edit",
  "membership.request",
  "wizard.use",
  "affiliation.purchase",
  "seal.request",
  "supporter_link.request",
  "organization_request.submit",
  "guardian_consent.decide",
  "guardian_panel.view",
]);

/** Decide se o ator pode executar a ação sobre o recurso. Função pura. */
export function decide(actor: Actor, action: Action, resource: Resource = { kind: "none" }): Decision {
  // Conta bloqueada ou de menor ainda sem aprovação do responsável (D-045).
  if (actor.status !== "active" && !ALLOWED_WHEN_BLOCKED.has(action)) {
    return deny(actor.status === "pending_guardian" ? "aguardando aprovação do responsável" : "conta bloqueada");
  }
  const minor = actor.ageBand === "teen" || actor.ageBand === "child";
  if (minor && DENIED_TO_MINORS.has(action)) return deny("menores de idade usam o modo leitor (D-045)");
  const rule = RULES[action];
  if (!rule) return deny("ação desconhecida");
  return rule(actor, resource);
}

export function can(actor: Actor, action: Action, resource?: Resource): boolean {
  return decide(actor, action, resource).allowed;
}

export class ForbiddenError extends Error {
  readonly action: Action;
  constructor(action: Action, reason: string) {
    super(`Acesso negado (${action}): ${reason}`);
    this.name = "ForbiddenError";
    this.action = action;
  }
}

/** Lança ForbiddenError se não for permitido. Use em toda ação de servidor. */
export function authorize(actor: Actor, action: Action, resource?: Resource): Decision {
  const d = decide(actor, action, resource);
  if (!d.allowed) throw new ForbiddenError(action, d.reason);
  return d;
}

export const ANONYMOUS: Actor = Object.freeze({
  userId: null,
  status: "active",
  platformRoles: [],
  memberships: [],
  entitlements: { exclusiveMaterials: false, supporter: false },
  isSealEvaluator: false,
}) as Actor;
