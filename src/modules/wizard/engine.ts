/**
 * Regras do Assistente de Criação de Clubes (Documento Mestre 5.5).
 *
 * Função pura: recebe as respostas e devolve o relatório. Nada de IA aqui; cada
 * recomendação sai de uma regra explícita ligada às respostas, para evitar
 * conselhos genéricos e permitir revisão pela equipe Centauri. Ao mudar uma
 * regra, suba RULES_VERSION: o relatório guardado registra a versão usada.
 */
import { z } from "zod";

export const RULES_VERSION = "2026-12-08.1";

// ---------------------------------------------------------------------------
// Perguntas
// ---------------------------------------------------------------------------

export const INSTITUTION_TYPES = {
  public_school: "Escola pública",
  private_school: "Escola particular",
  independent_group: "Grupo independente",
  higher_education: "Instituição de ensino superior",
  other: "Outra instituição (museu, ONG, espaço cultural)",
} as const;

export const AGE_RANGES = {
  under_10: "Até 10 anos",
  "10_14": "De 10 a 14 anos",
  "15_17": "De 15 a 17 anos",
  adults: "18 anos ou mais",
  mixed: "Idades variadas",
} as const;

export const SCHOOL_LEVELS = {
  fundamental_1: "Ensino fundamental (anos iniciais)",
  fundamental_2: "Ensino fundamental (anos finais)",
  medio: "Ensino médio",
  tecnico: "Ensino técnico",
  superior: "Ensino superior",
  none: "Sem vínculo escolar",
} as const;

export const AREAS = {
  astronomy: "Astronomia",
  physics: "Física",
  chemistry: "Química",
  biology: "Biologia",
  environment: "Meio ambiente",
  math: "Matemática",
  robotics: "Robótica e programação",
  rocketry: "Foguetes",
} as const;

export const PARTICIPANTS = {
  up_to_10: "Até 10",
  "11_25": "De 11 a 25",
  "26_50": "De 26 a 50",
  over_50: "Mais de 50",
} as const;

export const RESOURCES = {
  telescope: "Telescópio",
  binoculars: "Binóculos",
  computers: "Computadores",
  internet: "Internet estável",
  lab_materials: "Materiais de laboratório",
  maker_kit: "Kits de robótica ou eletrônica",
  printer_3d: "Impressora 3D",
  budget: "Verba própria para compras",
} as const;

export const INFRASTRUCTURE = {
  classroom: "Sala de aula disponível",
  lab: "Laboratório de ciências",
  outdoor: "Pátio ou quadra a céu aberto",
  dark_sky: "Local com céu escuro à noite",
  maker_space: "Espaço maker",
  auditorium: "Auditório ou espaço para eventos",
} as const;

export const TEACHER_AVAILABILITY = {
  none: "Ainda não há professor ou adulto responsável",
  under_2h: "Menos de 2 horas por semana",
  "2_4h": "De 2 a 4 horas por semana",
  over_4h: "Mais de 4 horas por semana",
} as const;

export const GOALS = {
  olympiads: "Preparar para olimpíadas",
  science_fair: "Participar de feiras de ciências",
  outreach: "Divulgar ciência para a comunidade",
  research: "Iniciação científica",
  curriculum: "Reforçar conteúdos do currículo",
  careers: "Despertar interesse por carreiras científicas",
} as const;

export const INTEREST_LEVELS = { high: "Muito", some: "Algum", none: "Nenhum" } as const;

export const EXPERIENCE = {
  none: "Nunca coordenei um clube ou projeto",
  some: "Já coordenei atividades ou projetos pontuais",
  experienced: "Já coordenei um clube científico",
} as const;

const keys = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const choice = <T extends Record<string, string>>(o: T, msg: string) => z.enum(keys(o), { error: msg });
const multi = <T extends Record<string, string>>(o: T, min: number, max: number, msg: string) =>
  z
    .array(z.enum(keys(o)))
    .min(min, msg)
    .max(max, `Escolha no máximo ${max}.`)
    .transform((a) => [...new Set(a)]);

