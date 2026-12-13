import type { Metadata } from "next";

export const metadata: Metadata = { title: "Política de privacidade" };

/**
 * Rascunho de 12/12/2026 (D-045), publicado como provisório por decisão do Rodrigo
 * enquanto a revisão jurídica não termina. Texto-base no pacote da advogada.
 */
export default function Page() {
  return (
    <article className="mx-auto max-w-3xl space-y-4 [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
      <h1 className="text-2xl font-bold">Política de privacidade</h1>
      <p role="note" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
        Versão provisória (rascunho de 12/12/2026), em revisão jurídica. Mudanças relevantes serão avisadas na
        Plataforma.
      </p>

      <h2>1. Controlador e contato</h2>
      <p>
        O controlador dos dados é o Clube de Astronomia Centauri, associação em formalização. Pedidos sobre seus dados:
        Central de Suporte da Plataforma.
      </p>

      <h2>2. Dados que coletamos</h2>
      <ul>
        <li>
          Ao criar conta: nome de exibição, e-mail e senha (guardada só de forma cifrada). Adultos declaram ter 18 anos
          ou mais; menores informam a data de nascimento e o e-mail de um responsável.
        </li>
        <li>
          Se você quiser: nome completo (para a carteirinha), município, biografia, participação em escolas e clubes,
          mensagens nos fóruns e materiais enviados.
        </li>
        <li>
          Automaticamente: registros de acesso (IP, data e hora), de segurança e de moderação, e cookies de sessão.
        </li>
        <li>
          Não coletamos documentos, CPF, telefone, endereço ou geolocalização. A página da ISS usa a sua localização só
          dentro do navegador, sem enviá-la para nós.
        </li>
      </ul>

      <h2>3. Para que usamos</h2>
      <ul>
        <li>
          Criar e manter a conta, fóruns, cursos e organizações (execução de contrato; para menores, consentimento do
          responsável, art. 14, §1º, da LGPD).
        </li>
        <li>Registrar a aprovação do responsável (art. 14, §5º, da LGPD).</li>
        <li>Moderação, segurança e prevenção de fraudes (legítimo interesse e Lei 15.211/2025).</li>
        <li>Guardar registros de acesso por 6 meses (art. 15 da Lei 12.965/2014).</li>
        <li>Enviar avisos sobre a conta e produzir estatísticas sem identificação.</li>
      </ul>
      <p>Não usamos dados para publicidade, não criamos perfis de comportamento e não vendemos dados.</p>

      <h2>4. Crianças e adolescentes</h2>
      <ul>
        <li>
          Toda conta de menor de 18 anos só funciona depois da aprovação de um dos pais ou responsável legal, dada de
          forma específica e em destaque.
        </li>
        <li>
          O responsável entra com conta própria, usando o mesmo e-mail que o menor informou, e declara o parentesco.
          Guardamos a data, a versão do texto aceito, o nome e o parentesco informados.
        </li>
        <li>Coletamos do menor só o necessário para a conta funcionar.</li>
        <li>
          O perfil do menor é sempre oculto. Não há mensagens privadas, e o menor usa a Plataforma em modo leitor, sem
          publicar nem criar conteúdo.
        </li>
        <li>
          O responsável pode ver a conta no painel do responsável, retirar a aprovação a qualquer momento (a conta para
          na hora) e pedir acesso, correção ou exclusão dos dados.
        </li>
      </ul>

      <h2>5. Com quem compartilhamos</h2>
      <p>
        Só com os fornecedores que operam a Plataforma, para essa finalidade: Supabase (banco de dados, autenticação e
        arquivos) e Vercel (hospedagem), com servidores nos Estados Unidos. Administradores de uma escola ou clube veem
        o nome de exibição e a participação dos integrantes da própria organização. Autoridades, quando a lei ou ordem
        judicial exigir.
      </p>

      <h2>6. Por quanto tempo guardamos</h2>
      <p>
        Enquanto a conta existir. Depois da exclusão, apagamos os dados em até 30 dias, exceto registros de acesso (6
        meses) e registros de aprovação do responsável, de moderação e de auditoria, guardados para defesa em eventuais
        processos.
      </p>

      <h2>7. Seus direitos</h2>
      <p>
        Você (ou o responsável, no caso de menores) pode pedir confirmação, acesso, correção, anonimização,
        portabilidade, exclusão, informação sobre compartilhamento e revogação do consentimento (art. 18 da LGPD) pela
        Central de Suporte. Respondemos em até 15 dias. Você também pode reclamar à ANPD.
      </p>

      <h2>8. Segurança e cookies</h2>
      <p>
        Senhas cifradas, conexão protegida, autorização verificada no servidor, verificação em duas etapas para a
        equipe, arquivos privados e registro de auditoria. Usamos apenas cookies necessários para a sessão e a
        segurança.
      </p>
    </article>
  );
}
