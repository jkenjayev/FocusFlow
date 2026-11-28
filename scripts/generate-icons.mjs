// Generates the app icon and the menu bar (template) icon as PNGs with no dependencies.
import { appIcon, trayIcon } from './icon-lib.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'out');
mkdirSync(out, { recursive: true });
mkdirSync(join(here, '..', 'src-tauri', 'icons'), { recursive: true });

writeFileSync(join(out, 'app-icon.png'), appIcon(1024));
writeFileSync(join(here, '..', 'src-tauri', 'icons', 'tray.png'), trayIcon(44));
console.log('icons generated');