export const answersSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Dê um nome ao clube ou projeto (pode ser provisório).")
    .max(120, "Use no máximo 120 caracteres."),
  institutionType: choice(INSTITUTION_TYPES, "Escolha o tipo de instituição ou grupo."),
  ageRange: choice(AGE_RANGES, "Escolha a faixa etária."),
  schoolLevel: choice(SCHOOL_LEVELS, "Escolha o nível escolar."),
  areas: multi(AREAS, 1, 3, "Escolha pelo menos uma área de interesse."),
  participants: choice(PARTICIPANTS, "Escolha a quantidade de participantes."),
  resources: multi(RESOURCES, 0, 8, ""),
  infrastructure: multi(INFRASTRUCTURE, 0, 6, ""),
  teacherAvailability: choice(TEACHER_AVAILABILITY, "Escolha a disponibilidade de professores."),
  goals: multi(GOALS, 1, 3, "Escolha pelo menos um objetivo."),
  olympiads: choice(INTEREST_LEVELS, "Diga o interesse em olimpíadas."),
  practical: choice(INTEREST_LEVELS, "Diga o interesse em atividades práticas."),
  experience: choice(EXPERIENCE, "Diga sua experiência anterior."),
});

export type Answers = z.output<typeof answersSchema>;
export type AnswersInput = z.input<typeof answersSchema>;

// ---------------------------------------------------------------------------
// Catálogos
// ---------------------------------------------------------------------------

type Area = keyof typeof AREAS;
type Resource = keyof typeof RESOURCES;
type Infra = keyof typeof INFRASTRUCTURE;

interface Activity {
  id: string;
  title: string;
  description: string;
  areas: Area[];
  /** Precisa de pelo menos um destes recursos ou espaços. Vazio = sem exigência. */
  needsAny?: (Resource | Infra)[];
  /** Atividade prática (observação, experimento, construção). */
  practical: boolean;
  olympiad?: boolean;
  outreach?: boolean;
  /** Idade mínima recomendada (anos). */
  minAge?: number;
  /** Bom para quem está começando. */
  starter?: boolean;
}

