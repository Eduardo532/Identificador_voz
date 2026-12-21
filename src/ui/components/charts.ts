import { RegisterScoreBreakdown } from '../../classifier/voiceClassifier';
import { hzToMidi, midiToNoteParts } from '../../dsp/musicTheory';
import { ExerciseSample } from '../../exercises/exerciseRunner';
import { CompactContourPoint } from '../../storage/historyStore';

function prepareCanvas(canvas: HTMLCanvasElement, heightPx = 220): CanvasRenderingContext2D | null {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(280, Math.floor(rect.width || canvas.clientWidth || 600));
  const dpr = window.devicePixelRatio || 1;
  canvas.width = width * dpr;
  canvas.height = heightPx * dpr;
  canvas.style.height = `${heightPx}px`;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, heightPx);
  return ctx;
}

/** Draws the live rolling pitch contour for the tuner and active exercise monitor. */
export function drawRealtimePitchChart(
  canvas: HTMLCanvasElement,
  points: Array<{ frequencyHz: number | null; cents: number }>
): void {
  const height = 190;
  const ctx = prepareCanvas(canvas, height);
  if (!ctx) return;
  const width = canvas.width / (window.devicePixelRatio || 1);

  const minMidi = 38; // D2
  const maxMidi = 84; // C6
  const padL = 42;
  const padR = 14;
  const padT = 14;
  const padB = 18;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  // Horizontal note guide lines (C3, G3, C4, G4, C5, G5)
  const guides = [48, 55, 60, 67, 72, 79];
  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const m of guides) {
    const y = padT + plotH * (1 - (m - minMidi) / (maxMidi - minMidi));
    ctx.strokeStyle = m === 60 ? 'rgba(99, 102, 241, 0.45)' : 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(width - padR, y);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(midiToNoteParts(m).noteName, padL - 6, y);
  }

  if (points.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.textAlign = 'center';
    ctx.fillText('Esperando señal vocal...', padL + plotW / 2, height / 2);
    return;
  }

  const count = Math.max(points.length, 60);
  ctx.lineWidth = 2.4;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    if (!prev.frequencyHz || !curr.frequencyHz) continue;

    const m1 = Math.max(minMidi, Math.min(maxMidi, hzToMidi(prev.frequencyHz)));
    const m2 = Math.max(minMidi, Math.min(maxMidi, hzToMidi(curr.frequencyHz)));
    if (Math.abs(m2 - m1) > 14) continue; // break across huge jumps

    const x1 = padL + ((i - 1) / (count - 1)) * plotW;
    const x2 = padL + (i / (count - 1)) * plotW;
    const y1 = padT + plotH * (1 - (m1 - minMidi) / (maxMidi - minMidi));
    const y2 = padT + plotH * (1 - (m2 - minMidi) / (maxMidi - minMidi));

    const absCents = Math.abs(curr.cents);
    ctx.strokeStyle = absCents <= 15 ? '#22c55e' : absCents <= 30 ? '#eab308' : '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
}

/** Draws full session pitch contour over time for Análisis / Resultados. */
export function drawSessionContourChart(
  canvas: HTMLCanvasElement,
  points: CompactContourPoint[]
): void {
  const height = 220;
  const ctx = prepareCanvas(canvas, height);
  if (!ctx) return;
  const width = canvas.width / (window.devicePixelRatio || 1);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  if (points.length < 2) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Aún no hay suficientes muestras registradas en la sesión.', width / 2, height / 2);
    return;
  }

  const midis = points.map((p) => hzToMidi(p.hz));
  const minMidi = Math.max(34, Math.floor(Math.min(...midis)) - 2);
  const maxMidi = Math.min(86, Math.ceil(Math.max(...midis)) + 2);
  const span = Math.max(6, maxMidi - minMidi);

  const padL = 44;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  ctx.font = '11px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const step = Math.max(2, Math.ceil(span / 6));
  for (let m = minMidi; m <= maxMidi; m += step) {
    const y = padT + plotH * (1 - (m - minMidi) / span);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(width - padR, y);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(midiToNoteParts(m).noteName, padL - 6, y);
  }

  const maxT = Math.max(1, points[points.length - 1].tSec);
  ctx.fillStyle = '#38bdf8';
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i];
    const x = padL + (p.tSec / maxT) * plotW;
    const m = hzToMidi(p.hz);
    const y = padT + plotH * (1 - (m - minMidi) / span);
    ctx.fillStyle = Math.abs(p.cents) <= 20 ? '#22c55e' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(x, y, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'center';
  ctx.fillText(`0 s — Contorno temporal (${points.length} puntos) — ${maxT.toFixed(1)} s`, padL + plotW / 2, height - 10);
}

