// The "Continue with Google" control for the login / signup pages — with
// graceful degradation when Google OAuth is not configured (defect H-3 / M-3).
//
// THE PROBLEM: `.env` ships with EMPTY `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET`
// for the demo. The pages previously rendered an unconditional "Continue with
// Google" button; clicking it invoked the Google provider with empty
// credentials, and Auth.js produced a broken OAuth redirect — an opaque,
// dead-end click in front of ~100 senior devs.
//
// THE FIX: this is a SERVER component. It reads `isGoogleOAuthConfigured()`
// at render time and:
//   - CONFIGURED  → renders the real button inside a form that posts the
//     `signInWithGoogle` server action. The OAuth flow works.
//   - NOT CONFIGURED → renders an honest, disabled "Google sign-in is not
//     enabled in this demo" state. Nothing is clickable, nothing opaque-fails.
//
// Because the decision is made on the server, the disabled state is in the
// initial HTML — there is no flash of an enabled button.

import { isGoogleOAuthConfigured } from "@/lib/config/integrations";

import { signInWithGoogle } from "./actions";

/**
 * Render the Google sign-in affordance appropriate to the current runtime
 * configuration. Used by both the login and the signup page.
 */
export function GoogleSignIn() {
  if (!isGoogleOAuthConfigured()) {
    return (
      <div className="flex flex-col gap-1">
        <button
          type="button"
          disabled
          aria-disabled="true"
          className="w-full cursor-not-allowed rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-400"
        >
          Continue with Google
        </button>
        <p className="text-xs text-slate-500">
          Google sign-in is not enabled in this demo. Use email and password
          above — it is fully functional.
        </p>
      </div>
    );
  }

  return (
    <form action={signInWithGoogle}>
      <button
        type="submit"
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50"
      >
        Continue with Google
      </button>
    </form>
  );
}