const ACTIVITIES: Activity[] = [
  {
    id: "obs-lua",
    title: "Observação da Lua e diário de fases",
    description:
      "Cada participante registra a forma e a hora em que vê a Lua durante um mês e o grupo compara os desenhos para explicar as fases.",
    areas: ["astronomy"],
    practical: true,
    starter: true,
  },
  {
    id: "obs-telescopio",
    title: "Sessão de observação com telescópio",
    description:
      "Observação guiada da Lua, de planetas e de aglomerados, com roteiro do que procurar e registro em fichas. Escolha noites próximas ao quarto crescente.",
    areas: ["astronomy"],
    needsAny: ["telescope", "binoculars"],
    practical: true,
    outreach: true,
  },
  {
    id: "relogio-sol",
    title: "Relógio de sol e sombra do gnômon",
    description:
      "Medir a sombra de uma haste ao longo do dia e do ano para achar o meio-dia solar, os pontos cardeais e a variação das estações.",
    areas: ["astronomy", "math", "physics"],
    needsAny: ["outdoor"],
    practical: true,
    starter: true,
  },
  {
    id: "planisferio",
    title: "Construção de planisférios e reconhecimento de constelações",
    description:
      "Montar um planisfério ajustado à latitude da cidade e usá-lo para reconhecer as constelações da estação.",
    areas: ["astronomy"],
    practical: true,
    starter: true,
    minAge: 9,
  },
  {
    id: "escala-sistema-solar",
    title: "Sistema Solar em escala no pátio",
    description:
      "Calcular distâncias proporcionais e posicionar os planetas no pátio ou na rua da escola. Trabalha razão, proporção e notação científica.",
    areas: ["astronomy", "math"],
    needsAny: ["outdoor"],
    practical: true,
    starter: true,
  },
  {
    id: "estudo-oba",
    title: "Grupo de estudo para olimpíadas",
    description:
      "Resolver provas anteriores em duplas, uma vez por semana, com correção comentada. Comece pelas questões de observação e de cálculo simples.",
    areas: ["astronomy", "physics", "math", "chemistry", "biology"],
    practical: false,
    olympiad: true,
  },
  {
    id: "foguete-agua",
    title: "Foguetes de garrafa PET",
    description:
      "Construir foguetes de água, variar massa, aletas e pressão e medir o alcance. Só com área aberta e um adulto responsável pelo lançamento.",
    areas: ["rocketry", "physics"],
    needsAny: ["outdoor"],
    practical: true,
    olympiad: true,
    minAge: 10,
  },
  {
    id: "espectroscopio",
    title: "Espectroscópio de baixo custo",
    description:
      "Montar um espectroscópio com CD e caixa de papelão e comparar a luz de lâmpadas diferentes. Liga astronomia, física e química.",
    areas: ["physics", "chemistry", "astronomy"],
    practical: true,
    minAge: 11,
  },
  {
    id: "experimentos-quimica",
    title: "Experimentos de química do cotidiano",
    description:
      "Indicador de repolho roxo, reações de efervescência e cromatografia em papel, com roteiro de segurança e registro de hipóteses.",
    areas: ["chemistry"],
    needsAny: ["lab", "lab_materials", "classroom"],
    practical: true,
    starter: true,
  },
  {
    id: "horta-monitoramento",
    title: "Monitoramento de uma horta ou área verde",
    description:
      "Medir crescimento, temperatura e umidade semanalmente e montar gráficos. Bom para iniciação científica com dados reais.",
    areas: ["biology", "environment"],
    needsAny: ["outdoor"],
    practical: true,
  },
  {
    id: "qualidade-agua",
    title: "Qualidade da água e do ar no bairro",
    description:
      "Coletar amostras, medir pH e turbidez, registrar a qualidade do ar com sensores simples e divulgar os resultados para a comunidade.",
    areas: ["environment", "chemistry", "biology"],
    needsAny: ["lab_materials", "maker_kit", "lab"],
    practical: true,
    outreach: true,
    minAge: 12,
  },
  {
    id: "microscopia",
    title: "Microscopia e célula",
    description:
      "Observar células de cebola, de folhas e da água de um lago, desenhar o que se vê e comparar com imagens de referência.",
    areas: ["biology"],
    needsAny: ["lab", "lab_materials"],
    practical: true,
  },
  {
    id: "arduino-sensores",
    title: "Sensores com Arduino ou micro:bit",
    description:
      "Programar a leitura de luz, temperatura ou umidade e registrar os dados. Pode virar uma estação meteorológica do clube.",
    areas: ["robotics", "physics", "environment"],
    needsAny: ["maker_kit"],
    practical: true,
    minAge: 11,
  },
  {
    id: "programacao-blocos",
    title: "Programação em blocos com simulações",
    description:
      "Criar animações e pequenos simuladores (queda livre, órbitas) em programação em blocos. Precisa só de computadores.",
    areas: ["robotics", "math", "physics", "astronomy"],
    needsAny: ["computers"],
    practical: true,
    starter: true,
  },
  {
    id: "impressao-3d",
    title: "Modelos impressos em 3D",
    description:
      "Imprimir modelos de crateras, relevo, moléculas ou peças de robôs a partir de arquivos dos Makers da Comunidade Centauri.",
    areas: ["robotics", "astronomy", "chemistry", "math"],
    needsAny: ["printer_3d"],
    practical: true,
  },
  {
    id: "desafios-matematicos",
    title: "Desafios matemáticos e estimativas",
    description:
      "Problemas de estimativa (quantas estrelas cabem no céu, quanto mede a sombra da Terra) resolvidos em equipe e apresentados aos colegas.",
    areas: ["math", "astronomy", "physics"],
    practical: false,
    olympiad: true,
    starter: true,
  },
  {
    id: "noite-observacao-aberta",
    title: "Noite de observação aberta à comunidade",
    description:
      "Os participantes preparam estações (Lua, planetas, constelações) e explicam para famílias e vizinhos. Escolha a data pelo calendário astronômico.",
    areas: ["astronomy"],
    needsAny: ["outdoor", "dark_sky"],
    practical: true,
    outreach: true,
  },
  {
    id: "mostra-ciencias",
    title: "Mostra de ciências do clube",
    description:
      "Os grupos apresentam experimentos e projetos em estações para outras turmas. Serve de ensaio para feiras de ciências.",
    areas: ["physics", "chemistry", "biology", "environment", "robotics", "math", "astronomy", "rocketry"],
    needsAny: ["classroom", "auditorium", "outdoor"],
    practical: true,
    outreach: true,
  },
  {
    id: "clube-leitura",
    title: "Roda de leitura e vídeo de divulgação científica",
    description:
      "Ler um texto curto ou ver um episódio (o CentauriCast serve) e discutir as perguntas que ele levanta. Bom para semanas sem experimento.",
    areas: ["astronomy", "physics", "chemistry", "biology", "environment", "math", "robotics", "rocketry"],
    practical: false,
    starter: true,
  },
];

interface Project {
  id: string;
  title: string;
  description: string;
  areas: Area[];
  needsAny?: (Resource | Infra)[];
  minAge?: number;
  /** Bom para quem já tem alguma experiência. */
  advanced?: boolean;
  goals: (keyof typeof GOALS)[];
}

