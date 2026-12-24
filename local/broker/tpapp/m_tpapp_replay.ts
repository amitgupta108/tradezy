import type { Quote } from '../../utils/types.js';
import { ReplaySocket } from '../clients/replaysocket.js';
import { BrokerMarketDataImpl } from '../common/m_broker_interface.js';
import { ResponseManager } from '../../api/response.js'
import { ConfigService } from '../../service/config/configservice.js';

export class TPMarketReplay extends BrokerMarketDataImpl {

    adapter!: ReplaySocket;
    respmanager!: ResponseManager;
    constructor(name: string) {
        super(name);
    }

    async addListeners(): Promise<boolean> {
        this.respmanager = ConfigService.getServiceByName('RESPONSEMANAGER') as ResponseManager;

        this.adapter = await ReplaySocket.getInstance() as any as ReplaySocket;
        this.adapter.addListener('quote', (q: Quote, appid: string) => {
            q['type'] = q.symbol.endsWith('FUT') ? 'FUT' : (q.symbol.endsWith('CE') || q.symbol.endsWith('PE')) ? 'OPT' : 'IDX';
            this.respmanager?.emit(appid, q);
        });

        // this.adapter.addListener('IDX', (q: Quote, appid: string) => this.onIndexQ(q, appid));
        // this.adapter.addListener('FUT', (q: Quote, appid: string) => this.onFutQ(q, appid));
        // this.adapter.addListener('OPT', (q: Quote, appid: string) => this.onOptQ(q, appid));

        return true;
    }

    setupSession(appid: string, startTime: number, speed: number = 1) {
        this.adapter.session(appid, startTime, speed);
    }

    onIndexQ(q: Quote, appid: string) {
        this.respmanager?.emit(appid, q);
    }

    onFutQ(q: Quote, appid: string) {
        this.respmanager?.emit(appid, q);
    }

    onOptQ(q: Quote, appid: string) {
        this.respmanager?.emit(appid, q);

    }

    subscribe(appid: string, symbols: string[], action: string, ...args: any[]): void {
        this.subscriptions.addRequests(appid, symbols);
        this.adapter.subscribe(symbols, action, appid, ...args);
    }

    subscribeIndices(appid: string, symbol: string): void {
        this.subscriptions.addRequests(appid, [symbol, 'VIX']);
        this.adapter.subscribe([symbol, 'VIX'], 'subs', appid);
    }

    standardize(q: any) {
        return { ...this.getScrip(q.symbol), ...q };
    }

    async tearDown(): Promise<any> {

    }
}