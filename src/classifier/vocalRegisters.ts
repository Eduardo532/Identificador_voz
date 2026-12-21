import { midiToHz, midiToNoteParts } from '../dsp/musicTheory';

export type RegisterId =
  | 'bajo'
  | 'baritono'
  | 'tenor'
  | 'contratenor'
  | 'contralto'
  | 'mezzosoprano'
  | 'soprano';

export interface VocalRegisterProfile {
  id: RegisterId;
  name: string;
  group: 'Masculina' | 'Femenina';
  extensionMinMidi: number;
  extensionMaxMidi: number;
  tessituraMinMidi: number;
  tessituraMaxMidi: number;
  passaggioMinMidi: number;
  passaggioMaxMidi: number;
  description: string;
  trainingFocus: string[];
}

export const VOCAL_REGISTERS: VocalRegisterProfile[] = [
  {
    id: 'bajo',
    name: 'Bajo',
    group: 'Masculina',
    extensionMinMidi: 40, // E2
    extensionMaxMidi: 64, // E4
    tessituraMinMidi: 43, // G2
    tessituraMaxMidi: 58, // A#3
    passaggioMinMidi: 56, // G#3
    passaggioMaxMidi: 61, // C#4
    description:
      'Registro masculino más grave, caracterizado por cuerpo profundo y resonancia cómoda en la segunda y tercera octava.',
    trainingFocus: [
      'Mantener apoyo diafragmático relajado en graves (G2–C3) sin presionar la laringe.',
      'Suavizar la transición hacia el pasaje (A3–C#4) con vocales redondeadas ("O", "U").',
    ],
  },
  {
    id: 'baritono',
    name: 'Barítono',
    group: 'Masculina',
    extensionMinMidi: 43, // G2
    extensionMaxMidi: 69, // A4
    tessituraMinMidi: 47, // B2
    tessituraMaxMidi: 63, // D#4
    passaggioMinMidi: 59, // B3
    passaggioMaxMidi: 64, // E4
    description:
      'Registro masculino intermedio con equilibrio entre calidez grave y proyección en el centro.',
    trainingFocus: [
      'Trabajar escalas de cinco notas entre C3 y E4 priorizando homogeneidad tímbrica.',
      'Ejercitar resonancia frontal ("ng" o "ma") en la zona C4–E4 para evitar tensión.',
    ],
  },
  {
    id: 'tenor',
    name: 'Tenor',
    group: 'Masculina',
    extensionMinMidi: 48, // C3
    extensionMaxMidi: 72, // C5
    tessituraMinMidi: 52, // E3
    tessituraMaxMidi: 68, // G#4
    passaggioMinMidi: 62, // D4
    passaggioMaxMidi: 67, // G4
    description:
      'Registro masculino agudo con facilidad y brillo natural en la cuarta octava.',
    trainingFocus: [
      'Desarrollar mezcla vocal (voz mixta) en la zona D4–G4 con sirenas suaves.',
      'Cuidar la afinación en notas sostenidas de centro (G3–E4) sin exceso de aire.',
    ],
  },
  {
    id: 'contratenor',
    name: 'Contratenor',
    group: 'Masculina',
    extensionMinMidi: 52, // E3
    extensionMaxMidi: 76, // E5
    tessituraMinMidi: 57, // A3
    tessituraMaxMidi: 73, // C#5
    passaggioMinMidi: 63, // D#4
    passaggioMaxMidi: 68, // G#4
    description:
      'Registro masculino de tesitura alta que utiliza voz de cabeza o falsete reforzado sobre la cuarta y quinta octava.',
    trainingFocus: [
      'Consolidar agilidad y estabilidad de afinación entre A3 y C5 sin rigidez cervical.',
      'Practicar vocalizaciones suaves con "I" y "U" para alinear la resonancia superior.',
    ],
  },
  {
    id: 'contralto',
    name: 'Contralto',
    group: 'Femenina',
    extensionMinMidi: 53, // F3
    extensionMaxMidi: 77, // F5
    tessituraMinMidi: 56, // G#3
    tessituraMaxMidi: 71, // B4
    passaggioMinMidi: 65, // F4
    passaggioMaxMidi: 70, // A#4
    description:
      'Registro femenino más grave y oscuro, con gran solidez en la parte baja de la cuarta octava.',
    trainingFocus: [
      'Fortalecer el centro grave (G3–D4) manteniendo articulación ligera.',
      'Integrar el cambio de registro alrededor de F4–A#4 mediante glissandos descendentes.',
    ],
  },
  {
    id: 'mezzosoprano',
    name: 'Mezzosoprano',
    group: 'Femenina',
    extensionMinMidi: 57, // A3
    extensionMaxMidi: 81, // A5
    tessituraMinMidi: 60, // C4
    tessituraMaxMidi: 76, // E5
    passaggioMinMidi: 68, // G#4
    passaggioMaxMidi: 73, // C#5
    description:
      'Registro femenino intermedio, versátil entre el registro medio cálido y el agudo expresivo.',
    trainingFocus: [
      'Equilibrar las vocales A/E/I/O/U en la zona media-alta (E4–C5).',
      'Trabajar arpegios relajados atravesando el pasaje (A4–C#5) sin empujar volumen.',
    ],
  },
  {
    id: 'soprano',
    name: 'Soprano',
    group: 'Femenina',
    extensionMinMidi: 60, // C4
    extensionMaxMidi: 84, // C6
    tessituraMinMidi: 64, // E4
    tessituraMaxMidi: 81, // A5
    passaggioMinMidi: 72, // C5
    passaggioMaxMidi: 77, // F5
    description:
      'Registro femenino más agudo, con comodidad y ligereza en la quinta octava.',
    trainingFocus: [
      'Cuidar el espacio faríngeo y la relajación mandibular por encima de C5.',
      'Mantener estabilidad de afinación en notas sostenidas del centro-agudo (G4–F5).',
    ],
  },
];

export function formatMidiRange(minMidi: number, maxMidi: number): string {
  const minNote = midiToNoteParts(minMidi).noteName;
  const maxNote = midiToNoteParts(maxMidi).noteName;
  return `${minNote}–${maxNote} (${Math.round(midiToHz(minMidi))}–${Math.round(midiToHz(maxMidi))} Hz)`;
}