const PROJECTS: Project[] = [
  {
    id: "mapa-ceu-cidade",
    title: "Mapa da poluição luminosa da cidade",
    description:
      "Contar estrelas visíveis em uma constelação a partir de vários bairros e montar um mapa do céu escuro da cidade. Dados podem ser enviados a campanhas de ciência cidadã.",
    areas: ["astronomy", "environment"],
    goals: ["research", "outreach", "science_fair"],
    minAge: 11,
  },
  {
    id: "raio-terra",
    title: "Medida do raio da Terra (método de Eratóstenes)",
    description:
      "Medir a sombra de uma haste no meio-dia solar, em parceria com outra escola de outra latitude, e calcular o raio da Terra.",
    areas: ["astronomy", "math", "physics"],
    needsAny: ["outdoor"],
    goals: ["research", "curriculum", "science_fair"],
    minAge: 12,
  },
  {
    id: "estacao-meteorologica",
    title: "Estação meteorológica do clube",
    description:
      "Montar sensores de temperatura, umidade e chuva, registrar os dados por um semestre e publicar gráficos na página do clube.",
    areas: ["environment", "robotics", "physics"],
    needsAny: ["maker_kit", "computers"],
    goals: ["research", "science_fair", "careers"],
    minAge: 12,
    advanced: true,
  },
  {
    id: "foguete-competicao",
    title: "Equipe de foguetes para mostras e olimpíadas",
    description:
      "Projetar, testar e documentar foguetes de água, buscando o maior alcance com segurança. Prepara para mostras de foguetes.",
    areas: ["rocketry", "physics"],
    needsAny: ["outdoor"],
    goals: ["olympiads", "science_fair", "careers"],
    minAge: 10,
  },
  {
    id: "lua-crateras",
    title: "Atlas das fases e crateras da Lua",
    description:
      "Fotografar a Lua com celular acoplado ao telescópio ou binóculo durante um ciclo e montar um atlas com nomes de crateras e mares.",
    areas: ["astronomy"],
    needsAny: ["telescope", "binoculars"],
    goals: ["outreach", "science_fair", "research"],
  },
  {
    id: "agua-escola",
    title: "Diagnóstico da água da escola",
    description:
      "Analisar a água de bebedouros e torneiras ao longo de um bimestre e apresentar o resultado à direção com sugestões.",
    areas: ["chemistry", "environment", "biology"],
    needsAny: ["lab_materials", "lab"],
    goals: ["research", "curriculum", "outreach"],
    minAge: 12,
  },
  {
    id: "biodiversidade",
    title: "Inventário da biodiversidade do entorno",
    description:
      "Fotografar e identificar plantas, insetos e aves do pátio ou de uma praça próxima e montar um guia ilustrado.",
    areas: ["biology", "environment"],
    needsAny: ["outdoor"],
    goals: ["research", "outreach", "curriculum"],
  },
  {
    id: "simulador-orbitas",
    title: "Simulador de órbitas",
    description:
      "Programar um simulador simples de planeta em órbita e comparar com as leis de Kepler. Liga programação, física e astronomia.",
    areas: ["robotics", "physics", "astronomy", "math"],
    needsAny: ["computers"],
    goals: ["research", "careers", "olympiads"],
    minAge: 14,
    advanced: true,
  },
  {
    id: "maquetes-escala",
    title: "Maquetes em escala do Sistema Solar e da Via Láctea",
    description:
      "Construir maquetes com escalas corretas de tamanho e distância e apresentar em uma exposição para outras turmas.",
    areas: ["astronomy", "math"],
    goals: ["outreach", "curriculum", "science_fair"],
  },
  {
    id: "banco-questoes",
    title: "Banco de questões comentadas do clube",
    description:
      "Os participantes resolvem e explicam provas anteriores de olimpíadas e montam um banco de questões comentadas para as próximas turmas.",
    areas: ["astronomy", "physics", "math", "chemistry", "biology"],
    goals: ["olympiads", "curriculum"],
  },
];

// ---------------------------------------------------------------------------
// Relatório
// ---------------------------------------------------------------------------

export type Readiness = "starting" | "structuring" | "expanding";

