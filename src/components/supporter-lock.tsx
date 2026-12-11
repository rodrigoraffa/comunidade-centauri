import Link from "next/link";
import { Icon } from "@/components/icons";

/**
 * Aviso de área exclusiva dos Membros Apoiadores (D-039). É só interface: o bloqueio de verdade é
 * feito no servidor pela camada de permissões antes de qualquer dado exclusivo ser carregado.
 */
export function SupporterLock({
  title = "Exclusivo para Membros Apoiadores",
  children,
  loggedIn,
}: {
  title?: string;
  children?: React.ReactNode;
  loggedIn: boolean;
}) {
  return (
    <section aria-labelledby="exclusivo" className="card mx-auto max-w-2xl space-y-4 text-center">
      <span className="icon-tile mx-auto text-star-500">
        <Icon name="heart" />
      </span>
      <h2 id="exclusivo" className="text-xl font-semibold">
        {title}
      </h2>
      <p className="text-slate-700">
        {children ??
          "Este conteúdo faz parte da área do Membro Apoiador da Comunidade Centauri. A assinatura é feita pelo Instagram do Clube e ajuda a manter a divulgação científica."}
      </p>
      <div className="flex flex-col justify-center gap-3 sm:flex-row">
        <Link href="/apoiador" className="btn-primary">
          Como me tornar Membro Apoiador
        </Link>
        {loggedIn ? null : (
          <Link href="/entrar" className="btn-secondary">
            Já sou apoiador, entrar
          </Link>
        )}
      </div>
    </section>
  );
}
