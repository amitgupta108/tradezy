import EventEmitter from "node:events";
import { Generic } from "../../../common/generic.js";
import type { ISTSecond } from "../../utils/types.js";

export class UserClock extends Generic {
    private clock?: NodeJS.Timeout;
    private startTime: ISTSecond = 1785542400; // 01-08-2026 - seconds
    private currentTime: ISTSecond = 1785542400; // 01-08-2026 - seconds
    private speed: number = 1;
    private status: string = 'stopped';
    es: EventEmitter;

    constructor(startTime: ISTSecond) {
        super('CLOCK');
        this.es = new EventEmitter();

        this.currentTime = this.startTime = Math.round(startTime);
    }

    start() {
        if (this.status === 'running')
            return;
        this.status = 'running';
        this.clock = setInterval(() => {
            this.es.emit('tick', ++this.currentTime)
        }, 1000 / this.speed).unref();
    }

    stop() {
        if (this.status !== 'running')
            return;
        this.status = 'stopped';
        if (this.clock) {
            clearInterval(this.clock);
            this.clock = undefined;
        }
    }

    changeSpeed(speed: number) {
        this.speed = speed;
        this.stop();
        this.start();
    }

    reset() {
        this.currentTime = this.startTime;
    }
}