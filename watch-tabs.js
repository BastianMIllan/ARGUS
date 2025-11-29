const chokidar = require('chokidar');
const { exec } = require('child_process');
const path = require('path');

const tabsPath = path.join(__dirname, 'tabs');

console.log('👀 Watching tabs folder for changes...');

const watcher = chokidar.watch(tabsPath, {
    persistent: true,
    ignoreInitial: false
});

watcher.on('all', (event, filePath) => {
    console.log(📝 File changed: );
    exec('node copy-tabs.js', (error, stdout, stderr) => {
        if (error) {
            console.error('Copy error:', error);
            return;
        }
        if (stdout) console.log(stdout);
    });
});
