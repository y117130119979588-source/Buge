export type AlertMode = 'sound_and_vibrate' | 'vibrate_only' | 'sound_only';
export type VibrateStrength = 'standard' | 'strong';

export interface AlertPreference {
  alertMode: AlertMode;
  vibrateStrength: VibrateStrength;
}

export const DEFAULT_ALERT_PREF: AlertPreference = {
  alertMode: 'sound_and_vibrate',
  vibrateStrength: 'strong',
};

export function getVibrationPattern(strength: VibrateStrength): number[] {
  return strength === 'strong'
    ? [0, 550, 180, 550, 180, 700]
    : [0, 260, 140, 260];
}

export function getDdlChannelId(pref: AlertPreference): string {
  return `campus-ddl-${pref.alertMode}-${pref.vibrateStrength}`;
}

export function getClassChannelId(pref: AlertPreference): string {
  return `campus-class-${pref.alertMode}-${pref.vibrateStrength}`;
}
