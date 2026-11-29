// Nowa wersja wtyczki: podbija numer w manifeście, robi commit i tag, który uruchamia publikację.
// Użycie: node scripts/wersja.mjs portalador 0.11.1        (potem: git push && git push --tags)
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const [name, version] = process.argv.slice(2);
if (!name || !/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('Użycie: node scripts/wersja.mjs <portalador|wieczystador> <X.Y.Z>');
  process.exit(1);
}
const file = `extensions/${name}/manifest.json`;
const m = JSON.parse(readFileSync(file, 'utf8'));
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
if (cmp(version, m.version) <= 0) {
  console.error(`Wersja ${version} musi być wyższa niż ${m.version}.`);
  process.exit(1);
}
m.version = version;
writeFileSync(file, JSON.stringify(m, null, 2) + '\n');
const git = (...a) => execFileSync('git', a, { stdio: 'inherit' });
git('add', file);
git('commit', '-q', '-m', `${name} ${version}`);
git('tag', `${name}-v${version}`);
console.log(`Tag ${name}-v${version}. Wypchnij: git push && git push --tags`);
