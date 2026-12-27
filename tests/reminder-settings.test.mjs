import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  canToggleStudyReminders,
  computeNextReminderEnabled,
  executePushDisconnect,
  getReminderRowSummary,
  nextReminderEnabledOnPushDisconnect,
} from "../lib/reminder-schedule.mjs";

const ROOT = new URL("..", import.meta.url).pathname;

describe("reminder settings pure state helpers", () => {
  it("auto-enables reminders on initial study time when a channel is ready and keeps guests without push disabled", () => {
    // Signed-in student sets initial study time -> enabled immediately
    assert.equal(
      computeNextReminderEnabled({
        prevReminder: "",
        nextReminder: "08:30",
        reminderEnabled: false,
        guest: false,
        pushSubscribed: false,
      }),
      true,
    );

    // Push-subscribed guest sets initial study time (or re-enters after clearing) -> enabled immediately
    assert.equal(
      computeNextReminderEnabled({
        prevReminder: "",
        nextReminder: "08:30",
        reminderEnabled: false,
        guest: true,
        pushSubscribed: true,
      }),
      true,
    );

    // Guest without push sets initial study time -> remains disabled
    assert.equal(
      computeNextReminderEnabled({
        prevReminder: "",
        nextReminder: "08:30",
        reminderEnabled: false,
        guest: true,
        pushSubscribed: false,
      }),
      false,
    );
  });

  it("pauses reminders when clearing study time and preserves paused/active state when editing an existing time", () => {
    // Clearing study time always pauses reminders
    assert.equal(
      computeNextReminderEnabled({
        prevReminder: "08:30",
        nextReminder: "",
        reminderEnabled: true,
        guest: false,
        pushSubscribed: false,
      }),
      false,
    );
    assert.equal(
      computeNextReminderEnabled({
        prevReminder: "08:30",
        nextReminder: "",
        reminderEnabled: true,
        guest: true,
        pushSubscribed: true,
      }),
      false,
    );

    // Editing an existing time preserves an explicit pause
    assert.equal(
      computeNextReminderEnabled({
        prevReminder: "08:30",
        nextReminder: "09:00",
        reminderEnabled: false,
        guest: false,
        pushSubscribed: false,
      }),
      false,
    );
    assert.equal(
      computeNextReminderEnabled({
        prevReminder: "08:30",
        nextReminder: "09:00",
        reminderEnabled: false,
        guest: true,
        pushSubscribed: true,
      }),
      false,
    );

    // Editing an existing time preserves active state when channel is ready
    assert.equal(
      computeNextReminderEnabled({
        prevReminder: "08:30",
        nextReminder: "09:00",
        reminderEnabled: true,
        guest: true,
        pushSubscribed: true,
      }),
      true,
    );
  });

  it("controls Send daily study reminders switch visibility for signed-in and push-subscribed guest profiles", () => {
    assert.equal(
      canToggleStudyReminders({
        reminder: "",
        guest: false,
        pushSubscribed: false,
      }),
      false,
    );
    assert.equal(
      canToggleStudyReminders({
        reminder: "",
        guest: true,
        pushSubscribed: true,
      }),
      false,
    );
    assert.equal(
      canToggleStudyReminders({
        reminder: "08:30",
        guest: true,
        pushSubscribed: false,
      }),
      false,
    );
    assert.equal(
      canToggleStudyReminders({
        reminder: "08:30",
        guest: true,
        pushSubscribed: true,
      }),
      true,
    );
    assert.equal(
      canToggleStudyReminders({
        reminder: "08:30",
        guest: false,
        pushSubscribed: false,
      }),
      true,
    );
    assert.equal(
      canToggleStudyReminders({
        reminder: "08:30",
        guest: false,
        pushSubscribed: true,
      }),
      true,
    );
  });

  it("computes accurate collapsed row summary copy across all user types without contradictory paused labels", () => {
    // No study time set
    assert.equal(
      getReminderRowSummary({
        reminder: "",
        reminderTz: "Asia/Kolkata",
        reminderEnabled: false,
        reminderChannel: "email",
        guest: false,
        pushSubscribed: false,
      }),
      "Get a daily nudge when reviews are due.",
    );

    // Guest without push always sees setup prompt (never paused prompt without a toggle)
    assert.equal(
      getReminderRowSummary({
        reminder: "08:30",
        reminderTz: "Asia/Kolkata",
        reminderEnabled: false,
        reminderChannel: "push",
        guest: true,
        pushSubscribed: false,
      }),
      "Link an email or enable push to send reminders",
    );

    // Push-subscribed guest with active reminders shows Daily push reminder even if initial channel defaulted to email
    assert.equal(
      getReminderRowSummary({
        reminder: "08:30",
        reminderTz: "Asia/Kolkata",
        reminderEnabled: true,
        reminderChannel: "email",
        guest: true,
        pushSubscribed: true,
      }),
      "Daily push reminder (Asia/Kolkata)",
    );

    // Push-subscribed guest who paused via switch shows paused prompt (switch is visible)
    assert.equal(
      getReminderRowSummary({
        reminder: "08:30",
        reminderTz: "Asia/Kolkata",
        reminderEnabled: false,
        reminderChannel: "push",
        guest: true,
        pushSubscribed: true,
      }),
      "Reminders paused · tap to enable",
    );

    // Signed-in student with active email reminders
    assert.equal(
      getReminderRowSummary({
        reminder: "08:30",
        reminderTz: "Asia/Kolkata",
        reminderEnabled: true,
        reminderChannel: "email",
        guest: false,
        pushSubscribed: false,
      }),
      "Daily email reminder (Asia/Kolkata)",
    );

    // Signed-in student with active push reminders
    assert.equal(
      getReminderRowSummary({
        reminder: "08:30",
        reminderTz: "America/New_York",
        reminderEnabled: true,
        reminderChannel: "push",
        guest: false,
        pushSubscribed: true,
      }),
      "Daily push reminder (America/New_York)",
    );
  });

  it("disables reminders on push disconnect unless a signed-in student is actively using email", () => {
    assert.equal(
      nextReminderEnabledOnPushDisconnect({
        reminderEnabled: true,
        reminderChannel: "push",
        guest: true,
      }),
      false,
    );
    assert.equal(
      nextReminderEnabledOnPushDisconnect({
        reminderEnabled: true,
        reminderChannel: "email",
        guest: true,
      }),
      false,
    );
    assert.equal(
      nextReminderEnabledOnPushDisconnect({
        reminderEnabled: true,
        reminderChannel: "push",
        guest: false,
      }),
      false,
    );
    assert.equal(
      nextReminderEnabledOnPushDisconnect({
        reminderEnabled: true,
        reminderChannel: "email",
        guest: false,
      }),
      true,
    );
    assert.equal(
      nextReminderEnabledOnPushDisconnect({
        reminderEnabled: false,
        reminderChannel: "email",
        guest: false,
      }),
      false,
    );
  });
});