export interface Report {
  rulesVersion: string;
  profile: string[];
  diagnosis: {
    readiness: Readiness;
    readinessLabel: string;
    readinessText: string;
    strengths: string[];
    attention: string[];
  };
  organization: string[];
  activities: { title: string; description: string; reason: string }[];
  /** Categorias e nível para buscar materiais publicados na Biblioteca. */
  materialQuery: { categories: string[]; level: string | null };
  projects: { title: string; description: string; reason: string }[];
  meeting: { frequency: string; duration: string };
  schedule: { period: string; items: string[] }[];
  plan: { title: string; steps: string[] }[];
}

const MIN_AGE: Record<keyof typeof AGE_RANGES, number> = {
  under_10: 7,
  "10_14": 10,
  "15_17": 15,
  adults: 18,
  mixed: 10,
};

const isSchool = (a: Answers) => a.institutionType === "public_school" || a.institutionType === "private_school";
const hasMinors = (a: Answers) => a.ageRange !== "adults" && a.schoolLevel !== "superior";
const has = (a: Answers, item: Resource | Infra) =>
  (a.resources as string[]).includes(item) || (a.infrastructure as string[]).includes(item);
const available = (a: Answers, needsAny?: (Resource | Infra)[]) => !needsAny || needsAny.some((n) => has(a, n));
const list = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function readinessOf(a: Answers): Readiness {
  let score = 0;
  score += { none: 0, some: 1, experienced: 2 }[a.experience];
  score += { none: 0, under_2h: 0, "2_4h": 1, over_4h: 2 }[a.teacherAvailability];
  const assets = a.resources.length + a.infrastructure.length;
  score += assets >= 5 ? 2 : assets >= 2 ? 1 : 0;
  if (a.teacherAvailability === "none") return "starting";
  return score >= 5 ? "expanding" : score >= 2 ? "structuring" : "starting";
}

const READINESS: Record<Readiness, { label: string; text: string }> = {
  starting: {
    label: "Começando",
    text: "O clube ainda precisa de base: um responsável com tempo garantido, um lugar fixo e poucas atividades bem feitas. O plano abaixo começa pequeno de propósito.",
  },
  structuring: {
    label: "Estruturando",
    text: "Já existem condições para encontros regulares. O foco agora é criar rotina, registrar as atividades e escolher um primeiro projeto.",
  },
  expanding: {
    label: "Pronto para ampliar",
    text: "Há experiência, tempo e recursos para um clube completo, com projetos longos, participação em olimpíadas ou feiras e ações abertas à comunidade.",
  },
};

function meetingOf(a: Answers) {
  switch (a.teacherAvailability) {
    case "none":
    case "under_2h":
      return { frequency: "Quinzenal", duration: "1 hora a 1 hora e meia" };
    case "2_4h":
      return { frequency: "Semanal", duration: "1 hora e meia" };
    case "over_4h":
      return { frequency: "Semanal, com encontros extras em semanas de observação ou de prova", duration: "2 horas" };
  }
}

function scoreActivity(a: Answers, act: Activity, readiness: Readiness): number {
  const areaHits = act.areas.filter((x) => a.areas.includes(x)).length;
  if (areaHits === 0) return -1;
  if (!available(a, act.needsAny)) return -1;
  if (act.minAge && MIN_AGE[a.ageRange] < act.minAge) return -1;
  let s = areaHits * 3;
  // A primeira área escolhida pesa mais.
  if (act.areas.includes(a.areas[0]!)) s += 2;
  if (act.needsAny) s += 1; // usa um recurso que o grupo já tem
  if (act.practical) s += { high: 3, some: 1, none: -2 }[a.practical];
  else s += { high: -1, some: 0, none: 2 }[a.practical];
  if (act.olympiad) s += { high: 6, some: 2, none: -1 }[a.olympiads];
  if (act.outreach && a.goals.includes("outreach")) s += 3;
  if (act.starter && readiness === "starting") s += 2;
  if (!act.starter && readiness === "expanding") s += 1;
  return s;
}

function activityReason(a: Answers, act: Activity): string {
  const reasons: string[] = [];
  const areas = act.areas.filter((x) => a.areas.includes(x)).map((x) => lower(AREAS[x]));
  reasons.push(`liga-se a ${list(areas)}`);
  const used = (act.needsAny ?? []).filter((n) => has(a, n));
  if (used.length) {
    reasons.push(
      `aproveita ${list(used.map((u) => lower((RESOURCES as Record<string, string>)[u] ?? (INFRASTRUCTURE as Record<string, string>)[u]!)))}`,
    );
  }
  if (act.olympiad && a.olympiads !== "none") reasons.push("prepara para olimpíadas");
  if (act.outreach && a.goals.includes("outreach")) reasons.push("abre o clube à comunidade");
  if (act.starter && a.experience === "none") reasons.push("é simples de conduzir na primeira vez");
  return `Escolhida porque ${list(reasons)}.`;
}

