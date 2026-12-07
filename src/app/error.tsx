"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="card mx-auto max-w-lg space-y-3">
      <h1 className="text-xl font-bold">Algo deu errado</h1>
      <p className="text-slate-700">Não foi possível carregar esta página. Tente de novo em instantes.</p>
      <button type="button" onClick={reset} className="btn-secondary">
        Tentar de novo
      </button>
    </div>
  );
}
