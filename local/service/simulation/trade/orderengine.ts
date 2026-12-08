
import { BrokerService } from "../../../../common/service.js";
import { KMDClient } from "../../../broker/clients/kmdsocket.js";
import { ConfigService } from "../../config/configservice.mjs";
import type { EventService } from "../../system/eventservice.js";
import type { Order } from "../../../utils/types.js";

export class OrderEngine extends BrokerService {
    adapter?: KMDClient;
    orders: Order[] = [];
    pendingSymbols: string[] = [];
    es?: EventService;

    constructor(name: string) {
        super(name)
    }

    async init(): Promise<boolean> {
        if (!this.initialized) {
            this.es = ConfigService.getServiceByName('EVENTSERVICE');
            this.adapter = await KMDClient.getInstance() as unknown as KMDClient;
            this.adapter.addListener('quote', (q: any) => {
                this.onQuotes(q);
            });
            this.initialized = true;
        }
        return this.initialized
    }

    placeOrder(order: Order) {
        this.orders.push(order);

        const open = this.orders.filter((o) => o.state === 'OPENED');
        this.pendingSymbols = [...new Set(open.map((o) => o.symbol))];
    }

    private onQuotes(quote: any) {
        if (this.pendingSymbols.includes(quote.symbol)) {
            this.executeOrder(quote);
        }
    }

    private executeOrder(q: any) {
        this.openOrders(q.symbol).forEach(order => {
            if (order.ordertype === 'MKT')
                this.executeMktOrder(order, q);
            else if (order.ordertype === 'LMT')
                this.executeLmtOrder(order, q);
        });
    }

    private openOrders(symbol: string) {
        return this.orders.filter(o => o.symbol === symbol && o.state === 'OPENED');
    }

    private executeMktOrder(order: Order, q: any) {
        if (order.action === 'B' && q.sell?.price > 0) {
            this.trade(order, q.sell.price);
        } else if (order.action === 'S' && q.buy?.price > 0) {
            this.trade(order, q.buy.price);
        }
    }

    private executeLmtOrder(order: Order, q: any) {
        const price = order.action === 'B' ? q.buy?.price : q.sell?.price;
        if (price > 0 && ((order.action === 'B' && price <= order.lmt_price!) || (order.action === 'S' && price >= order.lmt_price!))) {
            this.trade(order, price);
        }
    }

    private trade(order: Order, price: number) {
        const trade = {
            symbol: order.symbol,
            pricedAt: price,
            fiiled_q: order.quantity,
            exec_t: Date.now(),
            state: 'COMPELETED'
        };
        this.es?.emit('ordersim', trade);
    }

    async tearDown() {

    }
}