/** Draws a histogram of produced musical notes (highlighting comfortable band). */
export function drawNoteHistogramChart(
  canvas: HTMLCanvasElement,
  samples: ExerciseSample[],
  tessMinMidi?: number,
  tessMaxMidi?: number
): void {
  const height = 210;
  const ctx = prepareCanvas(canvas, height);
  if (!ctx) return;
  const width = canvas.width / (window.devicePixelRatio || 1);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  if (samples.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Sin notas registradas todavía.', width / 2, height / 2);
    return;
  }

  const counts = new Map<number, number>();
  for (const s of samples) {
    counts.set(s.midi, (counts.get(s.midi) ?? 0) + 1);
  }
  const entries = [...counts.entries()].sort((a, b) => a[0] - b[0]);
  const maxCount = Math.max(...entries.map((e) => e[1]));

  const padL = 24;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const barW = Math.max(8, Math.min(34, plotW / entries.length - 4));
  const gap = plotW / entries.length;

  ctx.font = '10px system-ui, sans-serif';
  ctx.textAlign = 'center';

  entries.forEach(([midi, count], idx) => {
    const xCenter = padL + idx * gap + gap / 2;
    const barH = (count / maxCount) * plotH;
    const y = padT + plotH - barH;
    const inTess =
      tessMinMidi !== undefined &&
      tessMaxMidi !== undefined &&
      midi >= tessMinMidi &&
      midi <= tessMaxMidi;

    ctx.fillStyle = inTess ? '#22c55e' : '#6366f1';
    ctx.fillRect(xCenter - barW / 2, y, barW, barH);

    if (entries.length <= 22 || idx % 2 === 0) {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(midiToNoteParts(midi).noteName, xCenter, height - 12);
    }
  });
}

/** Draws horizontal score bars for the 7 vocal registers. */
export function drawRegisterScoresChart(
  canvas: HTMLCanvasElement,
  scores: RegisterScoreBreakdown[]
): void {
  const height = 220;
  const ctx = prepareCanvas(canvas, height);
  if (!ctx) return;
  const width = canvas.width / (window.devicePixelRatio || 1);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  const padL = 108;
  const padR = 46;
  const padT = 14;
  const padB = 12;
  const rowH = (height - padT - padB) / scores.length;

  ctx.font = '12px system-ui, sans-serif';
  ctx.textBaseline = 'middle';

  scores.forEach((s, idx) => {
    const y = padT + idx * rowH + rowH / 2;
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'right';
    ctx.fillText(s.name, padL - 10, y);

    const maxBarW = width - padL - padR;
    ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.fillRect(padL, y - 8, maxBarW, 16);

    const barW = (Math.max(0, Math.min(100, s.totalScore)) / 100) * maxBarW;
    ctx.fillStyle = idx === 0 ? '#22c55e' : idx === 1 ? '#38bdf8' : '#6366f1';
    ctx.fillRect(padL, y - 8, barW, 16);

    ctx.fillStyle = '#cbd5e1';
    ctx.textAlign = 'left';
    ctx.fillText(`${s.totalScore.toFixed(0)}%`, padL + maxBarW + 8, y);
  });
}
