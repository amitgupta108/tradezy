import { EventEmitter } from "node:events";
import type { AuthData, provider } from '../../utils/types.js'
import { WebSocket } from "ws";
import { ConfigService } from "../../service/config/configservice.js";
import type { NetworkProxy } from "../../utils/networkproxy.js";
import type { EventService } from "../../service/system/eventservice.js";
import { Generic } from "../../../common/generic.js";
import { AuthService } from "../../service/auth/authservice.js";

export interface StreamOptions {
    stockCode: string,
    action: string,
    types: string[],
    expiries: string[],
    strikes: number
}

export abstract class TPAdapter extends Generic {
    static instance?: typeof TPAdapter | typeof TPSocket;
    static instCount: number = 0;

    name: string;
    provider: provider;
    authData?: AuthData;
    isConnecting: boolean = false;
    isConnected: boolean = false;
    eventer: EventEmitter = new EventEmitter();
    es?: EventService;

    abstract onAuthData(authData: AuthData): Promise<boolean>;

    constructor(name: string, provider: provider) {
        super(name);
        this.name = name;
        this.provider = provider;
        if (new.target.instance)
            throw new Error(this.constructor.name + ' cannot be instantiated using new. Use getInstance() method.');
    }

    static async getInstance<T extends TPAdapter>(this: new () => T): Promise<typeof TPAdapter | typeof TPSocket> {
        const targetclassdef = this as unknown as { instance?: typeof TPAdapter | typeof TPSocket };
        try {
            if (!targetclassdef.instance) {
                targetclassdef.instance = new this() as unknown as typeof TPAdapter | typeof TPSocket;
                (targetclassdef as any).instCount++;
                await (targetclassdef.instance as any).init();
            }
            return targetclassdef.instance;
        } catch (error) {
            (targetclassdef.instance! as any).error('Error in TPAdapter getInstance: ' + error);
            throw error;
        }
    }

    async init() {
        this.name = `${this.name}-${(this.constructor as any).instCount}`;
        this.es = ConfigService.getServiceByName('EVENTSERVICE') as EventService;
        //this.log('Outer this:', this.constructor.name);
        this.es?.addListener(`${this.provider}_auth`, async (authData: AuthData) => {
            //this.log('Inner this:', this.constructor.name);
            if (!this.isConnected && !this.isConnecting)
                await this.onAuthData(authData as AuthData);
        });

        const authservice = ConfigService.getServiceByName('AUTHSERVICE') as AuthService;
        const authData = await authservice.authdata(this.provider);
        if (!this.isConnected && !this.isConnecting)
            await this.onAuthData(authData!);
    }

    addListener(event: string, listener: any) {
        this.eventer.addListener(event, listener);
    }
}

export abstract class TPSocket extends TPAdapter {
    protected abstract onOpen(): void;
    protected abstract onClose(event: any): void;
    protected abstract handleMessage(data: any, ...args: any[]): void;
    abstract subscribe(symbols: string[], action: string, ...args: any[]): void;


    autoReconnect: boolean = true;
    maxRetries: number = 5;
    retryDelay: number = 3000;
    reconnectAttempts: number = 0;
    reconnectTimer: any = null;
    heartbeatInterval: number = 30000;
    heartbeatTimer: any = null;
    url?: string;
    ws?: WebSocket | NetworkProxy;

    substypes = {
        NIFTY: ['IDX', 'VIX', 'FUT', 'OPT'],
        CRUDEOIL: ['FUT', 'OPT']
    } as any;

    constructor(name: string, provider: provider) {
        super(name, provider);
        if (new.target.instance)
            throw new Error(this.constructor.name + ' cannot be instantiated using new. Use getInstance() method.');
    }

    async connect(url: string, autoreconnection: boolean = false) {
        if (this.isConnected || this.isConnecting) {
            this.log('Already connected or connecting');
            return;
        }
        this.isConnecting = true;
        return new Promise((resolve: any, reject: any) => {
            try {
                this.ws = new WebSocket(url);
                this.ws.addEventListener('open', () => {
                    this.isConnecting = false;
                    this.isConnected = true;
                    this.url = url;
                    this.log('WebSocket connected');
                    this.onOpen();
                    this.eventer.emit('open', this.reconnectAttempts);
                    if (!autoreconnection)
                        this.reconnectAttempts = 0;
                    resolve();
                });

                this.ws.addEventListener('message', (event: any) => {
                    this.handleMessage(event);
                });

                this.ws.addEventListener('error', (error) => {
                    this.log('WebSocket error:', JSON.stringify(error));
                    this.eventer.emit('error', error);
                    this.onError(error);
                    this.isConnecting = false;
                });

                this.ws.addEventListener('close', (event: any) => {
                    this.log('WebSocket closed:', JSON.stringify(event));
                    this.isConnected = false;
                    this.isConnecting = false;
                    this.eventer.emit('close', event);
                    this.onClose(event);
                    this.handleReconnect();
                });
            }
            catch (error: any) {
                this.isConnecting = false;
                this.log('WebSocket creation failed:', error.code + " " + error.message);
                reject(error.code + " " + error.message);
            }
        });
    }

    sendMessage(data: any) {
        if (!this.ws || !this.isConnected) {
            this.log('Cannot send message: not connected');
            return;
        }
        this.ws.send(data);
    }

    disconnect() {
        this.stopHeartbeat();
        this.clearReconnectTimer();
        if (this.ws) {
            this.ws.close(1000, 'Client disconnecting');
        }
        this.autoReconnect = false;
        this.isConnected = false;
        this.isConnecting = false;
        this.eventer.emit('disconnected');
    }

    onError(error: any) {
        this.error(`Error in ${this.name} - ${JSON.stringify(error)}`);
    }

    handleReconnect() {
        if (!this.autoReconnect)
            return;

        this.clearReconnectTimer();
        if (this.reconnectAttempts >= this.maxRetries) {
            this.log('Max reconnection attempts reached');
            this.eventer.emit('reconnect_failed');
            return;
        }
        this.reconnectAttempts++;
        const delay = this.retryDelay * Math.pow(2, this.reconnectAttempts - 1);
        this.log(`Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/${this.maxRetries})`);
        this.reconnectTimer = setTimeout(() => {
            this.log(`Reconnection attempt ${this.reconnectAttempts}`);
            this.eventer.emit('reconnecting', this.reconnectAttempts);
            this.connect(this.url!, true).catch((err) => {
                this.log('Reconnection failed:', err);
            });
        }, delay);
    }

    clearReconnectTimer() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    sendHeartbeat() {
        if (this.ws && this.ws.readyState === 1)
            this.ws.ping();
        else
            this.handleReconnect();
    }

    startHeartbeat() {
        this.reconnectAttempts = 0;
        this.stopHeartbeat();
        if (this.heartbeatInterval > 0) {
            this.heartbeatTimer = setInterval(() => {
                this.sendHeartbeat();
            }, this.heartbeatInterval);
        }
    }

    stopHeartbeat() {
        if (this.heartbeatTimer) {
            clearInterval(this.heartbeatTimer);
            this.heartbeatTimer = null;
        }
    }
}