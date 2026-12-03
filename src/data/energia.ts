import type { Campus, Course, Curriculum, Term } from './types'

// Engenharia de Energia — UFRGS, mandatory courses only.
// Source: UFRGS curriculum screenshots (Sept 2026), transcribed in the
// "College / UFRGS — Persistent Context" doc, Curriculum tab.

const EVERY: Term[] = [1, 2]

// Courses held at Campus do Vale. Everything else is Centro (Estágio and TCC have no campus).
const VALE = new Set([
  'MAT01353', // Cálculo I
  'MAT01354', // Cálculo II
  'MAT01355', // Álgebra Linear
  'FIS01181', // Física I
  'FIS01183', // Física III
  'FIS01182', // Eletromagnetismo
  'FIS01184', // Física IV
  'QUI01009', // Química
  'INF01040', // Introdução à Programação
  'MAT01167', // Equações Diferenciais II
  'MAT01169', // Cálculo Numérico
  'MAT01168', // Matemática Aplicada II
  'ENG02213', // Materiais Elétricos e Magnéticos
])

type CourseInput = Omit<Course, 'campus' | 'offeredIn' | 'hours'> &
  Partial<Pick<Course, 'campus' | 'offeredIn' | 'hours'>>

function course(c: CourseInput): Course {
  const campus: Campus | null =
    c.campus !== undefined ? c.campus : VALE.has(c.code) ? 'vale' : 'centro'
  return {
    ...c,
    campus,
    offeredIn: c.offeredIn ?? EVERY,
    hours: c.hours ?? c.credits * 15,
  }
}

