// Single source of truth for KKNSpace-Story3D-9x16 timeline, palette, and SFX cue alignment.
// Consumed by Story3DVideo.tsx AND src/workbench.ts (zero duplication per workbench.md §2).

export const STORY3D_FPS = 30;
export const STORY3D_W = 1080;
export const STORY3D_H = 1920;

export const STORY3D_PALETTE = {
  paper: '#F4EFE6',
  paperLight: '#FAF7F1',
  paperDeep: '#E3D9C7',
  surface: '#FFFFFF',
  forest: '#1F3A2B',
  forestDeep: '#14271D',
  forestDarker: '#0E1B14',
  forestSoft: '#E6EFE9',
  gold: '#C79A4B',
  goldLight: '#E8CC8C',
  goldDeep: '#8C6324',
  navy: '#1C3054',
  ink: '#181E1A',
  inkMuted: '#515E55',
  border: 'rgba(31, 58, 43, 0.14)',
  shadow: '#2A2117',
} as const;

export const STORY3D_FONTS = {
  serif: "Georgia, 'Playfair Display', 'Times New Roman', serif",
  sans: "'Plus Jakarta Sans', 'Segoe UI', system-ui, -apple-system, sans-serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
} as const;

// Frame-locked to ArboTTS story3d-segments.json (total 46,351ms + 1,850ms clean hold = 48,201ms = 1,447f @30fps)
export const STORY3D_SHOTS = {
  hook: { from: 0, duration: 211, label: 'S1 Hook & 3D Host' },
  history: { from: 211, duration: 201, label: 'S2 Sejarah Desa 2010–2022' },
  culture: { from: 412, duration: 261, label: 'S3 Tenun & Budaya Sasak' },
  nature: { from: 673, duration: 219, label: 'S4 Goa Kopong & Warga' },
  team: { from: 892, duration: 306, label: 'S5 Tim KKN Unram' },
  outro: { from: 1198, duration: 249, label: 'S6 Penutup 45 Hari & CTA' },
} as const;

export const STORY3D_TOTAL =
  STORY3D_SHOTS.outro.from + STORY3D_SHOTS.outro.duration; // 1447f (~48.23s)

// Audio alignment compensation (Video Shotcraft sound-design §4.6 / S5 / A9):
// Pipeline: Remotion 4.0.436 + MP3 SFX + FFmpeg loudnorm AAC-LC 48kHz MP4 (dual AAC pass + MP3 delay).
// Empirically measured 2026-12-25 via normalized cross-correlation against rendered No-BGM MP4 across 5 probes
// (s2-brake, s6-impact, s5-lock, s1-chip-3, s4-focus): +3150 samples = +1.97f @30fps (corr=0.881 on s6-impact).
export const OUTPUT_AUDIO_OFFSET_F = 1.97;

// Measured internal energy peak lag (frames @30fps) from sfx-source.py analyze
export const SFX_PEAK_F: Record<string, number> = {
  'audio/story3d-sfx/fs-878248.mp3': 1.05,       // UI Hover Micro Swish (peak 0.035s, -5.98 dBFS)
  'audio/story3d-sfx/fs-470189-norm.mp3': 4.35,  // Sliding Paper normalized (peak 0.145s, -8.64 dBFS)
  'audio/story3d-sfx/fs-464302-trim.mp3': 5.55,  // PaperSlide trimmed (peak 0.185s, -8.03 dBFS)
  'audio/story3d-sfx/fs-872341.mp3': 0.15,       // Mechanical Click_9 (peak 0.005s, -1.01 dBFS)
  'audio/story3d-sfx/fs-879272.mp3': 0.45,       // Low Thud cinematic drop (peak 0.015s, -2.10 dBFS)
  'audio/story3d-sfx/fs-859482.mp3': 68.55,      // Cinematic Riser #3 subtle (peak 2.285s, -2.00 dBFS)
  'audio/story3d-sfx/fs-879797.mp3': 6.15,       // Shine Chime (peak 0.205s, -9.75 dBFS)
};

export function sfxFrom(targetPeakF: number, src: string): number {
  const lag = SFX_PEAK_F[src] ?? 0;
  return Math.max(0, Math.round(targetPeakF - lag - OUTPUT_AUDIO_OFFSET_F));
}

export interface StorySfxCue {
  id: string;
  from: number;
  durationInFrames: number;
  src: string;
  volume: number;
  note: string;
}

