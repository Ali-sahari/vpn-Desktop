'use strict';

const fs = require('fs');
const path = require('path');

// Keep only Arabic and English Chromium locales to keep the Windows installer well under 100 MB
const KEEP_LOCALES = new Set(['ar.pak', 'en-us.pak', 'en-gb.pak']);

exports.default = async function afterPack(context) {
  const localesDir = path.join(context.appOutDir, 'locales');
  if (!fs.existsSync(localesDir)) return;
  let removed = 0;
  let savedBytes = 0;
  for (const file of fs.readdirSync(localesDir)) {
    if (!KEEP_LOCALES.has(file.toLowerCase())) {
      const full = path.join(localesDir, file);
      try {
        const st = fs.statSync(full);
        if (st.isFile()) {
          savedBytes += st.size;
          fs.unlinkSync(full);
          removed++;
        }
      } catch {}
    }
  }
  console.log(`  • trimmed ${removed} unused locale .pak files (saved ${(savedBytes / 1048576).toFixed(1)} MB uncompressed)`);
};
