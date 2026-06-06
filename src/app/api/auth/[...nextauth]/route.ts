// Auth.js v5 mounts both GET and POST handlers on this route. Includes the
// OAuth callback at /api/auth/callback/google.

import { handlers } from "@/lib/auth";

export const { GET, POST } = handlers;
