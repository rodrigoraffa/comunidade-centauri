import type { Metadata } from "next";

export const metadata: Metadata = { title: "Termos de uso" };

/**
 * Rascunho de 12/12/2026 (D-045), publicado como provisório por decisão do Rodrigo
 * enquanto a revisão jurídica não termina. Texto-base no pacote da advogada.
 */
export default function Page() {
  return (
    <article className="mx-auto max-w-3xl space-y-4 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
      <h1 className="text-2xl font-bold">Termos de uso</h1>
      <p role="note" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
        Versão provisória (rascunho de 12/12/2026), em revisão jurídica. Mudanças relevantes serão avisadas na
        Plataforma.
      </p>

      <h2>1. Quem somos</h2>
      <p>
        A Comunidade Centauri (&quot;Plataforma&quot;) é mantida pelo Clube de Astronomia Centauri, associação sem fins
        lucrativos em formalização (&quot;Clube&quot;). Contato pela Central de Suporte da Plataforma. Ao criar uma
        conta, você aceita estes Termos e a Política de Privacidade.
      </p>

      <h2>2. Para que serve</h2>
      <p>
        A Plataforma conecta escolas, professores, estudantes e grupos independentes interessados em ciência, com
        fóruns, biblioteca, projetos Makers, calendário astronômico, cursos, eventos e o Selo Centauri. O uso básico é
        gratuito.
      </p>

      <h2>3. Quem pode usar</h2>
      <ul>
        <li>
          Maiores de 18 anos, por declaração. Menores de 18 anos podem ter conta a partir da idade mínima indicada no
          cadastro, e só depois que um dos pais ou responsável legal aprovar a conta, que fica ligada à conta dele.
        </li>
        <li>
          Contas de menores usam a Plataforma em modo leitor: leem, baixam materiais e fazem cursos, mas não publicam
          nem criam conteúdo.
        </li>
        <li>
          Quem aprova declara ser mãe, pai, tutor ou guardião legal do menor e responde por essa declaração. Pode
          retirar a aprovação a qualquer momento; a conta do menor para na hora.
        </li>
        <li>Quem declara idade falsa pode ter a conta suspensa.</li>
      </ul>

      <h2>4. Sua conta</h2>
      <p>
        Você é responsável por manter sua senha em segredo e pelas ações feitas na sua conta. Use dados verdadeiros e
        avise o Clube pela Central de Suporte se perceber uso indevido.
      </p>

      <h2>5. Regras de convivência</h2>
      <p>É proibido publicar ou enviar:</p>
      <ul>
        <li>conteúdo ilegal, violento, sexual, discriminatório, de ódio, assédio ou intimidação;</li>
        <li>qualquer conteúdo que exponha, sexualize ou coloque em risco crianças e adolescentes;</li>
        <li>dados pessoais de outras pessoas (endereço, telefone, documentos, fotos) sem autorização;</li>
        <li>propaganda comercial, político-partidária ou religiosa, correntes e golpes;</li>
        <li>pedidos de contato fora da Plataforma dirigidos a menores;</li>
        <li>conteúdo que viole direitos autorais ou de terceiros.</li>
      </ul>

      <h2>6. Moderação e denúncias</h2>
      <p>
        Qualquer usuário pode denunciar conteúdo. Casos graves são analisados em até 24 horas e os demais em até 48
        horas; conteúdo denunciado por três pessoas fica oculto até a análise. Conteúdo que viole direitos de crianças e
        adolescentes é removido assim que o Clube for comunicado pela vítima, seus responsáveis, o Ministério Público ou
        entidades de defesa, sem necessidade de ordem judicial (art. 29 da Lei 15.211/2025). Quem tiver conteúdo
        removido ou conta suspensa pode recorrer pela Central de Suporte.
      </p>

      <h2>7. Conteúdo que você publica</h2>
      <p>
        O conteúdo continua sendo seu. Ao publicar, você autoriza o Clube a exibi-lo na Plataforma, sem custo, enquanto
        estiver publicado. Materiais da biblioteca e de Makers só aparecem depois da revisão da equipe. Fotos ou vídeos
        com menores só com autorização registrada do responsável.
      </p>

      <h2>8. Organizações</h2>
      <p>
        Escolas, clubes e grupos entram por solicitação aprovada pelo Clube. Os administradores de cada organização
        respondem pelos convites e pelos espaços internos. Participar de uma organização não dispensa a aprovação do
        responsável para menores.
      </p>

      <h2>9. Assinatura de apoiador</h2>
      <p>
        O Membro Apoiador é uma assinatura individual feita só pelo Instagram, sob as regras e preços daquela
        plataforma, e só para maiores de 18 anos. A Plataforma não faz cobranças.
      </p>

      <h2>10. Disponibilidade e encerramento</h2>
      <p>
        A Plataforma está em fase de testes e pode ter interrupções ou mudanças. Você pode pedir a exclusão da conta a
        qualquer momento pela Central de Suporte; o responsável pode pedir a exclusão da conta do menor. O Clube pode
        suspender ou encerrar contas que violem estes Termos.
      </p>

      <h2>11. Lei aplicável</h2>
      <p>Estes Termos seguem a lei brasileira. Fica eleito o foro do domicílio do usuário.</p>
    </article>
  );
}
