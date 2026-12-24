import { EventEmitter } from "events";
import { ConfigService } from "../service/config/configservice.js";
import type { TProviderKey, TServiceKey } from "./types.js";


export class NetworkProxy extends EventEmitter {
    readyState: number = 0;
    name: string = 'SIMSOCKET';
    requestor: string;
    responder?: string;

    constructor(requestor: string) {
        super();
        this.requestor = requestor;
    }

    connect(serviceKey: TServiceKey) {
        const simulator = ConfigService.getServiceByName(serviceKey);
        return simulator.connect(this);
    }

    send(event: string, ...args: any[]) {
        this.emit(event, ...args);
    }

    close() {
        this.emit('close', {});
    }

    ping() {
        this.emit('ping', {});
    }
}