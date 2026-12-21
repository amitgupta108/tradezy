import EventEmitter from "node:events";
import { Generic } from "../../../common/generic.js";

export class UserClock extends Generic {
    private clock?: NodeJS.Timeout;
    private startTime: number = 0;
    private currentTime: number = 0;
    private speed: number = 1;
    private status: string = 'stopped';
    es: EventEmitter;
    constructor(startTime: number) {
        super('CLOCK');
        this.es = new EventEmitter();
        this.currentTime = this.startTime = startTime;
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