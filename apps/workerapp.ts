import { App } from "./app.js";
import { SubProcessLauncher } from '../servers/process.js';
import { MessagePort } from 'worker_threads';
import apps_config from '../../data/apps_config.json' with { type: 'json' };

export class ProcessApp extends App {
    private processes: any[] = [];
    private processList: Map<string, SubProcessLauncher> = new Map();

    constructor(name: string) {
        super(name);
        this.processes = apps_config.workerapp.processes;
    }

    async init() {
        for (const p of this.processes) {
            if (p.launch) {
                const launcher = new SubProcessLauncher(p.name, p.launchdir!);
                this.processList.set(p.name, launcher);

                launcher.process?.on('connection', (id: string, port: MessagePort) => {
                    this.connect(port as MessagePort, id);
                })
                await launcher.init();
            }
        }
    }

    async startServices() {
    }

    connect(port: MessagePort, id: string) {

        this.registerhandlers(port, id);
    }

    registerhandlers(port: MessagePort, id: string): void {

    }

    send(s: MessagePort, type: string, data: any): void {
        s.postMessage({ type, data });
    }

    async tearDown() {

    }
}
