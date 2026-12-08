/*import { KotakAdapter } from "../clients/KotakAdapter.js";
import { BrokerMarketDataImpl } from "../common/m_broker_interface.js";
import { ConfigService } from '../../service/config/configservice.mjs'
import { KMDClient } from "../clients/kmdadapter.js";
import { ResponseManager } from '../../api/response.js';
import { ScripStore } from "../../service/scripstore.js";

export abstract class KotakData extends BrokerMarketDataImpl {
    scripstore?: ScripStore;
    datalink?: KotakAdapter;
    respmanager?: ResponseManager;

    constructor(name: string) {
        super(name);
    }

    abstract adapter: KMDClient
    async addListeners(): Promise<any> {
        this.respmanager = ConfigService.getServiceByName('RESPONSEMANAGER') as ResponseManager;
        this.scripstore = ConfigService.getServiceByName('SCRIPSTORE') as ScripStore;

        this.adapter.addListener('IDX', (q) => this.onIndexQ(q));
        this.adapter.addListener('FUT', (q) => this.onFutQ(q));
        this.adapter.addListener('OPT', (q) => this.onOptQ(q));

        this.datalink = await KotakAdapter.getInstance() as any as KotakAdapter;
        return true;
    }

    requestSubscription(list: { key: string, symbol: string }[], t: string) {
        this.adapter.addSubscription(list);
    }

    subsAction(appid: string, symbols: string[], action: string) {
        this.adapter.subsAction(symbols, action)
    }

    history(symbol: string, startDate: string, endDate: string) {
        const request = { neosymbol: this.getKotakSymbol(symbol), fromdate: startDate, todate: endDate, interval: '5min' };
        return this.datalink!.get('history', request);
    }

    async getQuote(symbols: string[]): Promise<number[] | undefined> {
        let urlstring = '';
        for (const s of symbols) {
            const scrip = this.scripstore!.findScripByRefKey(s) as any;
            urlstring += scrip!.exchangeSegment + '|' + scrip!.token + '/';
        }
        const response = await this.datalink!.get('quotes', undefined, urlstring + 'ltp');
        if (response.ok) {
            const qs = await response.json();
            return qs;
        }
    }

    onSnapshot(snapshot: any) {
        this.respmanager?.groupEmit(this.view_mode!, snapshot);
    }

    onIndexQ(q: any) {
        this.respmanager?.groupEmit(this.view_mode!, q);
    }

    onFutQ(q: any) {
        this.respmanager?.groupEmit(this.view_mode!, q);
    }

    onOptQ(q: any) {
        this.respmanager?.groupEmit(this.view_mode!, q);

    }

    private getKotakSymbol(symbol: string): string {
        const store = ConfigService.getServiceByName('SCRIPSTORE');

        if (['NIFTY', 'VIX'].includes(symbol)) {
            return symbol === 'NIFTY' ? 'nse_cm|Nifty 50' : symbol === 'VIX' ? 'nse_cm|INDIA VIX' : '';
        }
        else {
            const scrip = store.findScripByRefKey(symbol);
            return scrip.exchangeSegment + '|' + scrip.token;
        }
    }
}*/