describe("executePushDisconnect orchestration and rollback", () => {
  const basePrefs = {
    exam: "neetpg",
    showMarks: false,
    reminder: "08:30",
    reminderTz: "Asia/Kolkata",
    reminderEnabled: true,
    reminderChannel: "push",
  };

  it("unsubscribes browser push, calls deletePushSubscriptionAction, clears pushSubscribed, and pauses reminders for guests", async () => {
    let unsubscribed = false;
    let deletedEndpoint = undefined;
    let savedNext = null;
    const state = { pushSubscribed: true, prefs: { ...basePrefs } };
    const successes = [];
    const errors = [];

    const ok = await executePushDisconnect({
      preview: false,
      prevPrefs: { ...basePrefs },
      prevPushSubscribed: true,
      guest: true,
      getBrowserSubscription: async () => ({
        endpoint: "https://push.example/device-1",
        unsubscribe: async () => {
          unsubscribed = true;
          return true;
        },
      }),
      deletePushSubscription: async (endpoint) => {
        deletedEndpoint = endpoint;
        return { ok: true };
      },
      savePrefs: async (next) => {
        savedNext = next;
        return true;
      },
      applyState: ({ pushSubscribed, reminderEnabled }) => {
        state.pushSubscribed = pushSubscribed;
        state.prefs = { ...state.prefs, reminderEnabled };
      },
      restoreState: ({ pushSubscribed, prefs }) => {
        state.pushSubscribed = pushSubscribed;
        state.prefs = { ...prefs };
      },
      onSuccess: (msg) => successes.push(msg),
      onError: (msg) => errors.push(msg),
    });

    assert.equal(ok, true);
    assert.equal(deletedEndpoint, "https://push.example/device-1");
    assert.equal(unsubscribed, true);
    assert.equal(state.pushSubscribed, false);
    assert.equal(state.prefs.reminderEnabled, false);
    assert.equal(savedNext?.reminderEnabled, false);
    assert.equal(errors.length, 0);
    assert.deepEqual(successes, [
      "Browser push reminders disconnected on this device.",
    ]);
  });

  it("preserves active email reminders when a signed-in email user disconnects browser push", async () => {
    const emailPrefs = {
      ...basePrefs,
      reminderChannel: "email",
      reminderEnabled: true,
    };
    let savePrefsCalls = 0;
    const state = { pushSubscribed: true, prefs: { ...emailPrefs } };

    const ok = await executePushDisconnect({
      preview: false,
      prevPrefs: { ...emailPrefs },
      prevPushSubscribed: true,
      guest: false,
      getBrowserSubscription: async () => null,
      deletePushSubscription: async (endpoint) => {
        assert.equal(endpoint, null);
        return { ok: true };
      },
      savePrefs: async () => {
        savePrefsCalls += 1;
        return true;
      },
      applyState: ({ pushSubscribed, reminderEnabled }) => {
        state.pushSubscribed = pushSubscribed;
        state.prefs = { ...state.prefs, reminderEnabled };
      },
      restoreState: ({ pushSubscribed, prefs }) => {
        state.pushSubscribed = pushSubscribed;
        state.prefs = { ...prefs };
      },
      onSuccess: () => {},
      onError: () => {
        assert.fail("should not error");
      },
    });

    assert.equal(ok, true);
    assert.equal(savePrefsCalls, 0);
    assert.equal(state.pushSubscribed, false);
    assert.equal(state.prefs.reminderEnabled, true);
  });

  it("rolls back pushSubscribed and prefs and surfaces an error when deletePushSubscriptionAction fails", async () => {
    let unsubscribed = false;
    let savePrefsCalls = 0;
    const state = { pushSubscribed: true, prefs: { ...basePrefs } };
    const errors = [];

    const ok = await executePushDisconnect({
      preview: false,
      prevPrefs: { ...basePrefs },
      prevPushSubscribed: true,
      guest: true,
      getBrowserSubscription: async () => ({
        endpoint: "https://push.example/device-1",
        unsubscribe: async () => {
          unsubscribed = true;
          return true;
        },
      }),
      deletePushSubscription: async () => ({
        ok: false,
        message: "Server unavailable.",
      }),
      savePrefs: async () => {
        savePrefsCalls += 1;
        return true;
      },
      applyState: ({ pushSubscribed, reminderEnabled }) => {
        state.pushSubscribed = pushSubscribed;
        state.prefs = { ...state.prefs, reminderEnabled };
      },
      restoreState: ({ pushSubscribed, prefs }) => {
        state.pushSubscribed = pushSubscribed;
        state.prefs = { ...prefs };
      },
      onSuccess: () => {
        assert.fail("should not succeed");
      },
      onError: (msg) => errors.push(msg),
    });

    assert.equal(ok, false);
    assert.equal(unsubscribed, false);
    assert.equal(savePrefsCalls, 0);
    assert.equal(state.pushSubscribed, true);
    assert.equal(state.prefs.reminderEnabled, true);
    assert.deepEqual(errors, ["Server unavailable."]);
  });

  it("rolls back pushSubscribed and prefs and surfaces an error when setPrefsAction fails", async () => {
    let unsubscribed = false;
    const state = { pushSubscribed: true, prefs: { ...basePrefs } };
    const errors = [];

    const ok = await executePushDisconnect({
      preview: false,
      prevPrefs: { ...basePrefs },
      prevPushSubscribed: true,
      guest: true,
      getBrowserSubscription: async () => ({
        endpoint: "https://push.example/device-1",
        unsubscribe: async () => {
          unsubscribed = true;
          return true;
        },
      }),
      deletePushSubscription: async () => ({ ok: true }),
      savePrefs: async () => false,
      applyState: ({ pushSubscribed, reminderEnabled }) => {
        state.pushSubscribed = pushSubscribed;
        state.prefs = { ...state.prefs, reminderEnabled };
      },
      restoreState: ({ pushSubscribed, prefs }) => {
        state.pushSubscribed = pushSubscribed;
        state.prefs = { ...prefs };
      },
      onSuccess: () => {
        assert.fail("should not succeed");
      },
      onError: (msg) => errors.push(msg),
    });

    assert.equal(ok, false);
    assert.equal(unsubscribed, false);
    assert.equal(state.pushSubscribed, true);
    assert.equal(state.prefs.reminderEnabled, true);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /Could not update reminder settings/);
  });
});

describe("SettingsForm reminder and push disconnect contracts", () => {
  it("wires pure reminder helpers, unified switch visibility, and push disconnect action", () => {
    const form = readFileSync(
      `${ROOT}components/student/SettingsForm.tsx`,
      "utf8",
    );
    assert.match(form, /canToggleStudyReminders/);
    assert.match(form, /computeNextReminderEnabled/);
    assert.match(form, /getReminderRowSummary/);
    assert.match(form, /executePushDisconnect/);
    assert.match(form, /act\.deletePushSubscriptionAction/);
    assert.match(form, /Disconnect browser push/);
    assert.doesNotMatch(form, /'Push notifications enabled'/);
    assert.doesNotMatch(form, /'Browser push connected'/);
  });
});
