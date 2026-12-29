/** What Node gives every program and a web view does not: set before the vault code is loaded. */
import { Buffer } from 'buffer';

const g = globalThis as unknown as { Buffer?: unknown; process?: unknown };
g.Buffer ??= Buffer;
g.process ??= { env: {}, pid: 1, platform: 'android', versions: {}, cwd: () => '/' };
