
import { BrokerService } from "../../../../common/service.js";
import { KMDClient } from "../../../broker/clients/kmdsocket.js";
import { ConfigService } from "../../config/configservice.js";
import type { EventService } from "../../system/eventservice.js";
import type { Order, Quote } from "../../../utils/types.js";

export class OrderEngine extends BrokerService {
    adapter?: KMDClient;
    orders: Order[] = [];
    pendingSymbols: string[] = [];
    es?: EventService;
    next_orderid: number = 100000;

    constructor(name: string) {
        super(name)
    }

    async init(): Promise<boolean> {
        if (!this.initialized) {
            this.es = ConfigService.getServiceByName('EVENTSERVICE');
            this.adapter = await KMDClient.getInstance() as unknown as KMDClient;
            this.adapter.addListener('OPT', (q: Quote) => {
                this.onQuotes(q);
            });
            this.initialized = true;
        }
        return this.initialized
    }

    getAllOrders(): Order[] {
        return this.orders;
    }

    placeOrder(order: Order): Order {
        order.state = 'OPENED';
        order.sub!.orderid = (this.next_orderid++).toString();
        this.orders.push(order);

        const open = this.orders.filter((o) => o.state === 'OPENED');
        this.pendingSymbols = [...new Set(open.map((o) => o.symbol))];

        this.es?.emit('tp_order', order, this.name);
        return order;
    }

    cancelOrder(orderid: string) {
        const order = this.orders.find((o) => o.sub!.orderid === orderid);
        if (order) {
            order.state = 'CANCELLED';
            this.es?.emit('tp_order', order, this.name);
        }
    }

    private onQuotes(quote: Quote) {
        if (this.pendingSymbols.includes(quote.symbol)) {
            this.executeOrder(quote);
        }
    }

    private openOrders(symbol: string) {
        return this.orders.filter(o => o.symbol === symbol && o.state === 'OPENED');
    }

    private executeOrder(q: Quote) {
        this.openOrders(q.symbol).forEach(order => {
            if (order.ordertype === 'MKT')
                this.executeMktOrder(order, q);
            else if (order.ordertype === 'LMT')
                this.executeLmtOrder(order, q);
            else if (order.ordertype === 'SL-LMT')
                this.executeLMTSL(order, q);
            else if (order.ordertype === 'SL-MKT')
                this.executeMKTSL(order, q);
        });
    }

    private executeMktOrder(order: Order, q: any) {
        if (order.action === 'B' && q.ask[0]?.price > 0) {
            this.trade(order, q.ask[0].price);
        } else if (order.action === 'S' && q.bid[0]?.price > 0) {
            this.trade(order, q.bid[0].price);
        }
    }

    private executeLmtOrder(order: Order, q: any) {
        const price = order.action === 'B' ? q.bid[0].price : q.ask[0].price;
        if (price > 0 && ((order.action === 'B' && price <= order.sub!.lmt_price!) || (order.action === 'S' && price >= order.sub!.lmt_price!))) {
            this.trade(order, price);
        }
    }

    private executeLMTSL(order: Order, q: any) {
        const price = order.action === 'B' ? q.bid[0].price : q.ask[0].price;
        if (price > 0 && ((order.action === 'B' && price <= order.sub!.lmt_price!) || (order.action === 'S' && price >= order.sub!.lmt_price!))) {
            this.trade(order, price);
        }
    }

    private executeMKTSL(order: Order, q: any) {
        const price = order.action === 'B' ? q.bid[0].price : q.ask[0].price;
        if (price > 0 && ((order.action === 'B' && price <= order.sub!.lmt_price!) || (order.action === 'S' && price >= order.sub!.lmt_price!))) {
            this.trade(order, price);
        }
    }

    private trade(order: Order, price: number) {
        order.state = 'COMPLETED';
        order.exec = {
            pricedAt: price,
            filled_q: order.quantity,
            exec_t: Date.now()
        };
        this.es?.emit('tp_order', order, this.name);
    }

    async tearDown() {

    }
}