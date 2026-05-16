// Module augmentation for Auth.js v5.
//
// The JWT `jwt` callback writes the user id onto `token.sub`, and the
// `session` callback copies it to `session.user.id`. These augmentations make
// that id visible to TypeScript across the app.

import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
    } & DefaultSession["user"];
  }
}
