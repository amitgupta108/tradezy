import { ConfigService } from '../../service/config/configservice.mjs';
import type { Order, ExOrder } from '../../utils/types.js';
import { BrokerTradeServiceImpl } from '../common/t_broker_interface.js';
import { OrderEngine } from '../../service/simulation/trade/orderengine.js';

export class TPTradeSimulator extends BrokerTradeServiceImpl {

    adapter?: OrderEngine;
    constructor(name: string) {
        super(name);
        this.counter = 50000;
    }

    async init(): Promise<boolean> {
        if (!this.initialized) {
            this.adapter = ConfigService.getServiceByName('ORDERENGINE') as OrderEngine;
            this.es.addListener('ordersim', (order: Order) => {
                this.notifyOrder(order);
            });

            this.initialized = true;
            return this.initialized;
        }
        return this.initialized;
    }

    async placeOrder(order: Order, isModify: boolean = false): Promise<any> {
        return this.adapter!.placeOrder(order);
    }

    async cancelOrder(appid: string, order: Order): Promise<any> {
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