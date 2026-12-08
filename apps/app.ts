import { SystemService } from "../common/service.js";
import { Socket, WebSocket, MessagePort } from "../common/import.js";
import apps_config from '../../data/apps_config.json' with { type: 'json' };
import { EXCHANGES, FUT_EXPIRIES } from "../local/utils/constants.js";

const { webapp, workerapp } = apps_config;

export abstract class App extends SystemService {
    constructor(name: string) {
        super(name);
    }

    abstract init(...args: any[]): Promise<any>;
    abstract connect(s: Socket | WebSocket | MessagePort, id?: string): void;
    abstract send(s: Socket | WebSocket | MessagePort, type: string, data: any): void;

    getConfig(): any {
        return ["WEBHTTP", "WEBHTTPS"].includes(this.name) ? webapp : workerapp;
    }

    catchAsync(requestName: string, fn: (...args: any[]) => Promise<any>) {
        return async (...args: any[]) => {
            try {
                return await fn.apply(this, args)
                    .catch((err: any) => this.error(requestName, err));
            } catch (err: any) {
                this.error(requestName, err);
            }
        }
    };
}