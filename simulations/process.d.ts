// The little of Node's `process` the simulations use (Node's own types clash with the scene runtime's).
declare const process: { env: Record<string, string | undefined>; exitCode?: number }
