import { once } from 'node:events';
import { ConfigService } from '../../service/config/configservice.js';
import { ScripStore } from '../../service/scripstore.js';
import { PacketParser, MESSAGE_CODES, EXCHANGE_SEGMENTS } from '../../utils/PacketParser.js';
import type { AuthData, Quote } from '../../utils/types.js';
import { TPSocket } from './adapter.js';
import { FUT_EXPIRIES, OPT_EXPIRIES, STRIKE_SIZE } from '../../utils/constants.js';
import type { IEvent } from '../../service/system/eventservice.js';

export class KMDClient extends TPSocket {
    dividers: { [key: string]: { key: 'divider'; value: number }[] } = {};
    subscribedSymbols: Map<string, string> = new Map();
    ocSubsAwaited: Array<{ sc: string, ul: string, ex?: string }> = [];
    store?: ScripStore;

    constructor() {
        super('KMDCLIENT', 'KOTAK');
    }

    async init(): Promise<void> {
        super.init();
        this.es?.createEvent('oc_reload', { type: 'interval', active: true, timeInMinutes: 5 } as IEvent);
        this.es?.addListener('oc_reload', () => {
            if (this.isConnected)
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
        //if (parsed.message_code === 1117 || parsed.message_code === 1119) {
        if (parsed.message_code === 1119) {
            this.dividers = parsed.exchanges;
            /*
            for (const s of STOCKCODES) {
                const type = s.endsWith('FUT') ? 'Scrips' : (s.endsWith('CE') || s.endsWith('PE')) ? 'Scrips' : 'Indices'
                const ks = this.getKotakSymbol(s);
                if(ks) this.snapshot([ks], type, true);
            }
        
            this.es?.addListener('KOTAKLIVEVIEW_reg', async (stockCode: string) => {
                this.onUserReg(stockCode);
            });
        */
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

    subsAction(symbols: string[], action: string) {
        if (this.isConnected) {
            const resolved: string[] = [];
            for (const symbol of symbols) {
                if (symbol.includes('#')) {
                    const [stockCode, name, expiry] = symbol.split('#');
                    const ulSymbol = this.getUnderlying(stockCode);
                    if (name === 'optionchain')
                        this.awaitOCOnUL(stockCode, ulSymbol, expiry);
                    else
                        resolved.push(ulSymbol);
                }
            }
            this.tokenizeNSubscribe(resolved, action);
            return;
        }
        this.log('Not connected to KMDSocket');
    }

    private tokenizeNSubscribe(symbols: string[], action: string, filterSubs: boolean = true): void {
        const lite: string[] = []; const full: string[] = []; const idx: string[] = [];
        for (const symbol of symbols) {
            if (filterSubs && this.subscribedSymbols.has(symbol))
                continue;

            const token = this.store?.getSubsRequest(this.provider, symbol);
            if (token) {
                this.subscribedSymbols.set(symbol, token);
                symbol.endsWith('FUT') ? lite.push(token) : (symbol.endsWith('CE') || symbol.endsWith('PE')) ? full.push(token) : idx.push(token);
            }
        }
        this.subscribe(lite, 'Scrips', action, true);
        this.subscribe(idx, 'Indices', action, false);
        this.subscribe(full, 'Scrips', action, false);
    }

    private getUnderlying(stockCode: string): string {
        return stockCode === 'CRUDEOIL' ? stockCode + FUT_EXPIRIES[stockCode]['FIRST'] + 'FUT' : stockCode;
    }

    private reviewStrikes() {
        Array.from(this.subscribedSymbols.entries()).filter(([symbol, token]) => {
            return symbol.includes('#optionchain');
        }).map(([symbol, expiry]) => {
            this.awaitOCOnUL(symbol.split('#')[0], this.getUnderlying(symbol.split('#')[0]), expiry);
        });
    }

    private awaitOCOnUL(stockCode: string, ulSymbol: string, expiry: string) {
        this.subscribedSymbols.set(stockCode + '#optionchain', expiry || OPT_EXPIRIES[stockCode]['FIRST']);
        this.ocSubsAwaited.push({ sc: stockCode, ul: ulSymbol, ex: expiry });
        const event = ulSymbol.endsWith("FUT") ? "FUT" : "IDX";

        once(this.eventer, event, { signal: AbortSignal.timeout(300000) })
            .then((args: any[]) => {
                const q = args[0] as Quote;
                const idx = this.ocSubsAwaited.findIndex((p) => p.ul === ulSymbol);
                if (idx !== -1) {
                    const strikes = this.strikes(stockCode, expiry || OPT_EXPIRIES[stockCode]['FIRST'], q.ltp);
                    this.tokenizeNSubscribe(strikes, 'subscribe');
                    this.ocSubsAwaited.splice(idx, 1);
                }
            });
    }

    private strikes(stockCode: string, expiry: string, price: number = 0): string[] {
        const count = 10;
        const sz = STRIKE_SIZE[stockCode];
        const atmIdx = Math.round(price / sz);
        var strikes = new Array(count * 2);

        for (var j = 0; j < count; j++) {
            strikes[j] = stockCode + expiry + String((atmIdx - j) * sz) + 'PE';
            strikes[j + count] = stockCode + expiry + String((atmIdx + j) * sz) + 'CE';
        }
        return strikes;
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