function scoreProject(a: Answers, p: Project, readiness: Readiness): number {
  const areaHits = p.areas.filter((x) => a.areas.includes(x)).length;
  if (areaHits === 0) return -1;
  if (!available(a, p.needsAny)) return -1;
  if (p.minAge && MIN_AGE[a.ageRange] < p.minAge) return -1;
  if (p.advanced && readiness === "starting") return -1;
  let s = areaHits * 2 + p.goals.filter((g) => a.goals.includes(g)).length * 3;
  if (p.goals.includes("olympiads")) s += { high: 3, some: 1, none: -2 }[a.olympiads];
  if (p.advanced && readiness === "expanding") s += 2;
  return s;
}

function projectReason(a: Answers, p: Project): string {
  const goals = p.goals.filter((g) => a.goals.includes(g)).map((g) => lower(GOALS[g]));
  const areas = p.areas.filter((x) => a.areas.includes(x)).map((x) => lower(AREAS[x]));
  return goals.length
    ? `Atende aos objetivos de ${list(goals)}, na área de ${list(areas)}.`
    : `Desenvolve ${list(areas)}, áreas escolhidas pelo grupo.`;
}

const CATEGORY_BY_AREA: Record<Area, string[]> = {
  astronomy: ["astronomia"],
  physics: ["ciencias-da-natureza"],
  chemistry: ["ciencias-da-natureza"],
  biology: ["ciencias-da-natureza"],
  environment: ["ciencias-da-natureza"],
  math: ["matematica"],
  robotics: ["robotica", "programacao"],
  rocketry: ["foguetes"],
};

const LEVEL_QUERY: Record<keyof typeof SCHOOL_LEVELS, string | null> = {
  fundamental_1: "fundamental",
  fundamental_2: "fundamental",
  medio: "médio",
  tecnico: "técnico",
  superior: null,
  none: null,
};

function top<T>(items: T[], score: (t: T) => number, n: number): T[] {
  return items
    .map((t, i) => ({ t, s: score(t), i }))
    .filter((x) => x.s >= 0)
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .slice(0, n)
    .map((x) => x.t);
}

