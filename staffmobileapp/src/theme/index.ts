/** ArtRestOS Staff — dark theme tokens (shared by POS, Waiter, Host, Kitchen). */
export const colors = {
  bg: '#121011',
  surface: '#1C1A1B',
  surfaceAlt: '#262324',
  border: '#332F30',
  text: '#FFFFFF',
  textMuted: '#A8A2A4',
  textFaint: '#6E6769',
  accent: '#FF6F61',
  accentText: '#1A0F0E',
  accentMuted: '#FF6F6133',
  success: '#22C55E',
  successMuted: '#22C55E26',
  warn: '#F59E0B',
  warnMuted: '#F59E0B26',
  danger: '#EF4444',
  dangerMuted: '#EF444426',
  info: '#3B82F6',
  infoMuted: '#3B82F626',
} as const;

export const radii = { sm: 8, md: 10, lg: 14, xl: 18, pill: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Table status → color (mirrors the POS web legend). */
export const tableStatusColor: Record<string, string> = {
  AVAILABLE: colors.success,
  OCCUPIED: colors.accent,
  RESERVED: colors.info,
  CLEANING: colors.warn,
  DISABLED: colors.textFaint,
};

export const reservationStatusColor: Record<string, string> = {
  PENDING: colors.warn,
  CONFIRMED: colors.info,
  ARRIVED: colors.accent,
  SEATED: colors.success,
  COMPLETED: colors.textMuted,
  CANCELLED: colors.textFaint,
  NO_SHOW: colors.danger,
};