// Declarative SFX table derived strictly from STORY3D_SHOTS (S2, S3, S4, S5, A2, A6)
export const STORY3D_SFX: StorySfxCue[] = [
  // S1 Hook: 3D host card rise + 3 identity chips pop (t0 = 40, 62, 84)
  {
    id: 's1-rise',
    from: sfxFrom(STORY3D_SHOTS.hook.from + 10, 'audio/story3d-sfx/fs-878248.mp3'),
    durationInFrames: 18,
    src: 'audio/story3d-sfx/fs-878248.mp3',
    volume: 0.48,
    note: 'S1 3D host portrait rise',
  },
  {
    id: 's1-chip-1',
    from: sfxFrom(STORY3D_SHOTS.hook.from + 42, 'audio/story3d-sfx/fs-872341.mp3'),
    durationInFrames: 16,
    src: 'audio/story3d-sfx/fs-872341.mp3',
    volume: 0.34,
    note: 'S1 chip 1 pop (7 Dusun)',
  },
  {
    id: 's1-chip-2',
    from: sfxFrom(STORY3D_SHOTS.hook.from + 64, 'audio/story3d-sfx/fs-878248.mp3'),
    durationInFrames: 16,
    src: 'audio/story3d-sfx/fs-878248.mp3',
    volume: 0.48,
    note: 'S1 chip 2 pop (Desa Budaya)',
  },
  {
    id: 's1-chip-3',
    from: sfxFrom(STORY3D_SHOTS.hook.from + 86, 'audio/story3d-sfx/fs-872341.mp3'),
    durationInFrames: 16,
    src: 'audio/story3d-sfx/fs-872341.mp3',
    volume: 0.28,
    note: 'S1 chip 3 pop (KKN Unram)',
  },

  // S2 Timeline travel: exact milestone pop frames (tick[1] pop = S2+54, tick[2] pop = S2+76, brake = S2+122)
  {
    id: 's2-tick-1',
    from: sfxFrom(STORY3D_SHOTS.history.from + 54, 'audio/story3d-sfx/fs-872341.mp3'),
    durationInFrames: 15,
    src: 'audio/story3d-sfx/fs-872341.mp3',
    volume: 0.3,
    note: 'S2 milestone 2010 pop (exact POP_FRAMES[1])',
  },
  {
    id: 's2-tick-2',
    from: sfxFrom(STORY3D_SHOTS.history.from + 76, 'audio/story3d-sfx/fs-872341.mp3'),
    durationInFrames: 15,
    src: 'audio/story3d-sfx/fs-872341.mp3',
    volume: 0.34,
    note: 'S2 milestone 2011 (7 Dusun) pop (exact POP_FRAMES[2])',
  },
  {
    id: 's2-brake',
    from: sfxFrom(STORY3D_SHOTS.history.from + 122, 'audio/story3d-sfx/fs-879272.mp3'),
    durationInFrames: 20,
    src: 'audio/story3d-sfx/fs-879272.mp3',
    volume: 0.36,
    note: 'S2 timeline brake & push-in (2022 Top 10)',
  },

  // S3 Culture card-stack: all 5 card landings aligned to START[i]+6 = S3+[10, 28, 40, 46, 48]
  // Alternating real paper-slide pair + descending volume ladder (S2 anti-machine-gun, A6 audible above VO)
  {
    id: 's3-card-1',
    from: sfxFrom(STORY3D_SHOTS.culture.from + 10, 'audio/story3d-sfx/fs-470189-norm.mp3'),
    durationInFrames: 14,
    src: 'audio/story3d-sfx/fs-470189-norm.mp3',
    volume: 0.68,
    note: 'S3 card 1 landing (START[0]+6 = 10)',
  },
  {
    id: 's3-card-2',
    from: sfxFrom(STORY3D_SHOTS.culture.from + 28, 'audio/story3d-sfx/fs-464302-trim.mp3'),
    durationInFrames: 15,
    src: 'audio/story3d-sfx/fs-464302-trim.mp3',
    volume: 0.58,
    note: 'S3 card 2 landing alternating (START[1]+6 = 28)',
  },
  {
    id: 's3-card-3',
    from: sfxFrom(STORY3D_SHOTS.culture.from + 40, 'audio/story3d-sfx/fs-470189-norm.mp3'),
    durationInFrames: 14,
    src: 'audio/story3d-sfx/fs-470189-norm.mp3',
    volume: 0.5,
    note: 'S3 card 3 landing accelerating (START[2]+6 = 40)',
  },
  {
    id: 's3-card-4',
    from: sfxFrom(STORY3D_SHOTS.culture.from + 46, 'audio/story3d-sfx/fs-464302-trim.mp3'),
    durationInFrames: 15,
    src: 'audio/story3d-sfx/fs-464302-trim.mp3',
    volume: 0.42,
    note: 'S3 card 4 landing accelerating (START[3]+6 = 46)',
  },
  {
    id: 's3-card-5',
    from: sfxFrom(STORY3D_SHOTS.culture.from + 48, 'audio/story3d-sfx/fs-470189-norm.mp3'),
    durationInFrames: 14,
    src: 'audio/story3d-sfx/fs-470189-norm.mp3',
    volume: 0.34,
    note: 'S3 card 5 landing accelerating (START[4]+6 = 48)',
  },
  {
    id: 's3-fanout',
    from: sfxFrom(STORY3D_SHOTS.culture.from + 76, 'audio/story3d-sfx/fs-878248.mp3'),
    durationInFrames: 18,
    src: 'audio/story3d-sfx/fs-878248.mp3',
    volume: 0.52,
    note: 'S3 card stack wrist fan-out',
  },
  {
    id: 's3-hero-sheen',
    from: sfxFrom(STORY3D_SHOTS.culture.from + 122, 'audio/story3d-sfx/fs-879797.mp3'),
    durationInFrames: 64,
    src: 'audio/story3d-sfx/fs-879797.mp3',
    volume: 0.54,
    note: 'S3 Tenun Gedogan hero lift & Top 10 shimmer',
  },

  // S4 Nature multiplane: soft swish glide + hero focus settle
  {
    id: 's4-glide',
    from: sfxFrom(STORY3D_SHOTS.nature.from + 12, 'audio/story3d-sfx/fs-878248.mp3'),
    durationInFrames: 18,
    src: 'audio/story3d-sfx/fs-878248.mp3',
    volume: 0.48,
    note: 'S4 multiplane parallax entry',
  },
  {
    id: 's4-focus',
    from: sfxFrom(STORY3D_SHOTS.nature.from + 146, 'audio/story3d-sfx/fs-872341.mp3'),
    durationInFrames: 16,
    src: 'audio/story3d-sfx/fs-872341.mp3',
    volume: 0.32,
    note: 'S4 Goa Kopong hero card focus lock',
  },

  // S5 Team bracket carousel: focus lock + 4 division switches (t = 0.21, 0.38, 0.55, 0.72 -> f64, 116, 168, 220)
  {
    id: 's5-lock',
    from: sfxFrom(STORY3D_SHOTS.team.from + 16, 'audio/story3d-sfx/fs-872341.mp3'),
    durationInFrames: 15,
    src: 'audio/story3d-sfx/fs-872341.mp3',
    volume: 0.34,
    note: 'S5 focus bracket lock-on (DPL)',
  },
  {
    id: 's5-sw-1',
    from: sfxFrom(STORY3D_SHOTS.team.from + 64, 'audio/story3d-sfx/fs-872341.mp3'),
    durationInFrames: 15,
    src: 'audio/story3d-sfx/fs-872341.mp3',
    volume: 0.3,
    note: 'S5 switch to Ketua',
  },
  {
    id: 's5-sw-2',
    from: sfxFrom(STORY3D_SHOTS.team.from + 116, 'audio/story3d-sfx/fs-878248.mp3'),
    durationInFrames: 15,
    src: 'audio/story3d-sfx/fs-878248.mp3',
    volume: 0.42,
    note: 'S5 switch to Sekretaris & Bendahara',
  },
  {
    id: 's5-sw-3',
    from: sfxFrom(STORY3D_SHOTS.team.from + 168, 'audio/story3d-sfx/fs-872341.mp3'),
    durationInFrames: 15,
    src: 'audio/story3d-sfx/fs-872341.mp3',
    volume: 0.28,
    note: 'S5 switch to Acara & PDD',
  },
  {
    id: 's5-sw-4',
    from: sfxFrom(STORY3D_SHOTS.team.from + 220, 'audio/story3d-sfx/fs-878248.mp3'),
    durationInFrames: 15,
    src: 'audio/story3d-sfx/fs-878248.mp3',
    volume: 0.38,
    note: 'S5 switch to Konsum & Humas',
  },

  // S6 Outro launch group-photo: riser -> impact -> sparkle three-beat phrase (sound-design §4.3)
  {
    id: 's6-riser',
    from: sfxFrom(STORY3D_SHOTS.outro.from + 104, 'audio/story3d-sfx/fs-859482.mp3'),
    durationInFrames: 84,
    src: 'audio/story3d-sfx/fs-859482.mp3',
    volume: 0.42,
    note: 'S6 outro cinematic riser building to KKN SPACE stamp',
  },
  {
    id: 's6-impact',
    from: sfxFrom(STORY3D_SHOTS.outro.from + 106, 'audio/story3d-sfx/fs-879272.mp3'),
    durationInFrames: 24,
    src: 'audio/story3d-sfx/fs-879272.mp3',
    volume: 0.48,
    note: 'S6 KKN SPACE letterpress lockup impact',
  },
  {
    id: 's6-sparkle',
    from: sfxFrom(STORY3D_SHOTS.outro.from + 126, 'audio/story3d-sfx/fs-879797.mp3'),
    durationInFrames: 72,
    src: 'audio/story3d-sfx/fs-879797.mp3',
    volume: 0.56,
    note: 'S6 gold rule & CTA sparkle shimmer',
  },
];
