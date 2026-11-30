import { register } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const projectRoot = process.cwd();

const loaderCode = `
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const srcRoot = ${JSON.stringify(path.join(projectRoot, 'src'))};

function resolveFile(candidate) {
  const exts = ['', '.ts', '.tsx', '.js', '.mjs'];
  for (const ext of exts) {
    const full = candidate + ext;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return pathToFileURL(full).href;
    }
  }
  const indexExts = ['/index.ts', '/index.tsx', '/index.js'];
  for (const ext of indexExts) {
    const full = candidate + ext;
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return pathToFileURL(full).href;
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const resolved = resolveFile(path.join(srcRoot, specifier.slice(2)));
    if (resolved) return { url: resolved, shortCircuit: true };
  }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file://')) {
    const parentDir = path.dirname(new URL(context.parentURL).pathname);
    const resolved = resolveFile(path.resolve(parentDir, specifier));
    if (resolved) return { url: resolved, shortCircuit: true };
  }
  if (specifier === 'next/server') {
    return nextResolve('next/server.js', context);
  }
  return nextResolve(specifier, context);
}
`;

register(`data:text/javascript;base64,${Buffer.from(loaderCode).toString('base64')}`, pathToFileURL('./'));
