import { IncomingMessage, ServerResponse } from 'node:http';
import { setTimeout } from 'node:timers/promises';
import { App } from "./app.js";
import { Socket } from "../common/import.js";
import { SocketIO } from "../common/import.js";
import { apiserver } from "../local/apiserver.js";
import { ConfigService } from "../local/service/config/configservice.js";
import { streamer } from "../local/stream.js";
import { DataApi, UserDataApi } from "../local/api/data.js";
import { TradeApi } from "../local/api/trade.js";
import { AdminApi } from '../local/api/admin.js';
import type { Profile, TFeature, TMode, TServiceKey } from '../local/utils/types.js';
import type { AuthService } from '../local/service/auth/authservice.js';
import type { EventService } from '../local/service/system/eventservice.js';

export class WebApp extends App {
    apiHandler?: (req: IncomingMessage, res: ServerResponse) => void;
    es?: EventService;
    server?: SocketIO;
    dataApi?: DataApi;
    userdataApi?: UserDataApi;
    tradeApi?: TradeApi;
    adminApi?: AdminApi;
    host?: string;
    httpport?: string;
    httpsport?: string;

    config = {
        autorun: true,
        delay: 10,
        provider: "KOTAKLIVEVIEW" as TServiceKey,
        optionchain: true,
        stockcodes: [
            "NIFTY",
            "CRUDEOIL"
        ]
    };

    constructor(name: string) {
        super(name);
        this.host = process.env.HOST;
        this.httpport = process.env.PORT_HTTP;
        this.httpsport = process.env.PORT_HTTPS;
    }

    async init(https: boolean) {
        this.server = new SocketIO({
            host: this.host, port: https ? this.httpsport : this.httpport,
            protocol: https ? 'https' : 'http'
        });
        this.server!.sio!.on('connection', (s: Socket) => {
            this.connect(s);
        });
        this.server.webServer?.setHandler(this.apiHandler);

        await this.start();
    }

    async start() {
        const statuses = await ConfigService.initializeAll();
        if (statuses?.includes(false)) {
            this.error('Failed to initialize one or more services');
            return;
        }

        //streamer.init();
        this.dataApi = new DataApi();
        this.userdataApi = new UserDataApi();
        this.tradeApi = new TradeApi();
        this.adminApi = new AdminApi();

        this.log(`Initialization complete. Run configuration: ${JSON.stringify(this.config)}`);

        if (this.config.autorun) {
            await setTimeout(this.config.delay * 1000);

            const s = ConfigService.getServiceByName(this.config.provider);
            s.start(this.config.stockcodes, this.config.optionchain);
        }
        this.es = ConfigService.getServiceByName('EVENTSERVICE');
    }

    connect(s: Socket) {
        const appid = s.handshake.auth.appid;
        const mode = s.handshake.auth.mode;

        const as = ConfigService.getServiceByName('AUTHSERVICE') as AuthService;
        const profile = as.validate(appid, mode) as Profile;
        if (!profile) {
            this.error(`app ${appid} not authenticated for mode ${mode}`);
            s.disconnect();
            return;
        }
        profile.socket = s;
        this.registerAuthorizer(s, mode);
        this.registerExitHandlers(profile);
        this.registerDataHandlers(s);
        this.registerFeatureHandlers(profile);

        //streamer.addToUserMap(appid, { socket: s, mode: mode });
        //this.registerHandlers(s, appid, mode);

        const expiries = this.dataApi!.getExpiries({ stockCode: 'NIFTY' });
        this.send(s, 'expiries', expiries.slice(0, 3));

        s.on("error", (err) => {
            this.error(`[Global Error]  Socket ${s.id}:`, err.message);
        });
    }

    private registerAuthorizer(s: Socket, mode: string) {
        s.use(([eventName, ...args], next) => {
            const implementedEvents = s.eventNames();

            if (!implementedEvents.includes(eventName))
                return next(new Error(`Unsupported event: ${eventName}`));

            const auth = ConfigService.getServiceByName('AUTHSERVICE');
            if (!auth.checkAccess(eventName, mode))
                return next(new Error("Unauthorized access to admin resource"));

            next();
        });
    }

