export interface NoteInfo {
  frequencyHz: number;
  midiContinuous: number;
  midi: number;
  noteClass: string;
  latinClass: string;
  octave: number;
  noteName: string;
  latinName: string;
  cents: number;
}

const ENGLISH_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const LATIN_NOTES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'] as const;

export const A4_HZ = 440;
export const A4_MIDI = 69;

/** Converts a frequency in Hz to a continuous MIDI note number. */
export function hzToMidi(frequencyHz: number): number {
  if (!Number.isFinite(frequencyHz) || frequencyHz <= 0) {
    throw new RangeError(`Invalid frequency: ${frequencyHz}`);
  }
  return A4_MIDI + 12 * Math.log2(frequencyHz / A4_HZ);
}

/** Converts a (possibly fractional) MIDI note number to frequency in Hz. */
export function midiToHz(midi: number): number {
  if (!Number.isFinite(midi)) {
    throw new RangeError(`Invalid MIDI value: ${midi}`);
  }
  return A4_HZ * Math.pow(2, (midi - A4_MIDI) / 12);
}

/** Converts an integer MIDI note number into English and Latin note labels. */
export function midiToNoteParts(midi: number): {
  noteClass: string;
  latinClass: string;
  octave: number;
  noteName: string;
  latinName: string;
} {
  const rounded = Math.round(midi);
  const index = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  const noteClass = ENGLISH_NOTES[index];
  const latinClass = LATIN_NOTES[index];
  return {
    noteClass,
    latinClass,
    octave,
    noteName: `${noteClass}${octave}`,
    latinName: `${latinClass}${octave}`,
  };
}

/** Parses an English note name (e.g. "A4", "C#3", "Eb4") to an integer MIDI number. */
export function noteNameToMidi(noteName: string): number {
  const match = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(noteName.trim());
  if (!match) {
    throw new Error(`Invalid note name: ${noteName}`);
  }
  const baseMap: Record<string, number> = {
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
    A: 9,
    B: 11,
  };
  const letter = match[1].toUpperCase();
  const accidental = match[2];
  const octave = Number(match[3]);
  let semitone = baseMap[letter];
  if (accidental === '#') semitone += 1;
  if (accidental === 'b') semitone -= 1;
  return (octave + 1) * 12 + semitone;
}

/** Converts a frequency in Hz to full musical note info including cents (-50 to +50). */
export function frequencyToNoteInfo(frequencyHz: number): NoteInfo {
  const midiContinuous = hzToMidi(frequencyHz);
  const midi = Math.round(midiContinuous);
  const centsRaw = Math.round((midiContinuous - midi) * 100);
  const clamped = Math.max(-50, Math.min(50, centsRaw));
  const cents = clamped === 0 ? 0 : clamped;
  const parts = midiToNoteParts(midi);
  return {
    frequencyHz,
    midiContinuous,
    midi,
    ...parts,
    cents,
  };
}

/** Generates piano keys metadata from C2 (MIDI 36) to C6 (MIDI 84). */
export interface PianoKeyMeta {
  midi: number;
  noteName: string;
  latinName: string;
  frequencyHz: number;
  isSharp: boolean;
}

export function getPianoRangeKeys(minMidi = 36, maxMidi = 84): PianoKeyMeta[] {
  const keys: PianoKeyMeta[] = [];
  for (let midi = minMidi; midi <= maxMidi; midi += 1) {
    const parts = midiToNoteParts(midi);
    keys.push({
      midi,
      noteName: parts.noteName,
      latinName: parts.latinName,
      frequencyHz: midiToHz(midi),
      isSharp: parts.noteClass.includes('#'),
    });
  }
  return keys;
}
