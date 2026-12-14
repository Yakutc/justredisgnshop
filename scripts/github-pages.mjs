// Public storefront only. Authenticated requests and detail pages stay on Pages Functions.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
const out = new URL('../dist/github/', import.meta.url);
const src = new URL('../public/', import.meta.url);
const api = 'https://justredisgnshop.pages.dev';
await mkdir(new URL('workbench/', out), { recursive: true });
for (const path of ['media','fonts','shared.mjs','winter.mjs','shop.mjs','style.css','winter.css']) {
  await cp(new URL(path, src), new URL(path, out), { recursive: true });
}
const html = (await readFile(new URL('index.html', src), 'utf8'))
  .replaceAll('href="/','href="./').replaceAll('src="/','src="./')
  .replace('<head>', '<head>\n  <meta name="robots" content="noindex">\n  <meta name="store-api" content="' + api + '">');
const css = (await readFile(new URL('storefront.css', src), 'utf8')).replaceAll("url('/fonts/", "url('./fonts/");
await writeFile(new URL('index.html', out), html);
await writeFile(new URL('storefront.css', out), css);
await writeFile(new URL('.nojekyll', out), '');
await writeFile(new URL('workbench/index.html', out),
  '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=' +
  api+'/workbench"><title>Вход в админку</title><a href="'+api+'/workbench">Вход в админку</a></html>');
