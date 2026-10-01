import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath, URL } from 'node:url';
import { dirname, join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const gradle = await readFile(join(root, 'apps/client/android/app/build.gradle'), 'utf8');
const version = gradle.match(/versionName\s+"([\d.]+)"/)?.[1];
if (!version) throw new Error('Could not read the Android versionName.');
const source = join(root, 'apps/client/android/app/build/outputs/apk/debug/app-debug.apk');
const apk = await readFile(source);
const digest = createHash('sha256').update(apk).digest('hex');
for (const name of [`AbsoluteNotes-${version}-debug.apk`, 'AbsoluteNotes-debug.apk']) {
  const target = join(root, 'artifacts', name);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(source, target);
  await writeFile(`${target}.sha256`, `${digest}  ${name}\n`);
  console.log(`APK: ${target}`);
}
