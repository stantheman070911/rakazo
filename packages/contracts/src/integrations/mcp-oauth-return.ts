import * as z from "zod";

/** The app can read the code from a loopback redirect itself, as the desktop app's sign-in
 * window does, so a server that registers only loopback redirects can still be signed in to. */
export const McpCapturesLoopbackSchema = z.boolean().optional();
