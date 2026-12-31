/** The executable. The build adds the shebang line. */
import { loadPlaywright, run } from "./cli.js";

process.exitCode = await run(process.argv.slice(2), loadPlaywright);
