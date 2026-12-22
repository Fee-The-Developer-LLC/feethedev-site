/**
 * Lets a Node test load the site's own TypeScript: `@/` paths, extensionless
 * imports, JSON modules, and `server-only` as an empty module.
 *   import './support/site-modules.mjs'; then `await import('../lib/…')`.
 */
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'server-only') {
      return { url: 'data:text/javascript,', shortCircuit: true };
    }
    const local = specifier.startsWith('@/')
      ? new URL(specifier.slice(2), root)
      : /^\.\.?\//.test(specifier) &&
          !context.parentURL?.includes('node_modules')
        ? new URL(specifier, context.parentURL)
        : null;
    if (local) {
      for (const suffix of ['', '.ts', '/index.ts']) {
        const url = new URL(local.href + suffix);
        if (
          fs.statSync(fileURLToPath(url), { throwIfNoEntry: false })?.isFile()
        ) {
          return { url: url.href, shortCircuit: true };
        }
      }
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith('file:') && url.endsWith('.json')) {
      return {
        format: 'module',
        source: `export default ${fs.readFileSync(fileURLToPath(url), 'utf8')}`,
        shortCircuit: true,
      };
    }
    return next(url, context);
  },
});
