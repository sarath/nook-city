export type DeviceFinish =
  | 'Natural Titanium'
  | 'Space Black'
  | 'Starlight'
  | 'Deep Cobalt';

export interface DeviceFinishMeta {
  value: DeviceFinish;
  label: string;
  swatchHex: string;
  description: string;
}

export const DEVICE_FINISHES: readonly DeviceFinishMeta[] = [
  {
    value: 'Natural Titanium',
    label: 'Natural Titanium',
    swatchHex: '#B6B1A8',
    description: 'Brushed warm titanium finish',
  },
  {
    value: 'Space Black',
    label: 'Space Black',
    swatchHex: '#1D1D1F',
    description: 'Deep anodized obsidian tone',
  },
  {
    value: 'Starlight',
    label: 'Starlight',
    swatchHex: '#F0EAE1',
    description: 'Soft luminous champagne silver',
  },
  {
    value: 'Deep Cobalt',
    label: 'Deep Cobalt',
    swatchHex: '#1E3A5F',
    description: 'Rich sapphire-tinted blue',
  },
] as const;

export interface HelloSignal {
  id: string;
  sender_name: string;
  message: string;
  device_finish: DeviceFinish;
  created_at: string;
}

export type RealtimeConnectionState =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'unconfigured';
