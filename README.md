# Identificador de Voz — Analizador y Clasificador de Registro Vocal

Aplicación web interactiva **100% local en el navegador** (Web Audio API + algoritmo YIN) para analizar la voz real mediante pruebas vocales guiadas y estimar de manera acústica y orientativa la frecuencia fundamental ($F_0$), extensión vocal, tesitura cómoda, estabilidad de afinación y registro vocal probable.

> **Aviso de cuidado vocal y alcance:** Este proyecto entrega una **estimación acústica orientativa** basada en $F_0$, tesitura cómoda y estabilidad. No constituye un diagnóstico clínico, foniátrico ni pedagógico definitivo. Nunca fuerces notas que generen tensión o molestia.

---

## Arquitectura del proyecto

```text
src/
├── dsp/
│   ├── musicTheory.ts       # Conversión Hz <-> MIDI <-> Nota anglosajona/latina y cents (-50..+50)
│   ├── yin.ts               # Algoritmo YIN completo (d(tau), CMNDF d'(tau), umbral 0.15, interpolación parabólica)
│   ├── signalAnalysis.ts    # RMS, dBFS, puerta de silencio, filtro de claridad y mediana temporal (5 frames)
│   └── dspVerification.ts   # Suite de autoverificación DSP ejecutable en el navegador
├── audio/
│   ├── audioEngine.ts       # Captura de micrófono (AudioWorklet con ring-buffer + fallback AnalyserNode)
│   ├── noiseCalibrator.ts   # Calibración guiada de ruido ambiental en 2 s (dBFS)
│   ├── synthesizer.ts       # Sintetizador Web Audio API (ADSR + pasa-bajos) para referencias y piano
│   ├── fileAnalyzer.ts      # Decodificación local de audio (.wav, .mp3, .m4a, .ogg) vía decodeAudioData
│   └── voiceSimulator.ts    # Simulador vocal acústico conectado al mismo motor YIN
├── exercises/
│   ├── exerciseDefinitions.ts # 6 ejercicios guiados (escalas, nota sostenida, extensión, tesitura, vocales)
│   └── exerciseRunner.ts      # Captura de muestras, σ cents, % en ±25 cents y detección de intentos fallidos
├── classifier/
│   ├── vocalRegisters.ts    # Perfiles acústicos de los 7 registros (Bajo..Soprano)
│   └── voiceClassifier.ts   # Percentiles robustos (p3/p97, p20/p80) y modelo ponderado (55/20/15/10) + confianza
├── storage/
│   └── historyStore.ts      # Persistencia local en localStorage y exportación JSON
├── ui/
│   ├── state.ts             # Estado reactivo de la aplicación
│   ├── controller.ts        # Interfaz de acciones del controlador principal
│   ├── components/          # Banner global de micrófono, piano interactivo C2–C6 y gráficos Canvas
│   └── sections/            # 6 secciones: Inicio, Preparación, Evaluación, Análisis, Resultados e Historial
├── styles/main.css          # Estilos responsivos (móvil, tablet y escritorio)
└── main.ts                  # Punto de entrada y enlazado de estado/controlador
tests/
├── dsp.test.ts              # Pruebas unitarias de musicTheory y YIN
└── classifier.test.ts       # Pruebas unitarias del clasificador ponderado y casos ambiguos
```

---

## Dependencias

- **Runtime:** Sin dependencias externas de UI o DSP; usa exclusivamente APIs nativas del navegador (`Web Audio API`, `AudioWorklet`, `Canvas 2D`, `localStorage`, `MediaDevices`).
- **Desarrollo y pruebas:**
  - `vite` (`^6.0.5`)
  - `typescript` (`^5.7.2`)
  - `vitest` (`^2.1.8`)

---

## Instalación y ejecución local

```bash
npm install
npm run dev
```

Abre en el navegador la URL local que muestre Vite (habitualmente `http://localhost:5173`).

### Compilación de producción

```bash
npm run build
```

### Despliegue en GitHub Pages (HTTPS para Android/móvil)

El workflow [deploy-pages.yml](.github/workflows/deploy-pages.yml) ejecuta `npm test` y `npm run build` con `VITE_BASE_PATH=/<repo>/` en cada push a `main` y publica la aplicación por HTTPS en GitHub Pages (`https://eduardo532.github.io/Identificador_voz/`), cumpliendo con el requisito de contexto seguro para `getUserMedia` en navegadores Android.

### Ejecución de pruebas automatizadas

```bash
npm test
```

Las pruebas validan:
- Precisión de YIN en tonos puros desde `E2` ($82.41\text{ Hz}$) hasta `C6` ($1046.50\text{ Hz}$) con error $< 1.5\text{ Hz}$.
- Inmunidad ante 2.º y 3.º armónico con mayor amplitud que $F_0$ sin saltos de octava.
- Rechazo de silencio, ruido bajo umbral y ruido blanco no tonal.
- Conversión exacta Hz $\leftrightarrow$ MIDI $\leftrightarrow$ Nota/Cents.
- Clasificación ponderada de perfiles típicos (`Bajo`, `Tenor`, `Mezzosoprano`, `Soprano`) y detección transparente de baja confianza/ambigüedad.

---

## Limitaciones técnicas conocidas

1. **Solapamiento acústico entre registros:** Sin autoselección previa ni análisis complejo de formantes/timbre, registros con rangos de $F_0$ cercanos (por ejemplo *Contratenor*, *Contralto* y *Mezzosoprano*) pueden presentar puntuaciones próximas; en esos casos la aplicación muestra explícitamente los candidatos probables y reduce el porcentaje de confianza.
2. **Requisitos de micrófono y contexto seguro:** `navigator.mediaDevices.getUserMedia` requiere `https://` o `http://localhost` / `127.0.0.1` y permiso explícito del usuario. En entornos sin micrófono puede utilizarse la carga local de archivos o el **Simulador Vocal Acústico**.
3. **Soporte de códecs en archivos locales:** La decodificación con `decodeAudioData` (`.wav`, `.mp3`, `.m4a`, `.ogg`) depende de los códecs habilitados por el navegador y sistema operativo del usuario.
4. **Persistencia local:** El historial se guarda exclusivamente en `localStorage` del navegador actual; borrar datos del sitio eliminará las evaluaciones almacenadas (puede respaldarse exportando cada informe en JSON).
5. **Acústica ambiental:** Reverberación fuerte o ruido constante de fondo pueden degradar la claridad tonal; se recomienda ejecutar la calibración de ruido de 2 segundos antes de evaluar.
