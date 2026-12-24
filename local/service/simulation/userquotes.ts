import { Generic } from '../../../common/generic.js';
import { NetworkProxy } from '../../utils/networkproxy.js';
import { BreezeAdapter } from '../../broker/clients/breezeadapter.js';
import { UserClock } from './userclock.js';
import type { MessageObject } from './historysim.js';
import type { ISTMilliSec, ISTSecond, Quote } from '../../utils/types.js';

export class UserQuotes extends Generic {
    appid: string;
    symbols: string[] = [];
    qCollection? = new Map<string, { status: string, currentIdx: number, quotes: Quote[] }>();
    adapter?: BreezeAdapter;
    client: NetworkProxy;
    clock?: UserClock;

    constructor(appid: string, client: NetworkProxy) {
        super('USERQUOTES_' + appid);
        this.appid = appid;
        this.client = client;
        this.setupListeners();
    }

    async init(startTime: ISTSecond) {
        this.adapter = await BreezeAdapter.getInstance() as any as BreezeAdapter;
        this.clock = new UserClock(startTime);
        this.clock.es.addListener('tick', (time: ISTSecond) => {
            this.processTick(time);
        });
    }

    setupListeners() {
        this.client.addListener('subscription', (msg: MessageObject) => {
            if (msg.appid === this.appid)
                this.subscribe(msg.symbols!, msg.action!);
        });

        this.client.addListener('speed', (msg: MessageObject) => {
            if (msg.appid === this.appid)
                this.changeSpeed(msg);
        });
    }

    changeSpeed(msg: MessageObject): void {
        this.clock!.changeSpeed(msg.speed!);
    }

    subscribe(symbols: string[], action: string) {
        if (action === 'subs') {
            this.addRequests(symbols);
        } else {
            this.removeRequests(symbols);
        }

        if (this.symbols.length > 0)
            this.clock?.start()
        else
            this.clock?.stop()
    }

    addRequests(symbols: string[]) {
        this.symbols.push(...symbols);
        this.symbols = [...new Set(this.symbols)];
        for (const s of symbols) {
            if (!this.qCollection!.has(s))
                this.qCollection!.set(s, { status: 'new', currentIdx: 0, quotes: new Array<Quote>() });
        }
    }

    removeRequests(symbols: string[]): void {
        this.symbols = this.symbols?.filter(s => !symbols.includes(s));
    }

    private processTick(time: ISTSecond) {
        for (const symbol of this.symbols) {
            const q = this.q(symbol, time);
            if (q !== undefined)
                this.client.send('quote', q, this.appid);
        }
    }

    private q(symbol: string, time: ISTSecond): Quote | undefined {
        const reloadthreshold = 80;
        const qs = this.qCollection!.get(symbol);
        if (qs!.status !== 'load requested' && qs!.quotes.length - qs!.currentIdx < reloadthreshold) {
            qs!.status = 'load requested';
            this.loadQuotes(symbol, time);
        }
        for (let i = qs!.currentIdx; i < qs!.quotes.length; i++) {
            if (qs!.quotes[i].ltt === time) {
                qs!.currentIdx = i + 1;
                return qs!.quotes[i];
            }
        }
        return undefined;
    }

    private loadQuotes(symbol: string, time: ISTSecond): void {
        this.adapter!.getHistory(symbol, time, this.nextTime(time), '1second')
            .then((response: any) => {
                if (response.Error === null)
                    this.processResults(symbol, response.Success as any[]);
                else
                    this.log('load failed for: ' + symbol + ' ' + response.Error);
            }).catch((error: any) => {
                this.log('Error loading quotes for: ' + symbol + ' ' + error);
            });
    }

    private processResults(symbol: string, qs: any[]) {
        const quotes = qs.map((q: any) => {
            return { symbol: symbol, ltp: q.close, ltt: this.parseDate(q.datetime) - (5.5 * 60 * 60) } as Quote;
        });
        const qData = this.qCollection!.get(symbol) as any;
        qData.status = 'load completed';
        qData.quotes.push(...quotes);
    }

    private nextTime(time: ISTSecond): ISTSecond {
        const ISTtoday = new Date(time * 1000);
        if (!(ISTtoday.getHours() >= 15 && ISTtoday.getMinutes() > 35))
            return time + (16 * 60);
        else if (ISTtoday.getDay() !== 5)
            return time + ((17 * 60) + 35) * 60;
        else
            return time + ((2 * 24 * 60) + (17 * 60 + 35)) * 60;
    }

    // Example input: "2026-11-21 08:38:15"
    private parseDate(str: string): ISTSecond {
        const year = (str.charCodeAt(0) - 48) * 1000 +
            (str.charCodeAt(1) - 48) * 100 +
            (str.charCodeAt(2) - 48) * 10 +
            (str.charCodeAt(3) - 48);
        const month = (str.charCodeAt(5) - 48) * 10 + (str.charCodeAt(6) - 48) - 1; // 0-indexed
        const day = (str.charCodeAt(8) - 48) * 10 + (str.charCodeAt(9) - 48);
        const hour = (str.charCodeAt(11) - 48) * 10 + (str.charCodeAt(12) - 48);
        const min = (str.charCodeAt(14) - 48) * 10 + (str.charCodeAt(15) - 48);
        const sec = (str.charCodeAt(17) - 48) * 10 + (str.charCodeAt(18) - 48);

        // Returns a raw epoch timestamp (number)
        return Date.UTC(year, month, day, hour, min, sec) / 1000;
    }
}