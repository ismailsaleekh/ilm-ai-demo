// Auth.js v5 catch-all route — exposes the GET/POST handlers Auth.js needs
// for sign-in, sign-out, the OAuth callback, the CSRF token, and the session
// endpoint. The `handlers` object comes from the central config in lib/auth.ts.

import { handlers } from "@/lib/auth";

export const { GET, POST } = handlers;
