import { ConfigService } from '../../service/config/configservice.js';
import type { Order } from '../../utils/types.js';
import { BrokerTradeServiceImpl } from '../common/t_broker_interface.js';
import { OrderEngine } from '../../service/simulation/trade/orderengine.js';
import { STRATEGYNAMES, STRATEGYTYPES } from '../../service/algo/types.js';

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
        order.sub!.submit_t = Date.now();
        const sOrder = this.adapter!.placeOrder(order);
        return { status: sOrder?.state, orderid: sOrder?.sub!.orderid }
    }

    async cancelOrder(appid: string, order: Order): Promise<any> {
        this.adapter?.cancelOrder(order.sub!.orderid!);
        return { status: order.state, orderid: order.sub!.orderid };
    }

    orderbook(appid: string, stockCode: string, cached: boolean = true): Order[] {
        return (Array.from(this.orders.values()) as Order[]).filter((order: Order) => {
            return order.sub!.appid === appid
                && order.symbol.startsWith(stockCode);
        });
    }

    async positions(appid: string, stockCode: string, cf: boolean): Promise<Order[]> {
        return Promise.resolve<Order[]>([]);
    }

    getUpdatedOrder(local: any, live: any): Order {
        local.sub!.orderid = live.sub!.orderid;
        local.state = live.state;
        local.exec!.filled_q = live.exec!.filled_q;
        local.exec!.pricedAt = live.exec!.pricedAt;
        local.exec!.exec_t = live.exec!.exec_t;

        if (live.state === 'COMPLETED' && live.autosl) {
            local.s_enabled = true;
            local.s_data = {
                source: 'API',
                name: STRATEGYNAMES.SLONLY,
                type: STRATEGYTYPES.ORDER,
                instance: '1',
                autosl: true,
            };
        }
        return local;
    }

    formatOrder(order: any): Order {
        return order as Order;
    }

    findLocalMatch(liveorder: Order): any {
        return this.orders.get(liveorder.sub!.localid!);
    }

    async tearDown(): Promise<any> {

    }
}