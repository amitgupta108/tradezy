import { QuoteStreamingSocket } from "./adapter.js";
import type { AuthData, Quote } from "../../utils/types.js";
import { NetworkProxy } from "../../utils/networkproxy.js";
import { ConfigService } from "../../service/config/configservice.js";

export class ReplaySocket extends QuoteStreamingSocket {
    requestedSymbols: Map<string, string> = new Map();
    appid?: string;
    constructor() {
        super('REPLAYSOCKET', 'TPAPP');
    }

    async onAuthData(authData: AuthData) {
        this.authData = authData;
        this.ws = new NetworkProxy(this.name);
        this.isConnected = this.ws.connect('HISTORYSIMULATOR');
        this.log(`status: [${this.provider}-${this.isConnected}]`);
        return Promise.resolve(this.isConnected);
    }

    async init(): Promise<void> {
        super.init();
        this.ws?.addListener('open', (isConnected: boolean) => {
            this.isConnected = isConnected;
            this.onOpen();
        });

        this.ws?.addListener('quote', (data: Quote, appid: string) => {
            this.handleMessage(data, appid);
        });
    }

    session(appid: string, startTime: number, speed: number) {
        this.appid = appid;
        this.ws?.send('session', { appid: appid, action: 'setup', simStartTime: startTime, speed: speed });
    }

    subscribe(symbols: string[], type: string, action: string, ...args: any[]) {
        this.ws?.send('subscription', { appid: this.appid!, action: action, symbols: symbols });
    }

    onOpen(): void {
        this.log('Replay socket connected');
    }

    getSubsRequest(symbol: string): string | undefined {
        return symbol;
    }

    onClose(event: any) {
        this.log('close', JSON.stringify({ error: event.reason, code: event.code }));
    }

    handleMessage(q: Quote, appid: string): void {
        const type = q.symbol.endsWith('FUT') ? 'FUT' : (q.symbol.endsWith('CE') || q.symbol.endsWith('PE')) ? 'OPT' : 'IDX';
        this.eventer.emit(type, q, appid);
    }
}
