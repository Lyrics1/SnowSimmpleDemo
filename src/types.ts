export type SceneThemeId = 'halo' | 'atelier' | 'coast';
export type ViewMode = 'landing' | 'showroom' | 'studio';
export type StepId = 'trim' | 'paint' | 'wheel' | 'interior' | 'pack' | 'summary';
export type CameraPresetId = 'hero' | 'side' | 'front' | 'rear' | 'wheel' | 'cockpit' | 'rearSeat' | 'top';
export type QualityLevel = 'auto' | 'high' | 'medium' | 'low';

export interface ConfigState {
  trim: string;
  paint: string;
  wheel: string;
  caliper: string;
  interior: string;
  twoTone: boolean;
  packs: string[];
}

export interface SavedConfig {
  id: string;
  name: string;
  createdAt: number;
  config: ConfigState;
  price: number;
  theme: SceneThemeId;
}

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  shortLabel: string;
  pos: [number, number, number];
  target: [number, number, number];
  fov: number;
  duration: number;
  interior?: boolean;
}

export interface ConflictOption {
  label: string;
  sub: string;
  patch: Partial<ConfigState>;
}

export interface ConflictPrompt {
  title: string;
  reason: string;
  keepNote: string;
  primary: ConflictOption;
  secondary: ConflictOption;
}

export interface QuoteBreakdown {
  basePrice: number;
  wheelDelta: number;
  paintPrice: number;
  caliperPrice: number;
  interiorPrice: number;
  twoTonePrice: number;
  packItems: { id: string; name: string; price: number }[];
  optionsTotal: number;
  total: number;
  range: number;
  accel: number;
}
