/** The executable. The build adds the shebang line. */
import { run } from "./cli.js";

// A variable keeps TypeScript and bundlers from resolving the optional peer.
const playwright = "playwright";
process.exitCode = await run(process.argv.slice(2), () => import(playwright));
