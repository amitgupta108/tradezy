/*import { ConfigService } from '../../service/config/configservice.js';
import { UserService } from '../../../common/service.js';

export class OrderSimulator extends UserService {
    constructor(name) {
        super(name);
        this.mytradename = this.name;
        this.counter = 50000;
        this.orders = new Map();
    }

    init() {
        if (!this.initialized) {
            this.es = ConfigService.getServiceByName('EVENTSERVICE');

            const partnerservices = ConfigService.getPartnerFeatureServices(this.name, 'trade', 'view');
            partnerservices.forEach(([key, service]) => {
                if (service !== undefined) {
                    const eventname = service.registerPriceFeed(); //eventname is not loaded initially, hence resorting to m.
                    this.es.addListener(key, (q) => {
                        this.orderExecutionSim(key, q);
                    });
                }
            });
            this.initialized = true;
            return { status: 'success' }
        }
    }

    placeOrder(appid, order) {
        const as = ConfigService.getServiceByName('AUTHSERVICE');
        order.view_mode = as.getFeatureModeforApp(appid, 'view');
        order.quantity = order.quantity;
        order.filled_q = 0;
        order.pricedAt = 0;
        order.orderid = ++this.counter;
        order.state = 'opened';
        order.submittime = Date.now();
        this.orders.set(order.orderid, order);

        this.es.emit('ordersim', order);
        return order;
    }

    orderExecutionSim(view_mode, q) {
        const openorders = Array.from(this.orders.values()).filter((order) => {
            return (order.state === 'opened'
                && order.symbol === q.symbol
                && order.view_mode === view_mode);
        });

        if (openorders.length !== 0) {
            openorders.forEach((order) => {
                var executed = false;
                if (order.ordertype === 'MKT')
                    executed = true;
                else if (order.ordertype === 'LMT')
                    if (order.action === 'B' && q.ltp <= order.lmt_price)
                        executed = true;
                    else if (order.action === 'S' && q.ltp >= order.lmt_price)
                        executed = true;

                if (executed) {
                    order.state = 'completed';
                    order.pricedAt = q.ltp;
                    order.filled_q = order.quantity;
                    order.executiontime = Date.now();
                    this.es.emit('ordersim', order);
                }
            });
        }
    }

    cancelOrder(appid, order) {
        const found = this.orders.get(order.orderid);
        if (found !== undefined && found.state === 'opened') {
            found.state = 'cancelled';
            this.es.emit('ordersim', found);
        }
        else
            console.error('cancellation failed - order not found or not open');

        return found;
    }

    orderbook(appid, stockCode) {
        return Array.from(this.orders.values()).filter((order) => {
            return order.appid === appid
                && order.stockCode === stockCode;
        });
    }

    positions(appid, stockCode) {
        return [];
    }

    async teardown() {
        console.log('teardown');
    }
}*/