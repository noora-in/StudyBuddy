export const SETTINGS_ROUTE = "/settings";
export const ACCOUNT_SETTINGS_ROUTE = `${SETTINGS_ROUTE}/account`;
export const NOTIFICATIONS_SETTINGS_ROUTE = `${SETTINGS_ROUTE}/notifications`;
export const STUDY_PREFERENCES_SETTINGS_ROUTE = `${SETTINGS_ROUTE}/study-preferences`;

export function isSettingsPath(pathname) {
  return pathname === SETTINGS_ROUTE || pathname.startsWith(`${SETTINGS_ROUTE}/`);
}
