import { IncomingMessage, ServerResponse } from 'node:http';
import { App } from "./app.js";
import { Socket } from "../common/import.js";
import { SocketIO } from "../common/import.js";
import { apiserver } from "../local/apiserver.js";
import { ConfigService } from "../local/service/config/configservice.js";
import { streamer } from "../local/stream.js";
import { DataApi, UserDataApi } from "../local/api/data.js";
import type { Profile, TMode, TServiceKey } from '../local/utils/types.js';
import type { AuthService } from '../local/service/auth/authservice.js';

export class WebApp extends App {
    server?: SocketIO;
    dataApi?: DataApi;
    apiHandler?: (req: IncomingMessage, res: ServerResponse) => void;
    host?: string;
    httpport?: string;
    httpsport?: string;
    userdataApi?: UserDataApi;

    config = {
        autorun: true,
        delay: 20,
        provider: "KOTAKLIVEVIEW" as TServiceKey,
        optionchain: true,
        stockcodes: [
            "NIFTY",
            "CRUDEOIL"
        ]
    }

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

        streamer.init();
        this.dataApi = new DataApi();
        this.userdataApi = new UserDataApi();

        this.log(`Initialization complete. Run configuration: ${JSON.stringify(this.config)}`);

        if (this.config.autorun) {
            setTimeout(() => {
                const s = ConfigService.getServiceByName(this.config.provider);
                s.start(this.config.stockcodes, this.config.optionchain);
            }, this.config.delay * 1000);
        }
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
        this.registerDataHandlers(s);
        streamer.addToUserMap(appid, { socket: s, mode: mode });
        this.registerHandlers(s, appid, mode);

        this.registerFeatureHandlers(profile);

        s.on("error", (err) => {
            this.error(`[Global Error]  Socket ${s.id}:`, err.message);
        });
    }

    registerFeatureHandlers(profile: Profile) {
        const usergroups = ConfigService.getServiceByName('USERSERVICE');
        const featuremodes = Object.keys(usergroups.add(profile));

        for (const feature of featuremodes) {
            if (feature === 'view')
                this.registerViewHandlers(profile);
        }
    }

    registerViewHandlers(profile: Profile) {
        const s = profile.socket!;

        s.on('subscribev2', (symbols: string[]) => {
            this.userdataApi!.subscribe(profile, symbols);
        });

        s.on('unsubscribev2', (symbols: string[]) => {
            this.userdataApi!.unsubscribe(profile, symbols);
        });
    }

    registerHandlers(s: Socket, appid: string, mode: TMode) {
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

    handleHttpRequest(req: IncomingMessage, res: ServerResponse) {
        if (req.url?.startsWith('/redirect'))
            this.handleContentRequest(req, res);
        else if (req.url?.startsWith('/api'))
            this.handleAPIRequest(req, res);
    }

    send(s: Socket, type: string, data: any) {
        s.emit(type, data);
    }

    async tearDown() {
        this.log("Shutting down .....................");
        await ConfigService.getServiceByName('EVENTSERVICE').triggerImmediate('TEARDOWN');
    }

    private registerDataHandlers(s: Socket) {
        s.on('expiries', async (stockCode: string) => {
            this.send(s, 'expiries', await this.dataApi!.getExpiries({ stockCode: stockCode }));
        });

        s.on('historyv2', async (request) => {
            for (const symbol of request.symbols) {
                const resp = await this.dataApi!.getHistory(symbol, request!.startTime, request!.endTime);
                if (resp.ok)
                    this.send(s, 'historyv2', { symbol: symbol, qA: (await resp.json()).data?.candles || [] });
                else
                    this.log(`historyv2 failed ${symbol} ${resp.status} ${resp.statusText}`);
            }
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

    private handleContentRequest(req: IncomingMessage, res: ServerResponse) {
        if (req.url === ('/redirect/icici.html')) {
            const authcode = new URLSearchParams(req.url?.split('?')[1]).get('apisession') as string;
            const es = ConfigService.getServiceByName('EVENTSERVICE');
            es.emit('ext_auth', { provider: 'icici', authcode: authcode });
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
                const jsonbody = await this.getRequestBody(req) as { provider: string };
                wrapper = await this.dataApi?.getValues(jsonbody?.provider);
            }
            else if (req.url === '/api/scrips' && req.method === 'POST') {
                const jsonbody = await this.getRequestBody(req) as { filters: any };
                wrapper = await this.dataApi?.getScrips(jsonbody?.filters);
            }
            else if (req.url === '/api/history' && req.method === 'POST') {
                const jsonbody = await this.getRequestBody(req) as { request: any };
                wrapper = await this.dataApi?.getHistory(jsonbody?.request?.symbol, jsonbody?.request?.startTime, jsonbody?.request?.endTime);
            }
            else if (req.url === '/api/expiries' && req.method === 'POST') {
                const jsonbody = await this.getRequestBody(req) as { options: any };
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
}