import Link from "next/link";

export default function ForbiddenPage() {
  return (
    <div className="card mx-auto max-w-lg space-y-2">
      <h1 className="text-xl font-bold">Acesso negado</h1>
      <p className="text-slate-700">Sua conta não tem permissão para acessar esta área.</p>
      <Link href="/" className="link">
        Voltar ao início
      </Link>
    </div>
  );
}
