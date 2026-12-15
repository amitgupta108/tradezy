import { Logger } from './common/logger.js';
import { Launcher } from './common/launcher.js';

process.on('uncaughtException', (error: any) => {
    Logger.error('FATAL: Uncaught Exception ' + error.stack);
});

process.on('unhandledRejection', (error: any) => {
    Logger.error('Unhandled promise, reason ' + error.stack);
});

process.on("SIGTERM", () => Launcher.shutdown("SIGTERM"));
process.on("SIGINT", () => Launcher.shutdown("SIGINT"));

const active = {
    webhttp: process.env.WEBHTTP === 'Y',
    webhttps: process.env.WEBHTTPS === 'Y',
    serverapp: process.env.SERVERAPP === 'Y',
    subprocess: process.env.SUBPROCESSES === 'Y'
};
try {
    Launcher.launch(active)
        .then((count: number) => Logger.log('applications launched successfully ' + count))
        .catch((err: any) => Logger.error('Failed to launch apps ' + err.stack));
} catch (e: any) {
    Logger.error("Uncaught Exception " + e.stack);
}