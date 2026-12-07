import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto max-w-lg space-y-2">
      <h1 className="text-xl font-bold">Página não encontrada</h1>
      <Link href="/" className="link">
        Voltar ao início
      </Link>
    </div>
  );
}