const courses: Course[] = [
  // Etapa 1
  course({ code: 'MAT01353', name: 'Cálculo e Geometria Analítica I-A', shortName: 'Cálculo I', credits: 6, etapa: 1, prerequisites: [] }),
  course({ code: 'ARQ03318', name: 'Desenho Técnico I-A', shortName: 'Desenho Téc. I', credits: 4, etapa: 1, prerequisites: [] }),
  course({ code: 'FIS01181', name: 'Física I-C', shortName: 'Física I', credits: 6, etapa: 1, prerequisites: [] }),
  course({ code: 'ARQ03317', name: 'Geometria Descritiva II-A', shortName: 'Geom. Descritiva', credits: 2, etapa: 1, prerequisites: [] }),
  course({ code: 'EEN99001', name: 'Introdução à Engenharia de Energia', shortName: 'Intro. Eng. Energia', credits: 2, etapa: 1, offeredIn: [1], prerequisites: [] }),
  course({ code: 'QUI01009', name: 'Química Fundamental A', shortName: 'Química', credits: 4, etapa: 1, prerequisites: [] }),

  // Etapa 2
  course({ code: 'MAT01355', name: 'Álgebra Linear I-A', shortName: 'Álgebra Linear', credits: 4, etapa: 2, prerequisites: ['MAT01353'] }),
  course({ code: 'MAT01354', name: 'Cálculo e Geometria Analítica II-A', shortName: 'Cálculo II', credits: 6, etapa: 2, prerequisites: ['MAT01353'] }),
  course({ code: 'ARQ03319', name: 'Desenho Técnico II-A', shortName: 'Desenho Téc. II', credits: 4, etapa: 2, prerequisites: ['ARQ03317', 'ARQ03318'] }),
  course({ code: 'FIS01183', name: 'Física III-C', shortName: 'Física III', credits: 6, etapa: 2, prerequisites: ['FIS01181', 'MAT01353'] }),
  course({ code: 'INF01040', name: 'Introdução à Programação', shortName: 'Intro. Programação', credits: 4, etapa: 2, prerequisites: ['MAT01353'] }),
  course({ code: 'EEN99015', name: 'Projeto Integrador em Engenharia de Energia I', shortName: 'Proj. Integrador I', credits: 8, classCredits: 2, etapa: 2, offeredIn: [2], prerequisites: ['EEN99001'] }),

  // Etapa 3
  course({ code: 'MAT01167', name: 'Equações Diferenciais II', shortName: 'Eq. Diferenciais II', credits: 6, etapa: 3, prerequisites: ['MAT01354', 'MAT01355'] }),
  course({ code: 'ENG09004', name: 'Estatística para a Engenharia', shortName: 'Estatística', credits: 4, etapa: 3, prerequisites: ['MAT01353'] }),
  course({ code: 'FIS01182', name: 'Física Geral - Eletromagnetismo', shortName: 'Eletromagnetismo', credits: 6, etapa: 3, prerequisites: ['FIS01181', 'MAT01354'] }),
  course({ code: 'ENG03041', name: 'Mecânica Aplicada I', shortName: 'Mecânica Aplicada I', credits: 4, etapa: 3, prerequisites: ['FIS01181', 'MAT01353'] }),
  course({ code: 'ENG03367', name: 'Termodinâmica A', shortName: 'Termodinâmica A', credits: 6, etapa: 3, prerequisites: ['FIS01183'] }),

  // Etapa 4
  course({ code: 'MAT01169', name: 'Cálculo Numérico', shortName: 'Cálculo Numérico', credits: 6, etapa: 4, prerequisites: ['INF01040', 'MAT01167'] }),
  course({ code: 'ENG10001', name: 'Circuitos Elétricos I-C', shortName: 'Circuitos I', credits: 4, etapa: 4, prerequisites: ['FIS01182', 'MAT01167'] }),
  course({ code: 'ADM01135', name: 'Engenharia Econômica e Avaliações', shortName: 'Eng. Econômica', credits: 2, etapa: 4, prerequisites: [], minCredits: 62 }),
  course({ code: 'FIS01184', name: 'Física IV-C', shortName: 'Física IV', credits: 6, etapa: 4, prerequisites: ['FIS01183'] }),
  course({ code: 'MAT01168', name: 'Matemática Aplicada II', shortName: 'Mat. Aplicada II', credits: 6, etapa: 4, prerequisites: ['MAT01167'] }),

  // Etapa 5
  course({ code: 'ENG10002', name: 'Circuitos Elétricos II-C', shortName: 'Circuitos II', credits: 4, etapa: 5, prerequisites: ['ENG10001', 'MAT01168'] }),
  course({ code: 'ENG03077', name: 'Combustíveis', shortName: 'Combustíveis', credits: 4, etapa: 5, prerequisites: ['ENG03367'] }),
  course({ code: 'ENG10003', name: 'Laboratório de Circuitos Elétricos', shortName: 'Lab. Circuitos', credits: 2, etapa: 5, prerequisites: ['ENG10001', 'MAT01168'] }),
  course({ code: 'ENG03352', name: 'Mecânica dos Fluidos A', shortName: 'Mec. dos Fluidos', credits: 6, etapa: 5, prerequisites: ['ENG03367', 'MAT01168'] }),
  course({ code: 'ENG10017', name: 'Sistemas e Sinais', shortName: 'Sistemas e Sinais', credits: 6, etapa: 5, prerequisites: ['MAT01168'] }),

  // Etapa 6
  course({ code: 'ENG04407', name: 'Conversão Eletromecânica de Energia I', shortName: 'Conversão I', credits: 6, etapa: 6, prerequisites: ['ENG10002', 'ENG10003'] }),
  course({ code: 'ENG03078', name: 'Fundamentos da Combustão', shortName: 'Combustão', credits: 3, etapa: 6, prerequisites: ['ENG03077', 'ENG03352'] }),
  course({ code: 'ENG02213', name: 'Materiais Elétricos e Magnéticos', shortName: 'Mat. Elétricos', credits: 5, etapa: 6, prerequisites: ['FIS01184'] }),
  course({ code: 'ENG10039', name: 'Sistemas de Distribuição de Energia Elétrica', shortName: 'Distribuição', credits: 4, etapa: 6, prerequisites: ['ENG10002'] }),
  course({ code: 'ENG03006', name: 'Transferência de Calor e Massa', shortName: 'Transf. de Calor', credits: 6, etapa: 6, prerequisites: ['ENG03352'] }),

  // Etapa 7
  course({ code: 'ENG04408', name: 'Conversão Eletromecânica de Energia II', shortName: 'Conversão II', credits: 6, etapa: 7, prerequisites: ['ENG04407'] }),
  course({ code: 'ENG03062', name: 'Fundamentos de Engenharia Nuclear', shortName: 'Eng. Nuclear', credits: 4, etapa: 7, prerequisites: ['FIS01182', 'MAT01354'] }),
  course({ code: 'ENG03108', name: 'Medições Térmicas', shortName: 'Medições Térmicas', credits: 4, etapa: 7, prerequisites: ['ENG03006'] }),
  course({ code: 'ENG10046', name: 'Princípios de Eletrônica de Potência', shortName: 'Eletrônica de Pot.', credits: 2, etapa: 7, prerequisites: ['ENG10017'] }),
  course({ code: 'EEN99016', name: 'Projeto Integrador em Engenharia de Energia II', shortName: 'Proj. Integrador II', credits: 8, classCredits: 2, etapa: 7, offeredIn: [1], prerequisites: ['EEN99015', 'ENG03006'] }),
  course({ code: 'ENG10040', name: 'Sistemas de Transmissão de Energia Elétrica', shortName: 'Transmissão', credits: 4, etapa: 7, prerequisites: ['ENG04407'] }),

  // Etapa 8
  course({ code: 'ENG10006', name: 'Análise de Sistemas Elétricos de Potência', shortName: 'Análise de SEP', credits: 4, etapa: 8, prerequisites: ['ENG04408', 'ENG10040'] }),
  course({ code: 'ENG03070', name: 'Energia Eólica', shortName: 'Energia Eólica', credits: 4, etapa: 8, prerequisites: ['ENG03352'] }),
  course({ code: 'ENG03072', name: 'Energia Solar Térmica', shortName: 'Solar Térmica', credits: 4, etapa: 8, prerequisites: ['ENG03006'] }),
  course({ code: 'ENG09028', name: 'Gestão Ambiental', shortName: 'Gestão Ambiental', credits: 2, etapa: 8, prerequisites: [], minCredits: 165 }),
  course({ code: 'ENG10007', name: 'Produção de Energia Elétrica', shortName: 'Produção de EE', credits: 4, etapa: 8, prerequisites: ['ENG04408', 'ENG10046'] }),
  course({ code: 'EEN99017', name: 'Projeto Integrador em Engenharia de Energia III', shortName: 'Proj. Integrador III', credits: 8, classCredits: 2, etapa: 8, offeredIn: [2], prerequisites: ['EEN99016', 'ENG10040'] }),
  course({ code: 'ENG03073', name: 'Sistemas Térmicos', shortName: 'Sistemas Térmicos', credits: 4, etapa: 8, prerequisites: ['ENG03006', 'MAT01169'] }),

  // Etapa 9
  course({ code: 'ENG03112', name: 'Climatização II', shortName: 'Climatização II', credits: 4, etapa: 9, prerequisites: ['ENG03006'] }),
  course({ code: 'ENG03074', name: 'Energia Solar Fotovoltaica', shortName: 'Fotovoltaica', credits: 4, etapa: 9, prerequisites: ['ENG03072', 'ENG10046'] }),
  course({ code: 'ENG04466', name: 'Instalações Elétricas', shortName: 'Instalações', credits: 4, etapa: 9, prerequisites: ['ENG04408'] }),
  course({ code: 'ENG10008', name: 'Planejamento Energético', shortName: 'Planejamento', credits: 4, etapa: 9, prerequisites: ['ENG10006'] }),
  course({ code: 'EEN99014', name: 'Pré-TCC em Engenharia de Energia', shortName: 'Pré-TCC', credits: 2, etapa: 9, prerequisites: [], minCredits: 180 }),

  // Etapa 10
  // Estágio and TCC have no official code: `code` is an internal id and is never shown.
  course({ code: 'ESTAGIO', name: 'Estágio Supervisionado - Engenharia de Energia', shortName: 'Estágio', credits: 0, hours: 160, etapa: 10, campus: null, prerequisites: [], minCredits: 160, noOfficialCode: true }),
  course({ code: 'TCC', name: 'Trabalho de Conclusão de Curso - Engenharia de Energia', shortName: 'TCC', credits: 0, hours: 45, etapa: 10, campus: null, prerequisites: ['EEN99014'], mustBeLast: true, noOfficialCode: true }),
  course({ code: 'ENG03055', name: 'Fundamentos de Engenharia de Segurança do Trabalho - ELE', shortName: 'Segurança do Trab.', credits: 2, etapa: 10, prerequisites: [], minCredits: 120 }),
  course({ code: 'MED05011', name: 'Higiene e Segurança do Trabalho - A', shortName: 'Higiene e Seg. Trab.', credits: 2, etapa: 10, prerequisites: [], minCredits: 120 }),
]

export const energia: Curriculum = {
  degreeId: 'engenharia-de-energia',
  degreeName: 'Engenharia de Energia',
  version: 1,
  source: 'UFRGS curriculum screenshots, Sept 2026',
  courses,
  alternatives: [
    { id: 'seguranca-do-trabalho', name: 'Segurança do Trabalho', courses: ['ENG03055', 'MED05011'] },
  ],
}
