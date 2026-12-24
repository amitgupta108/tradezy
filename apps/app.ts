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


    catchAsync(handler: Function, eventName: string) {
        return (...args: any[]) => {
            const rv = handler(...args);
            if (rv instanceof Promise)
                rv.then((response: any) => this.log(eventName + ' ' + (response?.status ?? response)))
                    .catch((error: any) => this.error(eventName + ' ' + error.stack));
            else
                this.log(eventName + ' ' + rv);
        };
    };
}