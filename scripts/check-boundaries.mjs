import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
const rules = {
  'packages/domain/src': [],
  'packages/client-core/src': ['@absolute/domain'],
  'packages/contracts/src': ['@absolute/domain', 'zod'],
};
async function check(directory, allowed) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await check(file, allowed);
    else if (file.endsWith('.ts') && !file.endsWith('.test.ts')) {
      const content = await readFile(file, 'utf8');
      for (const match of content.matchAll(/(?:from\s*|import\s*\()\s*['"]([^'"]+)['"]/g)) {
        const dependency = match[1];
        if (dependency.startsWith('.')) {
          if (
            !path
              .resolve(path.dirname(file), dependency)
              .startsWith(path.resolve(directory.split('/src')[0], 'src') + path.sep)
          )
            throw new Error(`${file}: import escapes its package: ${dependency}`);
        } else if (!allowed.includes(dependency))
          throw new Error(`${file}: forbidden dependency ${dependency}`);
      }
    }
  }
}
for (const [directory, allowed] of Object.entries(rules)) await check(directory, allowed);
console.log('Core dependency boundaries passed.');
