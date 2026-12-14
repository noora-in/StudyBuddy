import assert from "node:assert/strict";
import test from "node:test";
import { matchPath } from "react-router-dom";

import {
  ACCOUNT_SETTINGS_ROUTE,
  isSettingsPath,
  NOTIFICATIONS_SETTINGS_ROUTE,
  SETTINGS_ROUTE,
  STUDY_PREFERENCES_SETTINGS_ROUTE,
} from "./settingsNavigation.js";

test("settings hub and destination pages use distinct, reachable routes", () => {
  assert.equal(SETTINGS_ROUTE, "/settings");
  assert.equal(ACCOUNT_SETTINGS_ROUTE, "/settings/account");
  assert.equal(NOTIFICATIONS_SETTINGS_ROUTE, "/settings/notifications");
  assert.equal(STUDY_PREFERENCES_SETTINGS_ROUTE, "/settings/study-preferences");
  assert.equal(
    matchPath({ path: SETTINGS_ROUTE, end: true }, SETTINGS_ROUTE)?.pathname,
    SETTINGS_ROUTE,
  );
  assert.equal(
    matchPath(
      { path: ACCOUNT_SETTINGS_ROUTE, end: true },
      ACCOUNT_SETTINGS_ROUTE,
    )?.pathname,
    ACCOUNT_SETTINGS_ROUTE,
  );
  assert.equal(
    matchPath(
      { path: NOTIFICATIONS_SETTINGS_ROUTE, end: true },
      NOTIFICATIONS_SETTINGS_ROUTE,
    )?.pathname,
    NOTIFICATIONS_SETTINGS_ROUTE,
  );
  assert.equal(
    matchPath(
      { path: STUDY_PREFERENCES_SETTINGS_ROUTE, end: true },
      STUDY_PREFERENCES_SETTINGS_ROUTE,
    )?.pathname,
    STUDY_PREFERENCES_SETTINGS_ROUTE,
  );
  assert.equal(
    matchPath({ path: ACCOUNT_SETTINGS_ROUTE, end: true }, SETTINGS_ROUTE),
    null,
  );
});

test("settings sidebar stays active on the hub and nested settings pages only", () => {
  assert.equal(isSettingsPath("/settings"), true);
  assert.equal(isSettingsPath("/settings/account"), true);
  assert.equal(isSettingsPath(NOTIFICATIONS_SETTINGS_ROUTE), true);
  assert.equal(isSettingsPath(STUDY_PREFERENCES_SETTINGS_ROUTE), true);
  assert.equal(isSettingsPath("/settings/other/nested-page"), true);
  assert.equal(isSettingsPath("/settings/"), true);
  assert.equal(isSettingsPath("/settings-extra"), false);
  assert.equal(isSettingsPath("/documents"), false);
});
