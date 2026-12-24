import { Logger } from "./logger.js";
export abstract class Generic {

    private logEnabled: boolean;
    protected name: string;

    constructor(name: string) {
        this.name = name;
        this.logEnabled = true;
    }

    static log(...args: any[]) {
        Logger.log(`[${this.name}]`, ...args);
    }

    static error(...args: any[]) {
        Logger.error(`[${this.name}]`, ...args);
    }

    log(...args: any[]) {
        if (this.logEnabled) {
            Logger.log(`[${this.name}]`, ...args);
        }
    }

    error(...args: any[]) {
        if (this.logEnabled) {
            Logger.error(`[${this.name}]`, ...args);
        }
    }
}