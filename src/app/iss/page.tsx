import type { Metadata } from "next";
import Link from "next/link";
import { getIssTle } from "@/adapters/orbits/celestrak";
import { CAPITALS } from "@/modules/calendar";
import { IssPasses } from "./iss-passes";

export const metadata: Metadata = {
  title: "Passagens da ISS",
  description: "Quando a Estação Espacial Internacional vai passar visível no céu da sua cidade.",
};

export default async function IssPage() {
  const tle = await getIssTle();
  const cities = CAPITALS.map(({ ibge, name, uf, lat, lon, timeZone }) => ({ ibge, name, uf, lat, lon, timeZone }));

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Observe a ISS</h1>
        <p className="max-w-3xl text-slate-700">
          A Estação Espacial Internacional dá uma volta na Terra a cada 90 minutos, a cerca de 420 km de altura. Ela
          fica visível a olho nu logo depois do pôr do Sol ou um pouco antes do nascer do Sol, quando o céu já está
          escuro e ela ainda está iluminada pelo Sol. Veja abaixo as próximas passagens visíveis de onde você está.
        </p>
      </div>

      {tle ? (
        <IssPasses tle={tle} cities={cities} />
      ) : (
        <p role="alert" className="card border-amber-300 bg-amber-50">
          Não conseguimos obter os dados orbitais da ISS agora. Tente de novo em alguns minutos.
        </p>
      )}

      <section className="card space-y-2" aria-labelledby="dicas">
        <h2 id="dicas" className="text-lg font-semibold">
          Como observar
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-slate-700">
          <li>Não precisa de telescópio nem binóculo: a ISS é um ponto brilhante que cruza o céu em poucos minutos.</li>
          <li>
            Ela não pisca e não tem luzes coloridas (avião pisca). Às vezes some no meio do céu: é quando entra na
            sombra da Terra.
          </li>
          <li>
            Chegue alguns minutos antes, olhe para a direção em que ela aparece e use a altura (em graus) como guia: o
            punho fechado com o braço esticado cobre uns 10°.
          </li>
          <li>Os horários podem mudar alguns minutos quando a estação faz manobras. Confira de novo no dia.</li>
        </ul>
        <p className="text-sm text-slate-600">
          Veja também o <Link href="/calendario">calendário astronômico</Link>.
        </p>
      </section>
    </div>
  );
}
