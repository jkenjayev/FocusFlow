// Android launcher icons from the same artwork as the desktop icon.
//  - legacy square + round icons (Android 7 and below, and some launchers): ring on the gradient
//  - adaptive icon (Android 8+): gradient background layer + ring foreground layer, so it looks
//    right in whatever shape the launcher uses
import { mkdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appIcon, glyph } from './icon-lib.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const res = join(here, '..', 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'res');
if (!existsSync(join(res, '..'))) throw new Error('Run `npx tauri android init` first');

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [name, scale] of Object.entries(DENSITIES)) {
  const dir = join(res, `mipmap-${name}`);
  mkdirSync(dir, { recursive: true });
  // 48 dp legacy icon: the squircle fills the cell; round icon: the circle fills it.
  writeFileSync(join(dir, 'ic_launcher.png'), appIcon(Math.round(48 * scale), 0.98));
  writeFileSync(join(dir, 'ic_launcher_round.png'), appIcon(Math.round(48 * scale), 0.98, true));
  // 108 dp adaptive foreground: only the ring, inside the 66 dp safe zone.
  writeFileSync(join(dir, 'ic_launcher_foreground.png'), glyph(Math.round(108 * scale), 0.9));
}

// The template's default vector layers would shadow ours.
rmSync(join(res, 'drawable-v24', 'ic_launcher_foreground.xml'), { force: true });

mkdirSync(join(res, 'drawable'), { recursive: true });
writeFileSync(
  join(res, 'drawable', 'ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<!-- Same indigo -> violet -> coral diagonal gradient as the desktop icon. -->
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient
        android:angle="315"
        android:startColor="#4F46E5"
        android:centerColor="#8B5CF6"
        android:endColor="#FF7A6E"
        android:type="linear" />
</shape>
`,
);

mkdirSync(join(res, 'mipmap-anydpi-v26'), { recursive: true });
const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
</adaptive-icon>
`;
writeFileSync(join(res, 'mipmap-anydpi-v26', 'ic_launcher.xml'), adaptive);
writeFileSync(join(res, 'mipmap-anydpi-v26', 'ic_launcher_round.xml'), adaptive);
console.log('android icons generated in', res);
