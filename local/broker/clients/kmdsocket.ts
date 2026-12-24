import { ConfigService } from '../../service/config/configservice.js';
import { ScripStore } from '../../service/scripstore.js';
import { PacketParser, MESSAGE_CODES, EXCHANGE_SEGMENTS } from '../../utils/PacketParser.js';
import type { AuthData, Quote } from '../../utils/types.js';
import { QuoteStreamingSocket } from './adapter.js';

import type { IEvent } from '../../service/system/eventservice.js';

export class KMDClient extends QuoteStreamingSocket {
    dividers: { [key: string]: { key: 'divider'; value: number }[] } = {};

    subscribedTokens: Map<string, string> = new Map();
    store?: ScripStore;

    constructor() {
        super('KMDCLIENT', 'KOTAK');
    }

    async init(): Promise<void> {
        super.init();
        this.es?.createEvent('oc_reload', { type: 'interval', active: true, timeInMinutes: 5 } as IEvent);
        this.es?.addListener('oc_reload', () => {
            this.reviewStrikes();
        });
    }

    onOpen() {
        this.authenticate();
    }

    onClose(event: any): void {
        this.log(`${this.provider}-Socket closed`, event);
    }

    async onAuthData(authData: AuthData) {
        this.store = ConfigService.getServiceByName('SCRIPSTORE') as ScripStore;
        if (authData.date === new Date().toDateString()) {
            this.authData = authData;
            if (!(this.isConnected || this.isConnecting))
                await this.connect(this.authData.feedUrl!);
        }
        this.log(`status: [${this.provider}-${this.isConnected}]`);
        return this.isConnected;
    }

    private authenticate() {
        const authPayload = {
            user: process.env.kotak_ucc,
            auth: this.authData!.sid,
            format: 'native_batch',
            source: 'NEOTRADEAPI',
        }
        this.sendMessage(JSON.stringify(authPayload));
        this.log('Authentication request sent');
    }

    protected handleMessage(event: MessageEvent) {
        try {
            const data = event.data;
            if (typeof data !== 'string' && data instanceof Buffer) {
                const packets = PacketParser.splitBatch(data);
                for (const packet of packets) {
                    const headers = PacketParser.decodeHeader(packet) as number[];
                    if (headers[0] === MESSAGE_CODES.INDEX)
                        this.handleIndexQuotes(packet, headers[1]);
                    else if (headers[0] === MESSAGE_CODES.SCRIP)
                        this.handleScripQuotes(packet, headers[1], headers[2]);
                    else
                        this.handleResponse(packet, headers[0], headers[1]);
                }
                return;
            }
            const input = typeof data === 'string' ? data : data.toString('utf8');
            this.handleJSONResponse(JSON.parse(input));
        }
        catch (error: any) {
            this.log('Error handling message:', error);
        }
    }

    private handleIndexQuotes(packet: Buffer, exCode: number) {
        const parsed = PacketParser.decodeIndex(packet, this.dividers[EXCHANGE_SEGMENTS[exCode]]['divider']) as any;
        parsed.symbol = this.store?.getSymbol(this.provider, parsed.name);
        this.eventer.emit('IDX', parsed as Quote);
    }

    private handleScripQuotes(packet: Buffer, exCode: number, depthCode: number) {
        let parsed: any;
        if (depthCode === 1) {
            parsed = PacketParser.decodeMini(packet, this.dividers[EXCHANGE_SEGMENTS[exCode]]['divider']);
            parsed.symbol = this.store?.getSymbol(this.provider, parsed.token);
            this.eventer.emit('FUT', parsed as Quote);
        }
        else if ([2, 4, 8, 16].includes(depthCode)) {
            parsed = PacketParser.decodeMarketPicture(packet, depthCode, this.dividers[EXCHANGE_SEGMENTS[exCode]]['divider']);
            parsed.symbol = this.store?.getSymbol(this.provider, parsed.token);
            this.eventer.emit('OPT', parsed as Quote);
        }
    }

    private handleJSONResponse(parsed: any) {
        if (parsed.message_code === 1117) {
            this.dividers = parsed.exchanges;
            this.subsAction('TPAPP', Array.from(this.requestedSymbols.keys()), 'subs');
            /*const symbols = Array.from(this.requestedSymbols.keys()).filter((k) => {
                return !k.includes('#');
            });
            this.tokenizeNSubscribe(symbols, 'subs', true);
            */
        }
        else if (parsed.message_code === 1109 && parsed.error_code === 0) {
            this.log('Parsed JSON message:', JSON.stringify(parsed));
            const tokens = Object.keys(parsed.data);
            for (const t of tokens) {
                if (parsed.description === 'SUBSCRIBED')
                    this.subscribedTokens.set(t, t);
                else if (parsed.description === 'UNSUBSCRIBED')
                    this.subscribedTokens.delete(t);
            }
        }
        else
            this.log('Parsed JSON message:', JSON.stringify(parsed));
    }

