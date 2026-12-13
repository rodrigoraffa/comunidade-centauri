import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Checkbox, Field } from "@/components/form";
import { getDb } from "@/lib/db";
import { getOwnProfile } from "@/modules/accounts";
import { isGuardian } from "@/modules/minors";
import { requireUser } from "@/modules/accounts/session";
import { updateProfileAction } from "./actions";

export const metadata: Metadata = { title: "Minha conta" };

const ROLE_LABELS: Record<string, string> = {
  moderator: "Moderador",
  centauri_admin: "Administrador Centauri",
  super_admin: "Superadministrador",
};

export default async function AccountPage() {
  const actor = await requireUser("/conta");
  const profile = await getOwnProfile(getDb(), actor);
  if (!profile) return null;
  // D-045: perfil de menor fica sempre oculto; responsável vê o atalho do painel.
  const minor = actor.ageBand === "teen" || actor.ageBand === "child";
  const guardian = !minor && (await isGuardian(getDb(), actor.userId));
  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <section className="card space-y-4" aria-labelledby="perfil">
        <h1 id="perfil" className="text-2xl font-bold">
          Meu perfil
        </h1>
        <ActionForm action={updateProfileAction} submitLabel="Salvar">
          <Field
            name="displayName"
            label="Nome de exibição"
            defaultValue={profile.displayName}
            required
            maxLength={80}
          />
          <Field
            name="fullName"
            label="Nome completo"
            defaultValue={profile.fullName ?? ""}
            maxLength={120}
            autoComplete="name"
            hint="Opcional e privado. Aparece só para você, na sua carteirinha de membro."
          />
          <Field
            name="municipalityIbge"
            label="Município (código IBGE)"
            inputMode="numeric"
            maxLength={7}
            defaultValue={profile.municipalityIbge ?? ""}
            hint="Opcional. Usado para o calendário astronômico local. Em breve você poderá buscar pelo nome da cidade."
          />
          <Field name="bio" label="Sobre você" type="textarea" maxLength={500} defaultValue={profile.bio ?? ""} />
          {minor ? (
            <p className="text-sm text-slate-700">
              Seu perfil fica sempre oculto: as outras pessoas veem só o seu nome de exibição.
            </p>
          ) : (
            <Checkbox name="profilePublic" defaultChecked={profile.profilePublic}>
              Mostrar minha apresentação para outras pessoas cadastradas. Sem esta opção, os outros veem só o seu nome.
            </Checkbox>
          )}
        </ActionForm>
      </section>
      <aside className="space-y-4">
        <div className="card space-y-2">
          <h2 className="font-semibold">Comunidade</h2>
          <Link href="/conta/carteirinha" className="link text-sm">
            Meus dados de membro e carteirinha
          </Link>
          <br />
          <Link href="/organizacoes/minhas" className="link text-sm">
            Minhas organizações
          </Link>
          <br />
          <Link href={`/u/${actor.userId}`} className="link text-sm">
            Ver meu perfil como os outros veem
          </Link>
          <br />
          <Link href="/notificacoes" className="link text-sm">
            Notificações
          </Link>
          {guardian ? (
            <>
              <br />
              <Link href="/conta/responsavel" className="link text-sm">
                Painel do responsável
              </Link>
            </>
          ) : null}
        </div>
        <div className="card space-y-2">
          <h2 className="font-semibold">Membro Apoiador</h2>
          <p className="text-sm">
            {actor.entitlements.supporter
              ? "Você é Membro Apoiador da Comunidade Centauri."
              : "Assine pelo Instagram e vincule aqui para liberar as áreas exclusivas."}
          </p>
          <Link href="/apoiador" className="link text-sm">
            {actor.entitlements.supporter ? "Ver minha vinculação" : "Tornar-me Membro Apoiador"}
          </Link>
        </div>
        <div className="card space-y-2">
          <h2 className="font-semibold">Filiação e atendimento</h2>
          <Link href="/conta/filiacoes" className="link text-sm">
            Filiações e pagamentos
          </Link>
          <br />
          <Link href="/suporte" className="link text-sm">
            Meus chamados
          </Link>
        </div>
        <div className="card space-y-2">
          <h2 className="font-semibold">Formação</h2>
          <Link href="/conta/cursos" className="link text-sm">
            Meus cursos, eventos e certificados
          </Link>
          <br />
          <Link href="/assistente" className="link text-sm">
            Meus planos de clube (Crie seu clube de astronomia)
          </Link>
          <br />
          <Link href="/selo" className="link text-sm">
            Selo Centauri
          </Link>
        </div>
        <div className="card space-y-2">
          <h2 className="font-semibold">Segurança</h2>
          <Link href="/conta/seguranca" className="link text-sm">
            Verificação em duas etapas
          </Link>
          <br />
          <Link href="/redefinir-senha" className="link text-sm">
            Trocar senha
          </Link>
        </div>
        {actor.platformRoles.length > 0 ? (
          <div className="card">
            <h2 className="font-semibold">Papéis na plataforma</h2>
            <ul className="mt-2 list-inside list-disc text-sm">
              {actor.platformRoles.map((r) => (
                <li key={r}>{ROLE_LABELS[r] ?? r}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
