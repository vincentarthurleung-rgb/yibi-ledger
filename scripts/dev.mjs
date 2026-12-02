import {spawn} from 'node:child_process';
// Preview launchers may pass Vite's --strictPort; Wrangler already fails on port conflicts.
const args=process.argv.slice(2).filter(a=>a!=='--strictPort');
const child=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','dev',...args],{stdio:'inherit'});
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>child.kill(signal));
child.on('exit',code=>process.exit(code??1));
