const fs = require('fs');
const path = require('path');

// Copy to both dev and prod builds
const buildTargets = ['chrome-mv3-dev', 'chrome-mv3-prod'];

function copyRecursive(src, dest) {
    if (!fs.existsSync(src)) return;
    if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
    const entries = fs.readdirSync(src, { withFileTypes: true });
    for (let entry of entries) {
        const srcPath = path.join(src, entry.name);
        const destPathFull = path.join(dest, entry.name);
        if (entry.isDirectory()) {
            copyRecursive(srcPath, destPathFull);
        } else {
            // Only copy .html and .js files for offscreen, skip .ts
            if (entry.name.endsWith('.ts')) continue;
            fs.copyFileSync(srcPath, destPathFull);
        }
    }
}

for (const target of buildTargets) {
    const buildPath = path.join(__dirname, 'build', target);
    if (fs.existsSync(buildPath)) {
        const tabsSource = path.join(__dirname, 'tabs');
        const tabsDest = path.join(buildPath, 'tabs');
        copyRecursive(tabsSource, tabsDest);
        
        const offscreenSource = path.join(__dirname, 'offscreen');
        const offscreenDest = path.join(buildPath, 'offscreen');
        copyRecursive(offscreenSource, offscreenDest);
    }
}

console.log('? Tabs copied');
console.log('? Offscreen copied');
