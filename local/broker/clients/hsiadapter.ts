import { Logger } from '../../../common/logger.js';
import { streamer } from '../../stream.js';
import type { AuthData } from '../../utils/types.js';
import { TPSocket } from "./adapter.js";

export class KotakHSISocket extends TPSocket {
    constructor() {
        super('HSICLIENT', 'kotak');
    }

    async onAuthData(authData: AuthData) {
        if (authData.date === new Date().toDateString()) {
            this.authData = authData;
            await this.connect(`wss://${authData!.baseUrl!.substring(8)}/realtime`);
        }
        Logger.log(`status: [${this.provider}-${this.isConnected}]`);
        return this.isConnected;
    }

    onOpen() {
        this.authenticate();
        this.ws?.on('pong', () => {
            streamer.broadcast('hb', { order_socket: this.ws?.readyState });
        });
    }

    onError(error: any) {
        streamer.broadcast('hb', { order_socket: this.ws?.readyState });
        this.emit('error', this.name, JSON.stringify({ error: error, code: 401 }));
    }

    onClose(event: any) {
        streamer.broadcast('hb', { order_socket: this.ws?.readyState });
        this.emit('close', this.name, JSON.stringify({ error: event.reason, code: event.code }));
    }

    authenticate() {
        const payload = `{type:cn,Authorization:${this.authData?.token},Sid:${this.authData?.sid},src:WEB}`;
        this.sendMessage(payload);
        streamer.broadcast('hb', { order_socket: this.ws?.readyState });
        Logger.log('On open hsi ');
    }

    handleMessage(event: MessageEvent) {
        const data = event.data;
        const message = JSON.parse(data.toString());
        if (message.type !== 'cn')
            this.emit(message.type, this.name, message.data);
        else if (message.msg === 'connected')
            this.startHeartbeat();
    }

    subscribe(types: any, action: any) {
        this.ws?.send(JSON.stringify({ types: types, action: action }));
    }
}