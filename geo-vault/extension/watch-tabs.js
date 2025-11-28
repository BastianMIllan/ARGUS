const chokidar = require('chokidar');
const { exec } = require('child_process');
const path = require('path');

const tabsPath = path.join(__dirname, 'tabs');
let copying = false;

console.log('?? Watching tabs folder...');

const watcher = chokidar.watch(tabsPath, {
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 50 }
});

watcher.on('all', (event, filePath) => {
    if (copying) return;
    copying = true;
    console.log('?? Change detected, copying...');
    exec('node copy-tabs.js', (error) => {
        copying = false;
        if (error) console.error('Copy error:', error);
    });
});
