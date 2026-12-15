import { ConfigService } from '../../service/config/configservice.js';
import type { Order } from '../../utils/types.js';
import { BrokerTradeServiceImpl } from '../common/t_broker_interface.js';
import { OrderEngine } from '../../service/simulation/trade/orderengine.js';

export class TPTradeSimulator extends BrokerTradeServiceImpl {

    adapter?: OrderEngine;

    constructor(name: string) {
        super(name);
    }

    addListener(): Promise<boolean> {
        this.adapter = ConfigService.getServiceByName('ORDERENGINE') as OrderEngine;
        this.es.addListener('tp_order', (order: Order, notifier: string) => {
            this.notifyOrder(order, notifier);
        });
        return Promise.resolve(true);
    }

    protected async placeOrder(order: Order, isModify: boolean = false): Promise<any> {
        order.state = 'SUBMITTED';
        order.submit_t = Date.now();
        const sOrder = this.adapter!.placeOrder(order);
        return { status: sOrder?.state, orderid: sOrder?.orderid }
    }

    async cancelOrder(appid: string, order: Order): Promise<any> {
        this.adapter?.cancelOrder(order.orderid!);
        return { status: order.state, orderid: order.orderid };
    }

    orderbook(appid: string, stockCode: string, cached: boolean = true): Order[] {
        return (Array.from(this.orders.values()) as Order[]).filter((order: Order) => {
            return order.appid === appid
                && order.symbol.startsWith(stockCode);
        });
    }

    positions(appid: string, stockCode: string): any[] {
        return [];
    }

    getUpdatedOrder(local: any, live: any): Order {
        local.orderid = live.orderid;
        local.state = live.state;
        local.filled_q = live.filled_q;
        local.pricedAt = live.pricedAt;
        local.exec_t = live.exec_t;
        return local;
    }

    formatOrder(order: any): Order {
        return order as Order;
    }

    findLocalMatch(liveorder: Order): any {
        return this.orders.get(liveorder.localid!);
    }

    async tearDown(): Promise<any> {

    }
}