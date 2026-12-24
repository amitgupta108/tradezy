import { ConfigService } from '../../service/config/configservice.js';
import { KMDClient } from '../clients/kmdsocket.js';
import { BrokerMarketDataImpl } from '../common/m_broker_interface.js';
import { ScripStore } from '../../service/scripstore.js';
import { ResponseManager } from '../../api/response.js';
import type { Configurations } from '../../service/config/configurations.js';
import { KotakAdapter } from '../clients/kotakadapter.js';
import type { Quote } from '../../utils/types.js';
import type { QuoteStreamingSocket } from '../clients/adapter.js';

export class KotakMarketDataLive extends BrokerMarketDataImpl {
    scripstore?: ScripStore;
    datalink?: KotakAdapter;
    respmanager?: ResponseManager;
    adapter!: QuoteStreamingSocket;

    constructor(name: string) {
        super(name);
    }

    async addListeners(): Promise<any> {
        if (!this.initialized) {
            this.respmanager = ConfigService.getServiceByName('RESPONSEMANAGER') as ResponseManager;
            this.scripstore = ConfigService.getServiceByName('SCRIPSTORE') as ScripStore;

            this.adapter = await KMDClient.getInstance() as any as QuoteStreamingSocket;
            this.adapter.addListener('snapshot', (q: Quote) => this.onSnapshot(q));

            this.adapter.addListener('IDX', (q: Quote) => this.onIndexQ(q));
            this.adapter.addListener('FUT', (q: Quote) => this.onFutQ(q));
            this.adapter.addListener('OPT', (q: Quote) => this.onOptQ(q));

            this.datalink = await KotakAdapter.getInstance() as any as KotakAdapter;
            this.initialized = true;
        }
        return this.initialized;
    }

    start(stockCodes: string[], optionchain?: boolean) {
        const configurations = ConfigService.getServiceByName('CONFIGURATIONS') as Configurations;
        for (const s of stockCodes) {
            const marketOpen = configurations.isMarketOpen(s);
            if (marketOpen) {
                const logicalnames = optionchain ? [`${s}#underlying`, `${s}#optionchain`] : [`${s}#underlying`]
                this.adapter?.subsAction('WEBAPP', logicalnames, 'subscribe');
                break;
            }
        }
    }

    async history(symbol: string, startDate: string, endDate: string, interval: string = '5min'): Promise<any[]> {
        const request = {
            neosymbol: this.scripstore?.getSubsRequest('KOTAK', symbol),
            fromdate: startDate,
            todate: endDate,
            interval: interval
        };
        const resp = await this.datalink!.get('history', request);
        if (resp.ok) {
            return (await resp.json()).data?.candles;
        }
        this.error(`historyv2 failed ${symbol} ${resp.status} ${resp.statusText}`);
        return [];
    }

    async getQuote(symbols: string[]): Promise<number[] | undefined> {
        let urlstring = '';
        for (const s of symbols) {
            const scrip = this.scripstore!.findScripBySymbol(s) as any;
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

    onIndexQ(q: Quote) {
        this.respmanager?.groupEmit(this.view_mode!, q);
    }

    onFutQ(q: Quote) {
        this.respmanager?.groupEmit(this.view_mode!, q);
    }

    onOptQ(q: Quote) {
        this.respmanager?.groupEmit(this.view_mode!, q);
    }

    subscribe(appid: string, list: any[], action: string, ...args: any[]) {
        action = action === 'start' ? 'subs' : action === 'stop' ? 'unsub' : action;
        this.subscriptions.addRequests(appid, list);
        const requests = this.buildRequests(list);

        if (requests.length > 0)
            this.adapter!.subscribe(requests, 'Scrips', action, false);
    }

    subscribeIndices(appid: string, stockCode: string) {
        let requests: string[] = [];
        if (stockCode === 'NIFTY') {
            requests = ['nse_cm|NIFTY 50', 'nse_cm|INDIA VIX'] as any[];
            this.subscriptions.addRequests(appid, [{ 'symbol': 'NIFTY' }, { 'symbol': 'VIX' }]);
            this.symbol_cache.set('NIFTY 50', { symbol: 'NIFTY', exchange: 'nse_cm', stockCode: 'NIFTY', token: 'Nifty 50', key: 'index' });
            this.symbol_cache.set('INDIA VIX', { symbol: 'VIX', exchange: 'nse_cm', stockCode: 'VIX', token: 'INDIA VIX', key: 'vix' });
        }
        if (requests.length > 0)
            this.adapter!.subscribe(requests, 'Indices', 'subscribe', false);
    }

    buildRequests(list: any[]) {
        const scrips = [] as any[];
        list.forEach((e) => {
            const scrip = this.scripstore!.findScripBySymbol(e.symbol) as any;
            if (scrip !== undefined) {
                e.token = scrip.token;
                e.exchange = scrip.exchangeSegment;
                scrips.push(e.exchange + '|' + e.token);
            }

            if (e.token && e.exchange && this.symbol_cache.get(e.token) === undefined)
                this.symbol_cache.set(e.token, this.getScrip(e.symbol)); //2 cache entries, one with token and one with symbol.
        });
        return scrips;
    }

    snapshot(appid: string, list: any[]) {
        this.subscriptions.addRequests(appid, list);
        const requests = this.buildRequests(list);
        (this.adapter! as KMDClient).snapshot(requests, 'Scrips', false);
    }

    standardize(q: any) {
        const qt = this.symbol_cache.get(q.token.toUpperCase());
        if (qt !== undefined && q.ltp !== undefined) {
            qt.expiry_date = qt.expiry;
            qt.strike_price = qt.strike;
            qt.ltp = q.ltp;
            qt.ltt = q.ltt * 1000;
            qt.yclose = q.close;
            return qt;
        }
    }

    async tearDown(): Promise<any> {

    }
}