export function buildReport(input: Answers): Report {
  const a = input;
  const readiness = readinessOf(a);
  const meeting = meetingOf(a);
  const school = isSchool(a);
  const minors = hasMinors(a);
  const big = a.participants === "26_50" || a.participants === "over_50";
  const small = a.participants === "up_to_10";

  // Perfil (o que foi respondido, em linguagem corrida).
  const profile = [
    `${INSTITUTION_TYPES[a.institutionType]}, participantes ${lower(AGE_RANGES[a.ageRange])}, ${lower(SCHOOL_LEVELS[a.schoolLevel])}.`,
    `Áreas: ${list(a.areas.map((x) => lower(AREAS[x])))}. Participantes previstos: ${lower(PARTICIPANTS[a.participants])}.`,
    `Objetivos: ${list(a.goals.map((g) => lower(GOALS[g])))}.`,
    `Professor ou responsável: ${lower(TEACHER_AVAILABILITY[a.teacherAvailability])}. Experiência: ${lower(EXPERIENCE[a.experience])}.`,
  ];

  // Diagnóstico: pontos fortes e pontos de atenção.
  const strengths: string[] = [];
  const attention: string[] = [];
  if (a.teacherAvailability === "over_4h" || a.teacherAvailability === "2_4h")
    strengths.push("Há tempo de professor suficiente para encontros regulares.");
  if (a.experience === "experienced") strengths.push("A coordenação já tem experiência com clubes científicos.");
  if (has(a, "telescope") || has(a, "binoculars"))
    strengths.push("O grupo já tem instrumento óptico, o que permite observação real do céu.");
  if (has(a, "lab") || has(a, "lab_materials")) strengths.push("Há laboratório ou materiais para experimentos.");
  if (has(a, "maker_kit") || has(a, "printer_3d") || has(a, "maker_space"))
    strengths.push("Há recursos maker para projetos de construção.");
  if (has(a, "computers") && has(a, "internet"))
    strengths.push("Computadores com internet permitem simulações e uso dos materiais digitais.");
  if (a.olympiads === "high") strengths.push("O interesse em olimpíadas dá metas claras ao longo do ano.");
  if (small) strengths.push("Um grupo pequeno facilita acompanhar cada participante de perto.");

  if (a.teacherAvailability === "none")
    attention.push(
      "Sem um adulto responsável com horário garantido, o clube não se sustenta. Este é o primeiro passo do plano.",
    );
  if (a.teacherAvailability === "under_2h")
    attention.push("Com menos de 2 horas semanais, os encontros precisam ser quinzenais e muito bem planejados.");
  if (big)
    attention.push(
      "Com muitos participantes, um só professor não acompanha todos. Será preciso dividir em equipes com monitores.",
    );
  if (a.practical === "high" && a.resources.length === 0)
    attention.push(
      "O grupo quer atividades práticas, mas não tem recursos. Comece por experimentos de baixo custo e busque doações ou parcerias.",
    );
  if (a.areas.includes("astronomy") && !has(a, "telescope") && !has(a, "binoculars"))
    attention.push(
      "Sem telescópio nem binóculos, a observação fica a olho nu. Ela ensina muito; um binóculo comum já amplia bastante as possibilidades.",
    );
  if (a.areas.includes("astronomy") && !has(a, "outdoor") && !has(a, "dark_sky"))
    attention.push("Sem área aberta, combine observações em casa com registros trazidos para o encontro.");
  if (a.experience === "none")
    attention.push(
      "Por ser a primeira experiência, vale fazer a formação para professores e conversar no fórum com outros coordenadores.",
    );
  if (minors)
    attention.push(
      "Com menores de idade, guarde a autorização dos responsáveis para atividades fora do horário e para uso de imagem.",
    );
  if (a.goals.length >= 3 && readiness === "starting")
    attention.push("Há muitos objetivos para um clube que está começando. Escolha um para o primeiro semestre.");

  // Organização.
  const organization: string[] = [];
  if (school) {
    organization.push(
      "Apresente a proposta à direção e peça que o clube entre no planejamento da escola, com horário e sala fixos.",
    );
    if (a.institutionType === "public_school")
      organization.push(
        "Verifique se a rede permite registrar o clube como atividade complementar ou eletiva, o que garante carga horária ao professor.",
      );
  } else if (a.institutionType === "independent_group") {
    organization.push(
      "Defina por escrito quem é o adulto responsável, onde o grupo se encontra e como as famílias são avisadas.",
    );
  } else {
    organization.push("Combine com a instituição o espaço, os horários e quem responde pelo grupo.");
  }
  organization.push(
    `Encontros ${meeting.frequency.toLowerCase()} de ${meeting.duration}, sempre no mesmo dia e horário, para criar rotina.`,
  );
  if (big)
    organization.push(
      "Divida os participantes em equipes de 5 a 6, cada uma com um monitor entre os estudantes mais experientes, e faça rodízio de funções (registro, materiais, apresentação).",
    );
  else if (small)
    organization.push(
      "Com grupo pequeno, todos podem participar de todas as atividades; reveze quem registra cada encontro.",
    );
  else
    organization.push(
      "Forme duplas ou trios fixos por atividade e escolha um estudante por encontro para fazer o registro.",
    );
  if (a.teacherAvailability === "none" || a.teacherAvailability === "under_2h")
    organization.push(
      "Busque um segundo professor ou um voluntário (estudante universitário, pai ou mãe da área) para dividir a coordenação.",
    );
  organization.push(
    "Crie a página do clube na Comunidade Centauri para registrar encontros, projetos e conquistas. Esse registro conta para o Selo Centauri.",
  );
  if (a.olympiads !== "none")
    organization.push(
      "Monte um quadro com as datas de inscrição e de prova das olimpíadas escolhidas, conferidas nos sites oficiais.",
    );

  // Atividades, projetos, materiais.
  const acts = top(ACTIVITIES, (x) => scoreActivity(a, x, readiness), 6);
  const projs = top(PROJECTS, (x) => scoreProject(a, x, readiness), readiness === "starting" ? 2 : 3);
  const categories = new Set<string>();
  for (const area of a.areas) for (const c of CATEGORY_BY_AREA[area]) categories.add(c);
  if (a.olympiads !== "none") categories.add("olimpiadas-cientificas");
  if (a.practical === "high") categories.add("projetos-experimentais");
  if (has(a, "printer_3d")) categories.add("impressao-3d");
  if (a.experience !== "experienced") {
    categories.add("apoio-para-clubes");
    categories.add("formacao-de-professores");
  }

  // Cronograma das primeiras 12 semanas.
  const first = acts[0]?.title ?? "primeira atividade prática";
  const second = acts[1]?.title ?? "segunda atividade";
  const third = acts[2]?.title ?? "terceira atividade";
  const project = projs[0]?.title;
  const outreachAct = acts.find((x) => ACTIVITIES.find((y) => y.title === x.title)?.outreach);
  const schedule: Report["schedule"] = [
    {
      period: "Semanas 1 e 2",
      items: [
        "Encontro de abertura: apresentar o clube, combinar regras e ouvir o que os participantes querem aprender.",
        `Primeira atividade: ${lower(first)}.`,
      ],
    },
    {
      period: "Semanas 3 a 6",
      items: [
        `${second}.`,
        `${third}.`,
        "Começar o caderno ou a pasta de registros do clube.",
        ...(a.olympiads !== "none" ? ["Primeiro encontro de estudo com provas anteriores de olimpíadas."] : []),
      ],
    },
    {
      period: "Semanas 7 a 10",
      items: [
        project ? `Início do projeto: ${lower(project)}.` : "Escolha, com os participantes, de um primeiro projeto.",
        "Dividir tarefas do projeto entre as equipes e combinar o que cada uma apresenta.",
        ...(acts[3] ? [`${acts[3].title}.`] : []),
      ],
    },
    {
      period: "Semanas 11 e 12",
      items: [
        outreachAct
          ? `${outreachAct.title}, para mostrar o que o clube fez.`
          : "Apresentação do que o clube fez para outras turmas ou para as famílias.",
        "Conversa de avaliação com os participantes e planejamento do próximo ciclo.",
      ],
    },
  ];

  // Plano de implantação por etapas.
  const plan: Report["plan"] = [
    {
      title: "Etapa 1 — Preparação (2 a 4 semanas)",
      steps: [
        ...(a.teacherAvailability === "none"
          ? ["Encontrar um professor ou adulto responsável e combinar um horário fixo semanal."]
          : []),
        school
          ? "Obter o apoio da direção e reservar sala e horário."
          : "Garantir o local de encontro e o adulto responsável.",
        "Definir o objetivo principal do primeiro semestre.",
        ...(a.resources.length === 0
          ? ["Fazer uma lista de materiais de baixo custo para as três primeiras atividades."]
          : []),
        ...(minors ? ["Preparar o termo de autorização dos responsáveis."] : []),
      ],
    },
    {
      title: "Etapa 2 — Lançamento (1 a 2 semanas)",
      steps: [
        "Divulgar o clube com cartaz e conversa nas turmas.",
        "Abrir as inscrições e formar as equipes.",
        "Criar a página do clube na Comunidade Centauri e convidar os participantes que tiverem 18 anos ou mais.",
      ],
    },
    {
      title: "Etapa 3 — Primeiro ciclo (12 semanas)",
      steps: [
        "Seguir o cronograma inicial abaixo, registrando cada encontro.",
        project ? `Desenvolver o projeto “${project}”.` : "Escolher e desenvolver o primeiro projeto.",
        ...(a.olympiads !== "none" ? ["Inscrever o grupo em pelo menos uma olimpíada."] : []),
      ],
    },
    {
      title: "Etapa 4 — Avaliação e continuidade",
      steps: [
        "Avaliar com os participantes o que funcionou e o que mudar.",
        "Planejar o próximo semestre e garantir o horário do professor para o ano seguinte.",
        ...(school
          ? ["Depois de um ano de funcionamento regular, a escola filiada pode pedir a avaliação do Selo Centauri."]
          : []),
      ],
    },
  ];

  return {
    rulesVersion: RULES_VERSION,
    profile,
    diagnosis: {
      readiness,
      readinessLabel: READINESS[readiness].label,
      readinessText: READINESS[readiness].text,
      strengths,
      attention,
    },
    organization,
    activities: acts.map((x) => ({ title: x.title, description: x.description, reason: activityReason(a, x) })),
    materialQuery: { categories: [...categories], level: LEVEL_QUERY[a.schoolLevel] },
    projects: projs.map((x) => ({ title: x.title, description: x.description, reason: projectReason(a, x) })),
    meeting,
    schedule,
    plan,
  };
}
