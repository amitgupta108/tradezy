import { ConfigService } from './service/config/configservice.js';
import { SystemService } from '../common/service.js';
import { streamer } from './stream.js';
import type { TMode } from './utils/types.js';

class APIServer extends SystemService {
    constructor() {
        super('APISERVER');
    }

    async init() {
        if (!this.initialized) {
            this.initialized = true;
        }

        return this.initialized;
    }

    catchAsync(handler: Function, eventName: string) {
        return (...args: any[]) => {
            const rv = handler(...args);
            if (rv instanceof Promise)
                rv.then((response: any) => this.log(eventName + ' ' + (response?.status ?? response)))
                    .catch((error: any) => this.error(eventName + ' ' + error.stack));
            else
                this.log(eventName + ' ' + rv);
        };
    };

    registerDataRequests(s: any, appid: string, mode: TMode) {
        const util_service = ConfigService.getServiceByName('ICICIMARKETDATA');
        const market_service = ConfigService.getActiveServiceByMode('view', mode);

        s.on('startv2', (msg) => {
            if (mode.startsWith('HISTORY'))
                market_service.clientConfigure(appid, msg.simStartTime, '1x');

            market_service.startv2(appid, msg);
        });

        s.on('history', async (request) => {
            this.log("history request " + request.symbols.length);
            let response = '';
            for (const symbol of request.symbols) {
                const history = await util_service.history({ ...request, symbol });
                s.emit('history', { symbol: symbol, qA: history });
                response += `${symbol} ${history?.length} `;
            }
            return response;

        });

        s.on('subscribe', (list) => {
            market_service.subscribe(appid, list, 'subs');
        });

        s.on('unsubscribe', (list) => {
            market_service.subscribe(appid, list, 'unsub');
        });

        s.on('speed', (msg) => {
            if (mode.startsWith('HISTORY'))
                market_service.changeSpeed(appid, msg);
        });

        s.on('stream', (action) => {
            market_service.stream(appid, action);
        });

        s.on('exit', (msg) => {
            market_service.exit(appid);
            streamer.deleteFromUserMap(appid);
            s.emit('exit', 'user initiated');
            s.disconnect();

            this.log('user exited:' + appid);
        });

        s.on('option_chain', (msg) => {
            market_service.option_chain(appid, msg.expiry, msg.action);
        });

        s.on('snapshot', (msg) => {
            market_service.snapshot(appid, msg);
        });
    }

    registerTradeRequests(s, appid, mode) {
        const trading_service = ConfigService.getActiveServiceByMode('trade', mode) as any;

        s.on('neworders', (orders) => {
            this.log('new orders received at apiserver');
            orders.forEach(async (order) => {
                let response = await trading_service.order(appid, order);
                this.log('order state ' + response.status + ' ' + response?.orderid);
            });
        });

        s.on('cancelorder', async (msg) => {
            const response = await trading_service.cancelOrder(appid, msg.orderid);
            this.log('update order ' + msg.action + ' ' + response.status + ' ' + (response.emsg ?? response.orderid))
        });

        s.on('orderbook', async (stockCode) => {
            const orderbook = await trading_service.orderbook(appid, stockCode);
            const cf_positions = await trading_service.positions(appid, stockCode);

            s.emit('orderbook', cf_positions.concat(orderbook));
        });

        s.on('positions', async (stockCode) => {
            s.emit('positions', await trading_service.positions(appid, stockCode));
        });
    }

    registerAdminRequests(s, appid, mode) {
        s.on('scrips', (filters) => {
            const scripstore = ConfigService.getAdminService('SCRIP_STORE');
            const scrips = scripstore.getScrips(filters);
            s.emit('scrips', scrips);
        });

        s.on('authenticate', this.catchAsync((authcode: string) => {

            const provider = (authcode.length === 6 || authcode === 'tp-kotak-p') ? 'KOTAK' :
                (authcode.length === 8 || authcode === 'tp-icici-p') ? 'ICICI' : null;

            if (provider) {
                const service = ConfigService.getAdminService('BROKER_AUTH');
                return service.authenticate(provider, authcode);
            }
        }, 'authenticate'));

        /*
        s.on('subscribe', (list, provider) => {
            const service = ConfigService.getAdminService(mode, 'LIVE_STREAMING');
            service.subscribe(appid, list, provider);
        });

        s.on('unsubscribe', (list, provider) => {
            const service = ConfigService.getAdminService(mode, 'LIVE_STREAMING');
            service.subscribe(appid, list, provider);
        });

        s.on('algo', (action) => {
            const service = ConfigService.getAdminService(mode, 'ALGO_SERVICE');
            return service.run('nse_fo|48704');
        });
        */
    }

    registerDisconnectionHandler(s, appid, mode) {
        s.on("disconnect", (reason) => {
            this.log("socket disconnected  " + reason);
        });
    }

    async tearDown() {
        return true;
    }
}

export const apiserver = new APIServer();