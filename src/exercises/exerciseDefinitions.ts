export type ExerciseId =
  | 'ascending_scale'
  | 'descending_scale'
  | 'sustained_note'
  | 'vocal_extension'
  | 'comfortable_tessitura'
  | 'vowel_test';

export type ComfortRating = 'comoda' | 'algo_exigente' | 'forzada';
export type VowelSymbol = 'A' | 'E' | 'I' | 'O' | 'U';

export interface ExerciseDefinition {
  id: ExerciseId;
  order: number;
  title: string;
  shortTitle: string;
  goal: string;
  instructions: string;
  vocalCareTip: string;
  minVoicedFrames: number;
  targetDurationSec: number;
  referenceOffsets: number[]; // semitone offsets from base reference MIDI
  referenceStepSec: number;
}

export const VOWEL_LIST: VowelSymbol[] = ['A', 'E', 'I', 'O', 'U'];

export const EXERCISE_DEFINITIONS: ExerciseDefinition[] = [
  {
    id: 'ascending_scale',
    order: 1,
    title: '1. Escala ascendente',
    shortTitle: 'Escala ascendente',
    goal: 'Explorar la respuesta de la voz al subir gradualmente sin empujar.',
    instructions:
      'Escucha la escala guía y canta con una sílaba suave ("la" o "ma") desde una nota cómoda subiendo progresivamente hasta donde te resulte natural.',
    vocalCareTip: 'Si sientes tensión en cuello o garganta, detente antes; no fuerces notas agudas.',
    minVoicedFrames: 16,
    targetDurationSec: 7,
    referenceOffsets: [0, 2, 4, 5, 7, 9, 11, 12],
    referenceStepSec: 0.45,
  },
  {
    id: 'descending_scale',
    order: 2,
    title: '2. Escala descendente',
    shortTitle: 'Escala descendente',
    goal: 'Medir el descenso natural hacia el registro grave manteniendo claridad tonal.',
    instructions:
      'Comienza en tu zona media cómoda y desciende nota por nota de forma relajada, sin apretar la laringe al bajar.',
    vocalCareTip: 'Mantén el aire fluido y evita "raspar" o presionar las notas más graves.',
    minVoicedFrames: 16,
    targetDurationSec: 7,
    referenceOffsets: [7, 5, 4, 2, 0, -1, -3, -5],
    referenceStepSec: 0.45,
  },
  {
    id: 'sustained_note',
    order: 3,
    title: '3. Nota sostenida (4 s)',
    shortTitle: 'Nota sostenida',
    goal: 'Evaluar estabilidad de afinación (desviación σ en cents y % dentro de ±25 cents).',
    instructions:
      'Elige una nota muy cómoda de tu centro vocal y mantén una vocal estable ("A" o "O") durante 4 segundos continuos.',
    vocalCareTip: 'Respira con calma sin elevar los hombros antes de sostener el sonido.',
    minVoicedFrames: 24,
    targetDurationSec: 4,
    referenceOffsets: [0],
    referenceStepSec: 2.0,
  },
  {
    id: 'vocal_extension',
    order: 4,
    title: '4. Extensión vocal (extremos cómodos)',
    shortTitle: 'Extensión vocal',
    goal: 'Registrar la nota más grave y la más aguda claras sin forzar la voz.',
    instructions:
      'Primero desliza o canta notas hacia tu grave más claro; luego haz una breve pausa y sube hacia tu agudo más claro y manejable.',
    vocalCareTip: 'El extremo vocal no define tu tesitura: prioriza sonido limpio frente a notas forzadas.',
    minVoicedFrames: 18,
    targetDurationSec: 8,
    referenceOffsets: [0, -5, -8, 0, 5, 9],
    referenceStepSec: 0.55,
  },
  {
    id: 'comfortable_tessitura',
    order: 5,
    title: '5. Tesitura cómoda',
    shortTitle: 'Tesitura cómoda',
    goal: 'Identificar la franja central donde cantas con menor esfuerzo y mayor resonancia.',
    instructions:
      'Canta una frase o arpegio natural en la zona donde sientas la voz más descansada y selecciona después tu nivel de comodidad percibida.',
    vocalCareTip: 'Tu comodidad real pesa más que cualquier nota extrema en la clasificación.',
    minVoicedFrames: 18,
    targetDurationSec: 7,
    referenceOffsets: [0, 4, 7, 4, 0],
    referenceStepSec: 0.5,
  },
  {
    id: 'vowel_test',
    order: 6,
    title: '6. Prueba de vocalización (A, E, I, O, U)',
    shortTitle: 'Vocalización A-E-I-O-U',
    goal: 'Analizar estabilidad tonal y comportamiento de la afinación en las cinco vocales.',
    instructions:
      'Canta cada vocal (A, E, I, O, U) en tu zona cómoda durante ~1.5 segundos por vocal para comparar su estabilidad.',
    vocalCareTip: 'Articula suavemente sin tensar mandíbula ni lengua.',
    minVoicedFrames: 20,
    targetDurationSec: 8,
    referenceOffsets: [0, 0, 0, 0, 0],
    referenceStepSec: 0.6,
  },
];

export function getExerciseById(id: ExerciseId): ExerciseDefinition {
  const found = EXERCISE_DEFINITIONS.find((e) => e.id === id);
  if (!found) {
    throw new Error(`Unknown exercise id: ${id}`);
  }
  return found;
}
