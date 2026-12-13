// Tideledger entry hand-in (Node 22, standard library only).
//
// The game itself is the static site under game/ — open game/index.html in a
// desktop browser (or run `node serve.ts`) and it plays offline: aim and
// charge a cast into the shallows, reed bed or deep channel, strike on the
// bobber's dip, then reel against a surging fish without snapping the line.
// Every catch is weighed, priced and written into the ledger; coins upgrade
// rod, line and bait across dawn-to-dusk days. This program hands the entry
// in: it copies game/ and screenshots/ beside this file into the output
// directory and writes dossier.json there with the vendored make.fun library,
// so the judge reads exactly the sources and screenshots that ship.
//
// Local check (MAKEFUN_OUTPUT_DIR stands in for /output outside the grader):
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

if (!existsSync(join(here, 'game', 'index.html'))) {
  console.error('Tideledger: game/index.html is missing beside main.ts; nothing to hand in');
  process.exit(1);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
} else {
  console.error('Tideledger: warning, no screenshots/ beside main.ts; the dossier will carry none');
}

// The scorer's caps for this bounty: at most 4 screenshots of 256 KiB each,
// at most 993 entries under game/ totalling 48 MiB, paths up to 1000 bytes,
// and 160 KiB of source text in the dossier.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const parsed = JSON.parse(Buffer.from(dossier).toString('utf8')) as { text?: string; images?: unknown[] };
  const textBytes = Buffer.byteLength(parsed.text ?? '', 'utf8');
  console.log(`Tideledger: dossier.json written (${textBytes} text bytes, ${(parsed.images ?? []).length} screenshots)`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`Tideledger: dossier refused (${err.limit ?? 'input'}): ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