    private registerExitHandlers(profile: Profile) {
        const s = profile.socket!;

        s.on("exit", (data: any) => {
            const usergroups = ConfigService.getServiceByName('USERSERVICE');
            usergroups.remove(profile);
            s.emit('exit', 'user initiated');
            s.disconnect();
        });

        s.on("disconnect", (reason: any) => {
            this.log("socket disconnected  " + reason);
            const usergroups = ConfigService.getServiceByName('USERSERVICE');
            usergroups.captureDisconnection(profile);
        });
    }

    private registerDataHandlers(s: Socket) {
        s.on('history', async (request) => {
            this.log("history request " + request.symbols.length);
            let response = '';
            for (const symbol of request.symbols) {
                const history = await this.dataApi!.getHistoricalData(symbol, request.startTime, request.endTime);
                s.emit('history', { symbol: symbol, qA: history });
                response += `${symbol} ${history?.length} `;
            }
            return response;
        });

        s.on('historyv2', async (request) => {
            for (const symbol of request.symbols) {
                await new Promise(async (resolve) => {
                    const qA = await this.dataApi!.getHistory(symbol, request.startTime, request.endTime);
                    this.send(s, 'historyv2', { symbol: symbol, qA: qA });
                    resolve('success');
                });
                await setTimeout(800);
            }
        });

        s.on('expiries', async (stockCode: string) => {
            this.send(s, 'expiries', await this.dataApi!.getExpiries({ stockCode: stockCode }));
        });
    }

    private registerFeatureHandlers(profile: Profile) {
        const usergroups = ConfigService.getServiceByName('USERSERVICE');
        const featuremodes = usergroups.add(profile) as TFeature[];

        if (featuremodes.includes('replay'))
            this.registerReplayHandlers(profile);

        if (featuremodes.includes('view'))
            this.registerViewHandlers(profile);

        if (featuremodes.includes('trade'))
            this.registerTradeHandlers(profile);

        if (featuremodes.includes('admin'))
            this.registerAdminHandlers(profile);
    }

    private registerReplayHandlers(profile: Profile) {
        const s = profile.socket!;

        s.on('session', (startTime: number, speed: number) => {
            this.userdataApi!.session(profile, startTime, speed);
        });

        s.on('subscribev2', (symbols: string[]) => {
            this.userdataApi!.subscribe(profile, symbols);
        });

        s.on('unsubscribev2', (symbols: string[]) => {
            this.userdataApi!.unsubscribe(profile, symbols);
        });

    }

    private registerViewHandlers(profile: Profile) {
        const s = profile.socket!;

        s.on('subscribev2', (symbols: string[]) => {
            this.userdataApi!.subscribe(profile, symbols);
        });

        s.on('unsubscribev2', (symbols: string[]) => {
            this.userdataApi!.unsubscribe(profile, symbols);
        });
    }

    private registerTradeHandlers(profile: Profile) {
        const s = profile.socket!;

        s.on('newordersv2', this.catchAsync(async (orders: any) => {
            this.log('new orders received at apiserver');
            orders.forEach(async (order: any) => {
                let response = await this.tradeApi!.order(profile, order);
                this.log('order state ' + response?.status + ' ' + response?.orderid);
            });
        }, 'newordersv2'));


        s.on('orderbook', async (stockCode: string, cached: boolean = false) => {
            const orderbook = await this.tradeApi!.orderbook(profile, stockCode, cached);
            this.send(s, 'orderbook', orderbook);
        });

        s.on('positions', async (stockCode: string, cf: boolean = true) => {
            const positions = await this.tradeApi!.positions(profile, stockCode, cf);
            this.send(s, 'positions', positions);
        });

        s.on('cancelorder', async (msg: any) => {
            const response = await this.tradeApi!.cancelOrder(profile, msg.orderid);
            this.log('update order ' + msg.action + ' ' + response.status + ' ' + (response.emsg ?? response.orderid));
        });
    }

