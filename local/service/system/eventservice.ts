import EventEmitter from 'events';
import { SystemService } from '../../../common/service.js';
type eventType = 'interval' | 'timeout' | 'immediate';

export interface IEvent {
    active: boolean;
    ref: NodeJS.Timeout | undefined;
    type: eventType;
    timeInMinutes?: number;
}

export class EventService extends SystemService {

    eventer: EventEmitter = new EventEmitter();
    eventargs: Map<string, any> = new Map();
    eod: Date = new Date();
    eos: Date = new Date();
    events: {
        OC_UNSUB: IEvent;
        ENDOFDAY: IEvent;
        ENDOFSESSION: IEvent;
        TEARDOWN: IEvent;
    };

    constructor(name: string) {
        super(name);
        this.eod.setHours(23, 59, 59);
        this.eos.setHours(15, 45, 0);
        this.events = {
            'OC_UNSUB': { active: true, ref: undefined, type: 'interval', timeInMinutes: 10 }, //minutes
            'ENDOFDAY': { active: true, ref: undefined, type: 'timeout', timeInMinutes: (this.eod.getTime() - Date.now()) / 60000 },
            'ENDOFSESSION': { active: true, ref: undefined, type: 'timeout', timeInMinutes: (this.eos.getTime() - Date.now()) / 60000 },
            'TEARDOWN': { active: true, ref: undefined, type: 'immediate' },
        };
        this.log(this.eod.toLocaleString());
    }

    async init() {
        for (const [name, event] of Object.entries(this.events)) {
            if (event.active) {
                const type = event.type;
                if (type === 'interval')
                    this.setupIntervalEvent(name);
                else if (type === 'timeout')
                    this.setupTimeoutEvent(name);
            }
        }
        return true;
    }

    addListener(event: string, fn: any) {
        this.eventer.addListener(event, fn);
    }

    emit(event: string, ...args: any[]) {
        this.eventer.emit(event, ...args);
    }

    private setupIntervalEvent(name: string, arg?: any) {
        if (arg)
            this.eventargs.set(name, arg);

        this.events[name].ref = setInterval(() => {
            this.eventer.emit(name, this.eventargs.get(name));
        }, this.events[name].timeInMinutes * 60 * 1000);
    }

    private setupTimeoutEvent(name: string, arg?: any) {
        if (arg)
            this.eventargs.set(name, arg);

        if (this.events[name].timeInMinutes > 0) {
            this.events[name].ref = setTimeout(() => {
                this.log(`setTimeoutEvent ${name}`);
                this.eventer.emit(name, this.eventargs.get(name));
            }, this.events[name].timeInMinutes * 60 * 1000);
        }
    }

    private setupImmediateEvent(name: string, arg?: any) {
        if (arg)
            this.eventargs.set(name, arg);

        this.events[name].ref = setImmediate(() => {
            this.log(`setImmediateEvent ${name}`);
            this.eventer.emit(name, this.eventargs.get(name));
        });
    }

    clearEvent(name: string) {
        if (this.events[name].ref) {
            clearTimeout(this.events[name].ref);
            this.events[name].ref = undefined;
        }
    }

    activateEvent(name: string) {
        this.events[name].active = true;
    }

    triggerImmediate(name: string, arg?: any) {
        this.eventargs.set(name, arg);
        if (this.events[name].active && this.events[name].type === 'immediate') {
            this.log(`triggerImmediate ${name}`);
            this.eventer.emit(name, this.eventargs.get(name));
        }
    }

    createEvent(name: string, event: IEvent) {
        this.events[name] = event;
        if (event.type === 'interval') {
            if (event.active)
                this.setupIntervalEvent(name);
        }
        else if (event.type === 'timeout') {
            if (event.active)
                this.setupTimeoutEvent(name);
        }
        else if (event.type === 'immediate') {
            if (event.active)
                this.setupImmediateEvent(name);

        }
    }

    async tearDown(): Promise<any> {
        return true;
    }
}
