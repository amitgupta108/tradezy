import { ConfigService } from '../../service/config/configservice.mjs';
import { PacketParser, MESSAGE_CODES, EXCHANGE_SEGMENTS } from '../../utils/PacketParser.js';
import type { AuthData, Quote } from '../../utils/types.js';
import { Logger } from '../../../common/logger.js';
import { TPSocket, type StreamOptions } from './adapter.js';
import { EXCHANGES, FUT_EXPIRIES, OPT_EXPIRIES, STRIKE_SIZE } from '../../utils/constants.js';

export class KMDClient extends TPSocket {
    dividers: any;
    symbols: Map<string, any> = new Map();
    lastQs: Map<string, Quote> = new Map();

    constructor() {
        super('KMDCLIENT', 'kotak');
        this.dividers = null;
    }

    async onAuthData(authData: AuthData) {
        if (authData.date === new Date().toDateString()) {
            this.authData = authData;
            await this.connect(this.authData.feedUrl!);
        }
        Logger.log(`status: [${this.provider}-${this.isConnected}]`);
        return this.isConnected;
    }

    onOpen() {
        this.authenticate();
    }

    authenticate() {
        const authPayload = {
            user: process.env.kotak_ucc,
            auth: this.authData!.sid,
            format: 'native_batch',
            source: 'NEOTRADEAPI',
        }
        this.sendMessage(JSON.stringify(authPayload));
        Logger.log('Authentication request sent');
    }

    onUserReg(stockCode: string) {
        const configurations = ConfigService.getServiceByName('CONFIGURATIONS') as any;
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

    handleMessage(event: MessageEvent) {
        try {
            const data = event.data;
            if (typeof data !== 'string' && data instanceof Buffer) {
                const packets = PacketParser.splitBatch(data);
                for (const packet of packets) {
                    const headers = PacketParser.decodeHeader(packet) as number[];
                    if (headers[0] === MESSAGE_CODES.INDEX)
                        this.handleIndexQuotes(packet, headers);
                    else if (headers[0] === MESSAGE_CODES.SCRIP)
                        this.handleScripQuotes(packet, headers);
                    else
                        this.handleResponse(packet, headers);
                }
                return;
            }
            const input = typeof data === 'string' ? data : data.toString('utf8');
            this.handleJSONResponse(JSON.parse(input));
        }
        catch (error: any) {
            Logger.log('Error handling message:', error);
        }
    }

    handleIndexQuotes(packet: Buffer, headers: number[]) {
        const parsed = PacketParser.decodeIndex(packet, this.dividers[EXCHANGE_SEGMENTS[headers[1]]]) as any;
        this.lastQs.set(parsed.symbol, parsed);
        this.emit('IDX', parsed);
    }

    handleScripQuotes(packet: Buffer, headers: number[]) {
        let parsed: any;
        if (headers[3] === 1) {
            parsed = PacketParser.decodeMini(packet, this.dividers[EXCHANGE_SEGMENTS[headers[1]]]);
            this.emit('FUT', parsed)
        }
        else if ([2, 4, 8, 16].includes(headers[3])) {
            parsed = PacketParser.decodeMarketPicture(packet, headers[3], this.dividers[EXCHANGE_SEGMENTS[headers[1]]]);
            this.emit('OPT', parsed);
        }
    }

    handleJSONResponse(parsed: any) {
        if (parsed.message_code === 1117 || parsed.message_code === 1119) {
            this.dividers = parsed.exchanges;
            this.snapshot(['nse_cm|Nifty 50'], 'Indices', false);

            this.es?.addListener('KOTAKLIVEVIEW_reg', async (stockCode: string) => {
                this.onUserReg(stockCode);
            });
        }
        else
            Logger.log('Parsed JSON message:', JSON.stringify(parsed));
    }

    handleResponse(packet: Buffer, headers: number[]) {
        let parsed: any;
        if (headers[0] === MESSAGE_CODES.MARKET_STATUS)
            parsed = PacketParser.decodeMarketStatus(packet, headers[1]);
        else if (headers[0] === MESSAGE_CODES.CAS_CHANGE)
            parsed = PacketParser.decodeCasChange(packet, headers[1], this.dividers[EXCHANGE_SEGMENTS[headers[1]]]);
        else
            Logger.log('Unknown message code:', MESSAGE_CODES[headers[0]]);

        this.emit(MESSAGE_CODES[headers[0]], parsed);
    }

    onClose(event: any): void {
        Logger.log(`${this.provider}-Socket closed`, event);
    }
    // ==================== PUBLIC API ====================
    snapshot(scrips: string[] | string, type: string = '', lite: boolean = false) {
        const scripStr = Array.isArray(scrips) ? scrips.join(',') : scrips;
        Logger.log('Requesting scrip snapshot:', scripStr);
        const request = {
            event: 'snapshot' + type + (lite ? 'Lite' : ''),
            inputtoken: scripStr,
        }
        this.sendMessage(JSON.stringify(request));
    }

    subscribe(scrips: string[] | string, type: string = '', action: string, lite: boolean = false) {
        const scripStr = Array.isArray(scrips) ? scrips.join(',') : scrips;
        const event = (['subs', 'subscribe'].includes(action) ? 'subscribe' : 'unsubscribe') + type + (lite ? 'Lite' : '');
        Logger.log('Subscribe scrips:', event + ' ' + scripStr);
        const request = {
            event: event,
            inputtoken: scripStr,
        }
        this.sendMessage(JSON.stringify(request));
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

    getOptionChain(options: StreamOptions) {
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

    private strikes(stockCode: string, expiry: string, count: number = 10): string[] {
        const price = this.lastQs.get(stockCode)?.ltp || 0;
        const atmIdx = Math.round(price / 100);
        var strikes = new Array(count * 2);

        for (var j = 0; j < count; j++) {
            strikes[j] = stockCode + expiry + String((atmIdx - j) * STRIKE_SIZE[stockCode]) + 'PE';
            strikes[j + count] = stockCode + expiry + String((atmIdx + j) * STRIKE_SIZE[stockCode]) + 'CE';
        }
        return strikes;
    }
    /*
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
    */

}