    private registerAdminHandlers(profile: Profile) {
        const s = profile.socket!;

        s.on('authenticate', this.catchAsync((authcode: string) => {
            const provider = (authcode.length === 6 || authcode === 'tp-kotak-p') ? 'KOTAK' :
                (authcode.length === 8 || authcode === 'tp-icici-p') ? 'ICICI' : null;

            if (provider) {
                return this.adminApi!.authenticate(provider, authcode);
            }
        }, 'authenticate'));
    }

    send(s: Socket, type: string, data: any) {
        s.emit(type, data);
    }
    /*
        private registerHandlers(s: Socket, appid: string, mode: TMode) {
            const profile = ConfigService.getProfile(mode);
    
            if (Object.hasOwn(profile, 'view'))
                apiserver.registerDataRequests(s, appid, mode);
    
            if (Object.hasOwn(profile, 'trade'))
                apiserver.registerTradeRequests(s, appid, mode);
    
            if (Object.hasOwn(profile, 'admin'))
                apiserver.registerAdminRequests(s, appid, mode);
    
            apiserver.registerDisconnectionHandler(s, appid, mode);
            this.registerAuthorizer(s, mode);
        }
    */
    handleHttpRequest(req: IncomingMessage, res: ServerResponse) {
        if (req.url?.startsWith('/redirect'))
            this.handleContentRequest(req, res);
        else if (req.url?.startsWith('/api'))
            this.handleAPIRequest(req, res);
    }

    private handleContentRequest(req: IncomingMessage, res: ServerResponse) {
        if (req.url === ('/redirect/icici.html')) {
            const authcode = new URLSearchParams(req.url?.split('?')[1]).get('apisession') as string;
            this.es!.emit('ext_auth', { provider: 'icici', authcode: authcode });
        }

        const responseType = 'text/html';
        res.writeHead(200, { 'Content-Type': responseType });
        res.end('<!DOCTYPE html><title>Redirect</title><label onclick="window.close()">X</label>', 'utf-8');
    }

    private async handleAPIRequest(req: IncomingMessage, res: ServerResponse) {
        res.setHeader('Content-Type', 'application/json');
        const as = ConfigService.getServiceByName('AUTHSERVICE');
        const headers = req.headers;
        const profile = as.validate(headers['sid'], headers['token']);

        if (profile === undefined) {
            res.writeHead(401);
            res.end(JSON.stringify({ error: 'Unauthorized' }));
        }
        else {
            let wrapper: any;
            if (req.url === '/api/value' && req.method === 'POST') {
                const jsonbody = await this.getRequestBody(req) as { provider: string; };
                wrapper = await this.dataApi?.getValues(jsonbody?.provider);
            }
            else if (req.url === '/api/scrips' && req.method === 'POST') {
                const jsonbody = await this.getRequestBody(req) as { filters: any; };
                wrapper = await this.dataApi?.getScrips(jsonbody?.filters);
            }
            else if (req.url === '/api/history' && req.method === 'POST') {
                const jsonbody = await this.getRequestBody(req) as { request: any; };
                wrapper = await this.dataApi?.getHistory(jsonbody?.request?.symbol, jsonbody?.request?.startTime, jsonbody?.request?.endTime);
            }
            else if (req.url === '/api/expiries' && req.method === 'POST') {
                const jsonbody = await this.getRequestBody(req) as { options: any; };
                wrapper = await this.dataApi?.getExpiries(jsonbody?.options);
            }
            res.writeHead(200);
            res.end(JSON.stringify(wrapper));
        }
    }

    private getRequestBody(req: IncomingMessage) {
        return new Promise((resolve, reject) => {
            let body = '';
            req.on('data', chunk => { body += chunk.toString(); });
            req.on('end', () => {
                try {
                    resolve(body ? JSON.parse(body) : {});
                } catch (err) {
                    reject(err);
                }
            });
        });
    }

    async tearDown(...args: any) {
        this.log("Shutting down .....................");
        const listeners = this.es!.eventer.rawListeners('TEARDOWN');
        return await Promise.all(listeners.map((fn) => fn(...args)));
    }
}