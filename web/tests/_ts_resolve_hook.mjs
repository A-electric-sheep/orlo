import fs from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const EXTENSIONS = [".ts", ".tsx", ".mts", ".js", ".mjs"];

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith("file:")
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const base = path.resolve(parentDir, specifier);
      for (const ext of EXTENSIONS) {
        const candidate = `${base}${ext}`;
        if (fs.existsSync(candidate)) {
          return nextResolve(pathToFileURL(candidate).href, context);
        }
      }
      for (const ext of EXTENSIONS) {
        const indexCandidate = path.join(base, `index${ext}`);
        if (fs.existsSync(indexCandidate)) {
          return nextResolve(pathToFileURL(indexCandidate).href, context);
        }
      }
    }
    return nextResolve(specifier, context);
  },
});
