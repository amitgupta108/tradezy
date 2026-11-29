import { PacketParser } from '../../utils/PacketParser.mjs';
import { TPSocket } from './adapter.js';
import type { AuthData } from '../../utils/types.js';
import { Logger } from '../../../common/logger.js';

export class KMDClient extends TPSocket {
    dividers: any;

    constructor() {
        super('KMDCLIENT', 'kotak');
        this.dividers = null;
    }

    async onAuthData(authData: AuthData) {
        if (authData.date === new Date().toDateString()) {
            this.authData = authData;
            await this.connect(this.authData.feedUrl!);
        }
        this.log(`status: [${this.provider}-${this.isConnected}]`);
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
        this.log('Authentication request sent');
    }

    handleMessage(event: MessageEvent) {
        try {
            const data = event.data;
            if (typeof data !== 'string' && data instanceof ArrayBuffer) {
                const packets = PacketParser.splitBatch(Buffer.from(data));
                for (const packet of packets) {
                    const message = PacketParser.decodePacket(packet, this.dividers);
                    if (message)
                        this.handleResponse(message);
                }
                return;
            }
            const input = typeof data === 'string' ? data : data.toString('utf8');
            this.handleResponse(JSON.parse(input));
        }
        catch (error: any) {
            this.log('Error handling message:', error);
        }
    }

    handleResponse(parsed: any) {
        if (parsed?.type === 'scrip' || parsed?.type === 'index')
            this.emit('quote', parsed);
        else if (parsed?.type === 'scrip_lite')
            this.emit('quote', parsed);
        else if (parsed.message_code === 1117 || parsed.message_code === 1119)
            this.dividers = parsed.exchanges;
        else
            this.log('Parsed message:', JSON.stringify(parsed));
    }

    onClose(event: any): void {
        Logger.log(`${this.provider}-Socket closed`, event);
    }
    // ==================== PUBLIC API ====================
    snapshot(scrips: string[] | string, type: string = '', lite: boolean = false) {
        const scripStr = Array.isArray(scrips) ? scrips.join(',') : scrips;
        this.log('Requesting scrip snapshot:', scripStr);
        const request = {
            event: 'snapshot' + type + (lite ? 'Lite' : ''),
            inputtoken: scripStr,
        }
        this.sendMessage(JSON.stringify(request));
    }

    subscribe(scrips: string[] | string, type: string = '', action: string, lite: boolean = false) {
        const scripStr = Array.isArray(scrips) ? scrips.join(',') : scrips;
        const event = (['subs', 'subscribe'].includes(action) ? 'subscribe' : 'unsubscribe') + type + (lite ? 'Lite' : '');
        this.log('Subscribe scrips:', event + ' ' + scripStr);
        const request = {
            event: event,
            inputtoken: scripStr,
        }
        this.sendMessage(JSON.stringify(request));
    }
}