    private handleResponse(packet: Buffer, msgCode: number, exCode: number) {
        let parsed: any;
        if (msgCode === MESSAGE_CODES.MARKET_STATUS)
            parsed = PacketParser.decodeMarketStatus(packet, exCode);
        else if (msgCode === MESSAGE_CODES.CAS_CHANGE)
            parsed = PacketParser.decodeCasChange(packet, exCode, this.dividers[EXCHANGE_SEGMENTS[exCode]]['divider']);
        else
            this.log('Unknown message code:', MESSAGE_CODES[msgCode]);

        this.eventer.emit(MESSAGE_CODES[msgCode], parsed);
    }

    snapshot(scrips: string[] | string, type: string = '', lite: boolean = false) {
        const scripStr = Array.isArray(scrips) ? scrips.join(',') : scrips;
        if (!scripStr || scripStr === '') return;
        this.log('Requesting scrip snapshot:', scripStr);
        const request = {
            event: 'snapshot' + type + (lite ? 'Lite' : ''),
            inputtoken: scripStr,
        }
        this.sendMessage(JSON.stringify(request));
    }

    subscribe(scrips: string[] | string, type: string = '', action: string, lite: boolean = false) {
        const scripStr = Array.isArray(scrips) ? scrips.join(',') : scrips;
        if (!scripStr || scripStr === '') return;

        const event = (['subs', 'subscribe'].includes(action) ? 'subscribe' : 'unsubscribe') + type + (lite ? 'Lite' : '');
        this.log('Subscribe scrips:', event + ' ' + scripStr);
        const request = {
            event: event,
            inputtoken: scripStr,
        }
        this.sendMessage(JSON.stringify(request));
    }

    getSubsRequest(symbol: string, filterSubs: boolean): string | undefined {
        const token = this.store?.getSubsRequest(this.provider, symbol);
        if (filterSubs && token && this.subscribedTokens.has(token))
            return undefined;
        return token;
    }
    /*
    private getOptionChain(options: StreamOptions) {
        const store = ConfigService.getServiceByName('SCRIPSTORE');
        const symbols = [] as string[];
        for (const exp of options.expiries) {
            symbols.concat(this.strikes(options.stockCode, exp, options.strikes).map((s) => {
                const scrip = store.findScripByRefKey(s);
                return scrip.exchangeSegment + '|' + scrip.token;
            }));
        }
        return symbols;
    }

    streamAction(options: StreamOptions[]) {
        const store = ConfigService.getServiceByName('SCRIPSTORE');

        for (const opt of options) {
            for (const t of opt.types) {
                if (t === 'FUT') {
                    const scrip = store.findScripByRefKey(opt.stockCode + FUT_EXPIRIES[opt.stockCode]['FIRST'] + 'FUT');
                    this.subscribe(scrip.exchangeSegment + '|' + scrip.token, '', 'subscribe', true);
                }
                else if (t === 'IDX') {
                    if (opt.stockCode === 'NIFTY')
                        this.subscribe('nse_cm|Nifty 50', 'Indices', 'subscribe', false);
                    else {
                        const scrip = store.findScripByRefKey(opt.stockCode);
                        this.subscribe(scrip.exchangeSegment + '|' + scrip.token, 'Indices', 'subscribe', false);
                    }
                }
                else if (t === 'VIX') {
                    this.subscribe('nse_cm|INDIA VIX', 'Indices', 'subscribe', false);
                }
                else if (t === 'OPT') {
                    this.subscribe(this.getOptionChain(opt) as unknown as string[], '', 'subscribe', false);
                }
            }
        }
    }

    manageSubscription(symbols: string[], action: string) {
        const store = ConfigService.getServiceByName('SCRIPSTORE');
        for (const s of symbols) {
            const scrip = store.findScripByRefKey(s);
            const entry = {
                symbol: s,
                state: action === 'subs',
                str: scrip.token + '|' + scrip.exchangeSegment,
                type: s.endsWith('FUT') ? 'Lite' : s.endsWith('PE') || s.endsWith('CE') ? '' : 'Indices'
            }
            this.symbols.set(s, entry);
        }
    }

    syncSubscriptions() {
        const store = ConfigService.getServiceByName('SCRIPSTORE');
        let subs = Array.from(this.symbols.entries()).map(([k, v]) => {
            const scrip = store.findScripByRefKey(k);
            return v ? scrip.token + '|' + scrip.exchangeSegment as string : '';
        }).join(',');
        this.subscribe(subs, 'OPT', 'subscribe', false);

        let unsubs = Array.from(this.symbols.entries()).filter(([, val]) => !val).map(([key]) => key);
        this.subscribe(unsubs, 'OPT', 'unsubscribe', false);
    }

    subscribeIndex() {
        this.subscribe([''], 'IND', 'subscribe', false);
    }

    subscribeLite(scrips: string[]) {
        this.subscribe(scrips, 'FUT', 'subscribe', false);
    }

    subscribeDepth(scrips: string[]) {

    }
 
    onUserReg(stockCode: string) {
        const configurations = ConfigService.getServiceByName('CONFIGURATIONS') as Configurations;
        const isMktOpen = configurations.isMarketOpen(EXCHANGES[stockCode]);

        if (isMktOpen && this.isConnected)
            this.streamAction([{
                stockCode: stockCode,
                action: 'subscribe',
                types: this.substypes[stockCode],
                expiries: [OPT_EXPIRIES[stockCode]['FIRST']],
                strikes: 10
            }] as StreamOptions[]);
    }
    */
}