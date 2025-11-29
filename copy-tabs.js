const fs = require('fs');
const path = require('path');

const sourcePath = path.join(__dirname, 'tabs');
const destPath = path.join(__dirname, 'build', 'chrome-mv3-dev', 'tabs');

function copyRecursive(src, dest) {
    if (!fs.existsSync(src)) {
        console.log('Source tabs folder not found:', src);
        return;
    }

    if (!fs.existsSync(dest)) {
        fs.mkdirSync(dest, { recursive: true });
    }

    const entries = fs.readdirSync(src, { withFileTypes: true });

    for (let entry of entries) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);

        if (entry.isDirectory()) {
            copyRecursive(srcPath, destPath);
        } else {
            fs.copyFileSync(srcPath, destPath);
        }
    }
}

copyRecursive(sourcePath, destPath);
console.log('✅ Tabs folder copied to build directory');
