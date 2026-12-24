import { Logger } from '../../common/logger.js';
import { parentPort, threadName } from "node:worker_threads";
import path from "path";
import { Launcher } from '../../common/launcher.js';

process.on('uncaughtException', (error: Error) => {
    Logger.error('FATAL: Uncaught Exception ' + error.stack);
});

process.on('unhandledRejection', (error: Error) => {
    Logger.error('Unhandled promise, reason ' + error.stack);
});

const appspath = path.join(process.env.PROJECT_ROOT!, process.env.PROJECT_DIR!, process.env.DIST_DIR!, process.env.APPS_DIR!)
/*
async function startServers() {

    parentPort!.on('message', (message: any) => {
        if (message.type === 'connection') {
        }
    });

    if (process.env.SERVERAPP === 'Y') {
        const { ServerApp } = await import(`${appspath}/serverapp.js`);
        await (new ServerApp(`${threadName}_SERVERAPP`) as any).init();
    }
}

await startServers();
*/
const active = {
    webhttp: process.env.WEBHTTP === 'Y',
    webhttps: process.env.WEBHTTPS === 'Y',
    serverapp: process.env.SERVERAPP === 'Y',
    subprocess: process.env.SUBPROCESSES === 'Y'
};
Launcher.launch(active)
    .then((count: number) => Logger.log('applications launched successfully ' + count))
    .catch(err => Logger.error('Failed to launch apps ' + err));