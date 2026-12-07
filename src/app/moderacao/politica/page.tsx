import type { Metadata } from "next";

export const metadata: Metadata = { title: "Política de moderação" };

/** Resumo público da Política de moderação aprovada em 07/12/2026 (D-014). */
export default function ModerationPolicyPage() {
  return (
    <article className="prose-sm mx-auto max-w-3xl space-y-5">
      <h1 className="text-2xl font-bold">Política de moderação</h1>
      <p className="text-sm text-slate-600">Versão aprovada em 07/12/2026.</p>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">O que esperamos</h2>
        <ul className="list-inside list-disc space-y-1">
          <li>Respeito: sem ofensas, assédio, discriminação ou ameaças.</li>
          <li>Ciência com responsabilidade: sem desinformação deliberada; cite fontes.</li>
          <li>Privacidade: não publique telefone, endereço, documentos ou fotos de outras pessoas.</li>
          <li>Proteção de crianças e adolescentes acima de tudo.</li>
          <li>Sem spam, propaganda comercial, política partidária ou religiosa, nem conteúdo fora do tema do fórum.</li>
          <li>Respeite direitos autorais.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Denúncias e prazos</h2>
        <ul className="list-inside list-disc space-y-1">
          <li>
            Risco a criança ou adolescente, ameaça ou exposição de dados pessoais: o conteúdo sai do ar na hora e a
            análise acontece em até 24 horas.
          </li>
          <li>Ofensa, assédio, conteúdo impróprio, desinformação ou direitos autorais: análise em até 48 horas.</li>
          <li>Spam e demais casos: análise em até 5 dias úteis.</li>
          <li>Conteúdo denunciado por 3 pessoas diferentes fica oculto até a análise.</li>
          <li>Quem denunciou recebe o resultado. Denúncias são confidenciais.</li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Medidas</h2>
        <ol className="list-inside list-decimal space-y-1">
          <li>Primeira ocorrência: o conteúdo é ocultado e a pessoa recebe orientação.</li>
          <li>Segunda: advertência formal.</li>
          <li>Terceira: suspensão de publicar por 7 dias, decidida pela administração Centauri.</li>
          <li>Depois disso: bloqueio da conta, decidido pela administração Centauri.</li>
        </ol>
        <p>
          Casos graves podem pular etapas. Advertências deixam de contar após 12 meses. Ninguém modera um caso do qual é
          parte.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Recurso</h2>
        <p>
          Você pode recorrer de uma medida uma vez, em até 15 dias, pela Central de Suporte. Outra pessoa da equipe
          revisa em até 10 dias úteis.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Transparência</h2>
        <p>A Comunidade Centauri publica a cada semestre um relatório com números de denúncias e medidas.</p>
      </section>
    </article>
  );
}
