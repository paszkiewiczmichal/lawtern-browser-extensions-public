// Składa wtyczki do dist/<przeglądarka>/<wtyczka>/: kod wtyczki + wspólny katalog shared/.
// Chrome i Edge dostają ten sam pakiet (MV3, service worker). Firefox dostaje manifest
// ze stroną tła zamiast service workera.
// Safari: pakiet chrome przerabia się na Macu przez `xcrun safari-web-extension-converter`.
//
// Użycie: node scripts/build.mjs [--zip] [portalador|wieczystador ...]
import { cpSync, rmSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const zip = args.includes('--zip');
const all = readdirSync(join(root, 'extensions'));
const names = args.filter((a) => !a.startsWith('--')).length ? args.filter((a) => !a.startsWith('--')) : all;

// Skrypty strony tła w Firefoksie (w Chrome ładuje je background.js przez importScripts).
const FIREFOX_BACKGROUND = {
  portalador: ['background.js'],
  wieczystador: ['background.js'],
};
const GECKO_ID = (name) => `el-${name}@lawtern.com`;

function firefoxManifest(name, m) {
  const out = { ...m };
  out.background = { scripts: FIREFOX_BACKGROUND[name] };
  out.permissions = (m.permissions || []).filter((p) => p !== 'offscreen');
  delete out.minimum_chrome_version;
  out.browser_specific_settings = {
    gecko: {
      id: GECKO_ID(name),
      strict_min_version: '128.0',
      data_collection_permissions: { required: ['none'] },
    },
  };
  return out;
}

for (const name of names) {
  const manifest = JSON.parse(readFileSync(join(root, 'extensions', name, 'manifest.json'), 'utf8'));
  // Limity katalogów (Chrome Web Store odrzuca paczkę po przekroczeniu). Teksty w _locales/<default_locale>.
  const msg = (v) => {
    const k = /^__MSG_(\w+)__$/.exec(v)?.[1];
    if (!k) return v;
    const all = JSON.parse(readFileSync(join(root, 'extensions', name, '_locales', manifest.default_locale, 'messages.json'), 'utf8'));
    return all[k].message;
  };
  const opis = msg(manifest.description);
  if ([...opis].length > 132) throw new Error(`${name}: description ma ${[...opis].length} znaków, limit 132.`);
  if ([...msg(manifest.name)].length > 75) throw new Error(`${name}: name ma ponad 75 znaków.`);
  for (const browser of ['chrome', 'firefox']) {
    const out = join(root, 'dist', browser, name);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    cpSync(join(root, 'extensions', name), out, { recursive: true });
    cpSync(join(root, 'shared'), join(out, 'shared'), { recursive: true });
    if (browser === 'firefox') {
      writeFileSync(join(out, 'manifest.json'), JSON.stringify(firefoxManifest(name, manifest), null, 2) + '\n');
      rmSync(join(out, 'offscreen.html'), { force: true });
      rmSync(join(out, 'offscreen.js'), { force: true });
    }
    console.log(`dist/${browser}/${name}`);
    if (zip) {
      const file = join(root, 'dist', `${name}-${manifest.version}-${browser}.zip`);
      rmSync(file, { force: true });
      execFileSync('zip', ['-q', '-r', '-X', file, '.'], { cwd: out });
      console.log(`  ${file}`);
    }
  }
}
