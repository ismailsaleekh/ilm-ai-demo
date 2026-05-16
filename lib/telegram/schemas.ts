// Zod input schemas for the in-app Telegram surface.
//
// The `/profile` Telegram section accepts exactly one piece of free input —
// the daily-reminder time — and it is parsed through this schema before any
// database write, so an invalid value is rejected at the boundary.

import { z } from "zod";

/**
 * Telegram daily-reminder time. An empty string clears the reminder; any
 * other value must be a 24-hour "HH:MM" string interpreted in the scheduler's
 * timezone (`SCHEDULER_TIMEZONE`).
 */
export const reminderTimeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour HH:MM time, e.g. 08:30.")
  .or(z.literal(""));

export type ReminderTimeInput = z.infer<typeof reminderTimeSchema>;
