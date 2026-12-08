/**
 * ArtRestOS Staff — dark theme tokens (shared by POS, Waiter, Host, Kitchen).
 * Brand (logo kit v1): Ink #23201A, Terracotta #BE4D2B, Terracotta light (on
 * dark) #E8875F, Cream #FAF6EE, Sage #7D8B6A.
 */
export const brand = {
  ink: '#23201A',
  terracotta: '#BE4D2B',
  terracottaLight: '#E8875F',
  cream: '#FAF6EE',
  sage: '#7D8B6A',
} as const;

export const colors = {
  bg: '#1B1914',
  surface: brand.ink,
  surfaceAlt: '#2F2B23',
  border: '#3D382E',
  text: brand.cream,
  textMuted: '#B8B0A2',
  textFaint: '#7A7366',
  accent: brand.terracottaLight,
  accentText: brand.ink,
  accentMuted: '#E8875F33',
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
