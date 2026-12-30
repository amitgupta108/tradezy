
import { BrokerService } from "../../../../common/service.js";
import { KMDClient } from "../../../broker/clients/kmdsocket.js";
import { ConfigService } from "../../config/configservice.js";
import type { EventService } from "../../system/eventservice.js";
import type { Order, ORDERSTATE, Quote } from "../../../utils/types.js";

export class OrderEngine extends BrokerService {
    adapter?: KMDClient;
    orders: Order[] = [];
    pendingSymbols: string[] = [];
    es?: EventService;
    next_orderid: number = 100000;

    constructor(name: string) {
        super(name);
    }

    async init(): Promise<boolean> {
        if (!this.initialized) {
            this.es = ConfigService.getServiceByName('EVENTSERVICE') as unknown as EventService;
            this.es.addListener('TEARDOWN', async () => {
                return await this.tearDown();
            });
            this.adapter = await KMDClient.getInstance() as unknown as KMDClient;
            this.adapter.addListener('OPT', (q: Quote) => {
                this.onQuotes(q);
            });
            const ps = ConfigService.getServiceByName('PERSISTSERVICE');
            const orders = ps?.getData('CURRENT_ORDERS');
            this.log(`Current orders ${orders?.length ?? 0}`);
            this.initialized = true;
        }
        return Promise.resolve(this.initialized);
    }

    getAllOrders(): Order[] {
        return this.orders;
    }

    placeOrder(order: Order): Order {
        order.state = ['LMT', 'MKT'].includes(order.ordertype) ? 'OPENED' : ['SL-LMT', 'SL-MKT'].includes(order.ordertype) ? 'AWAITED' : 'REJECTED';
        if (order.sub!.orderid === undefined)
            order.sub!.orderid = (this.next_orderid++).toString();
        this.orders.push(order);

        const open = this.orders.filter((o) => ['OPENED', 'AWAITED'].includes(o.state));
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
        return (order) ? order.state : 'Order Not Found';
    }

    private onQuotes(quote: Quote) {
        if (this.pendingSymbols.includes(quote.symbol)) {
            this.executeOrders(quote);
            this.executeTriggers(quote);
        }
    }

    private filterOrders(symbol: string, state: ORDERSTATE) {
        return this.orders.filter(o => o.symbol === symbol && o.state === state);
    }

    private executeOrders(q: Quote) {
        this.filterOrders(q.symbol, 'OPENED').forEach(order => {
            if (order.ordertype === 'MKT')
                this.executeMktOrder(order, q);
            else if (order.ordertype === 'LMT')
                this.executeLmtOrder(order, q);
        });
    }

    private executeTriggers(q: Quote) {
        this.filterOrders(q.symbol, 'AWAITED').forEach(order => {
            if (order.ordertype === 'SL-LMT')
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
        if (price > 0 && ((order.action === 'B' && price >= order.sub!.trg_price!) || (order.action === 'S' && price <= order.sub!.trg_price!))) {
            this.triggerSLOrder(order);
        }
    }

    private executeMKTSL(order: Order, q: any) {
        const price = order.action === 'B' ? q.bid[0].price : q.ask[0].price;
        if (price > 0 && ((order.action === 'B' && price >= order.sub!.trg_price!) || (order.action === 'S' && price <= order.sub!.trg_price!))) {
            this.triggerSLOrder(order);
        }
    }

    private triggerSLOrder(order: Order) {
        order.ordertype = order.ordertype === 'SL-LMT' ? 'LMT' : order.ordertype === 'SL-MKT' ? 'MKT' : 'INVALID';
        if (order.ordertype !== 'INVALID')
            this.placeOrder(order);
    }

    private trade(order: Order, price: number) {
        order.state = 'COMPLETED';
        order.exec = {
            pricedAt: price,
            filled_q: order.quantity,
            exec_t: Date.now()
        };
        const open = this.orders.filter((o) => ['OPENED', 'AWAITED'].includes(o.state));
        this.pendingSymbols = [...new Set(open.map((o) => o.symbol))];

        this.es?.emit('tp_order', order, this.name);
    }

    async tearDown(): Promise<boolean> {
        const ps = ConfigService.getServiceByName('PERSISTSERVICE');
        await ps?.setData('CURRENT_ORDERS', this.orders);
        return true;
    }
}