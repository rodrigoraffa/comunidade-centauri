/**
 * Tipos da camada de permissões.
 *
 * A camada é pura (sem banco, sem rede): recebe quem está agindo (Actor), a ação
 * e o recurso, e devolve uma decisão. Quem carrega o Actor do banco é
 * `src/modules/accounts`. Assim toda regra fica testável linha a linha contra a
 * matriz de docs/USER_ROLES_PERMISSIONS.md.
 */

export const PLATFORM_ROLES = ["moderator", "centauri_admin", "super_admin"] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const ORGANIZATION_ROLES = [
  "institutional_admin",
  "club_coordinator",
  "group_admin",
  "teacher",
  "member",
] as const;
export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number];

export const ORGANIZATION_TYPES = ["school", "club", "independent_group", "team", "study_group", "superclub"] as const;
export type OrganizationType = (typeof ORGANIZATION_TYPES)[number];

export type MembershipStatus = "invited" | "pending" | "active" | "removed";
/** pending_guardian: conta de menor aguardando (ou sem) aprovação do responsável (D-045). */
export type AccountStatus = "active" | "blocked" | "pending_guardian";

/**
 * Faixa de idade (D-045). Adultos não têm data de nascimento guardada (D-009):
 * só contas de menores têm faixa calculada pela data informada.
 * child = criança (menos de 12 anos, ECA art. 2º); teen = adolescente (12 a 17).
 */
export type AgeBand = "adult" | "teen" | "child";

export interface ActorMembership {
  organizationId: string;
  /** Organizações acima desta (mãe, avó...). Um clube de escola tem a escola aqui. */
  organizationAncestorIds: readonly string[];
  role: OrganizationRole;
  status: MembershipStatus;
}

/**
 * Direitos vindos de filiações ativas (Fase 5). Calculados, nunca armazenados:
 * vencida a filiação, o direito some sem rotina extra.
 */
export interface ActorEntitlements {
  /** Pode baixar material exclusivo (filiação individual, ou de uma organização da qual participa). */
  exclusiveMaterials: boolean;
  /**
   * Membro Apoiador (D-039): filiação individual ativa, dentro da validade, de um
   * plano com direito à área do apoiador. Suspensa ou vencida, o direito some.
   */
  supporter: boolean;
}

export interface Actor {
  /** null = visitante (não autenticado). */
  userId: string | null;
  status: AccountStatus;
  platformRoles: readonly PlatformRole[];
  memberships: readonly ActorMembership[];
  entitlements: ActorEntitlements;
  /** Designado pela administração como avaliador do Selo (Fase 6). */
  isSealEvaluator: boolean;
  /** Suspensão de publicar (política de moderação, nível 3). */
  postingSuspendedUntil?: Date | null;
  /** Faixa de idade (D-045). Ausente = adulto. */
  ageBand?: AgeBand;
}

export interface OrganizationRef {
  id: string;
  type: OrganizationType;
  ancestorIds: readonly string[];
  /** Organização tem filiação ativa que dá direito ao recurso pedido (Fase 5). */
  hasActiveAffiliation?: boolean;
  /** O plano ativo da organização (ou de uma acima) inclui fóruns privados. */
  privateForums?: boolean;
}

/** Recursos sobre os quais as ações agem. */
export type Resource =
  | { kind: "none" }
  | { kind: "organization"; organization: OrganizationRef }
  | { kind: "user"; userId: string }
  | {
      kind: "affiliation";
      holder: { kind: "user"; userId: string } | { kind: "organization"; organization: OrganizationRef };
    }
  | {
      kind: "forum";
      /** null = fórum público da plataforma. */
      organization: OrganizationRef | null;
      /** Só para fóruns privados: modo de acesso e se o ator está na lista. */
      access?: "organization" | "selected";
      onAccessList?: boolean;
    }
  | { kind: "ticket"; ownerUserId: string }
  /** Material da Biblioteca ou dos Makers: nível de acesso ao download. */
  | { kind: "material"; access: "public" | "registered" | "affiliates" }
  | { kind: "seal_application"; school: OrganizationRef }
  /** Conteúdo, fórum, curso ou notícia com nível de acesso (D-039). */
  | { kind: "audience"; level: AudienceLevel };

/** Níveis de acesso: visitante, conta gratuita, Membro Apoiador (D-039). */
export const AUDIENCE_LEVELS = ["public", "registered", "supporters"] as const;
export type AudienceLevel = (typeof AUDIENCE_LEVELS)[number];

export const NO_RESOURCE: Resource = { kind: "none" };

export interface Decision {
  allowed: boolean;
  /** Motivo legível (para registro e mensagens de erro), nunca exibido com detalhes sensíveis. */
  reason: string;
  /** Escopo parcial, ex.: auditoria para administradores Centauri. */
  scope?: "full" | "partial";
  /** A ação é permitida, mas a mudança exige aprovação registrada do responsável (ex.: preços). */
  requiresApproval?: boolean;
}
