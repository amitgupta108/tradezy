import { Logger } from "../../../common/logger.js";
import { KotakAdapter } from "../clients/KotakAdapter.js";
import { BrokerMarketDataImpl } from "../common/m_broker_interface.js";
import { ConfigService } from '../../service/config/configservice.mjs'
import { KMDClient } from "../clients/kmdadapter.js";
import { ResponseManager } from '../../api/response.js';

export abstract class KotakData extends BrokerMarketDataImpl {
    scripstore?: any;
    datalink?: KotakAdapter;
    respmanager?: ResponseManager;

    constructor(name: string) {
        super(name);
    }

    async addListeners(): Promise<any> {
        this.respmanager = ConfigService.getServiceByName('RESPONSEMANAGER');
        this.scripstore = ConfigService.getServiceByName('SCRIPSTORE');
        this.adapter = KMDClient.getInstance();
        this.datalink = await KotakAdapter.getInstance() as any as KotakAdapter;
        return true;
    }

    requestSubscription(list: { key: string, symbol: string }[], t: string) {
        this.adapter.addSubscription(list);
    }

    async history(symbol: string, startDate: string, endDate: string): Promise<any> {
        let neosymbol = '';
        if (['NIFTY', 'VIX'].includes(symbol)) {
            neosymbol = symbol === 'NIFTY' ? 'nse_cm|Nifty 50' : symbol === 'VIX' ? 'nse_cm|INDIA VIX' : '';
        }
        else {
            const scrip = this.scripstore.findScripByRefKey(symbol);
            neosymbol = scrip.exchangeSegment + '|' + scrip.token;
        }
        const request = { neosymbol: neosymbol, fromdate: startDate, todate: endDate, interval: '5min' };
        if (neosymbol.startsWith('nse')) {
            const response = await this.datalink!.get('history', request);
            let qA = {} as any;
            if (response.ok) {
                qA = await response.json();
                return qA.data;
            }
            else {
                Logger.error('Error getting history for symbol: ' + symbol + ' ' + qA.fault?.message);
            }
        }
    }

    async quotes(symbols: string[]): Promise<number[] | undefined> {
        let urlstring = '';
        for (const s of symbols) {
            const scrip = this.scripstore.findScripByRefKey(s);
            urlstring += scrip.exchangeSegment + '|' + scrip.token + '/';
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
}