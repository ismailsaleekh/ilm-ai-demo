// Zod input schemas for the auth surface.
//
// Every form / route that accepts auth or profile input parses through one of
// these schemas before touching the database — invalid input is rejected at
// the boundary, never trusted downstream.

import { z } from "zod";
import { MIN_PASSWORD_LENGTH } from "./password";

export const emailSchema = z
  .string()
  .trim()
  .min(1, "Email is required.")
  .email("Enter a valid email address.")
  .max(254)
  .toLowerCase();

export const passwordSchema = z
  .string()
  .min(
    MIN_PASSWORD_LENGTH,
    `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
  )
  .max(200, "Password is too long.");

/** Sign-up: create a new email/password account. */
export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  email: emailSchema,
  password: passwordSchema,
});

/** Sign-in: email/password credentials. */
export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required."),
});

/**
 * Profile update. Note: there is no `id`/`userId` field — the row to update is
 * always the session user, so a client cannot target another user's row.
 * Email is read-only and intentionally absent.
 */
export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  learningGoal: z.string().trim().max(500).optional().or(z.literal("")),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the YYYY-MM-DD date format.")
    .optional()
    .or(z.literal("")),
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
