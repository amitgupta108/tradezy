import { ConfigService } from '../../service/config/configservice.mjs';
import type { Order, ExOrder } from '../../utils/types.js';
import { BrokerTradeServiceImpl } from '../common/t_broker_interface.js';

export class TPTradeSimulator extends BrokerTradeServiceImpl {

    constructor(name: string) {
        super(name);
        this.counter = 50000;
    }

    async init(): Promise<any> {
        if (!this.initialized) {
            this.adapter = ConfigService.getServiceByName('ORDERENGINE');
            this.es.addListener('ordersim', (order: Order) => {
                this.notifyOrder(order);
            });

            this.initialized = true;
            return { status: 'success' }
        }
    }

    placeOrder(order: Order, isModify: boolean = false) {
        return this.adapter.sendOrder(this.name, order);
    }

    cancelOrder(appid: string, order: Order): Order | undefined {
        const found = this.orders.get(order.orderid!);
        if (found !== undefined && found.state === 'OPENED') {
            found.state = 'CANCELLED';
            this.es.emit('ordersim', found);
        }
        else
            console.error('cancellation failed - order not found or not open');

        return found;
    }

    orderbook(appid: string, stockCode: string): Order[] {
        return (Array.from(this.orders.values()) as Order[]).filter((order: Order) => {
            return order.appid === appid
                && order.symbol.startsWith(stockCode);
        });
    }

    positions(appid: string, stockCode: string): any[] {
        return [];
    }

    getUpdatedOrder(local: any, live: any): ExOrder {
        local.filled_q = live.fldQty;
        local.pricedAt = live.avgPrc;
        local.exec_t = live.exec_t;
        return local;
    }

    formatOrder(order: any): ExOrder {
        return order as ExOrder;
    }

    findLocalMatch(liveorder: ExOrder): any {
        return this.orders.get(liveorder.orderid!);
    }

    async tearDown(): Promise<any> {

    }
}