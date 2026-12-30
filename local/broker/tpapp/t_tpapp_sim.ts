import { ConfigService } from '../../service/config/configservice.js';
import type { Order } from '../../utils/types.js';
import { BrokerTradeServiceImpl } from '../common/t_broker_interface.js';
import { OrderEngine } from '../../service/simulation/trade/orderengine.js';
import type { PersistenceService } from '../../service/system/persistence.js';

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
        const ps = ConfigService.getServiceByName('PERSISTSERVICE') as PersistenceService;
        const orders = ps?.getData('TP_ORDERS') || {};
        this.log(`TP orders ${orders?.length ?? 0}`);
        return Promise.resolve(true);
    }

    protected async placeOrder(order: Order, isModify: boolean = false): Promise<any> {
        order.state = 'SUBMITTED';
        order.sub!.submit_t = Date.now();
        const sOrder = this.adapter!.placeOrder(order);
        return { status: sOrder?.state, orderid: sOrder?.sub!.orderid };
    }

    async cancelOrder(appid: string, orderid: string): Promise<any> {
        const status = this.adapter?.cancelOrder(orderid!);
        return { status: status, orderid: orderid };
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

    handleOrderNotify(type: string = 'LIVE', order: Order): Order | undefined {
        if (['AWAITED', 'OPENED', 'COMPLETED', 'REJECTED', 'CANCELLED'].includes(order.state)) {
            const formattedlive = this.formatOrder(order);
            const found = this.findLocalMatch(formattedlive);
            if (found)
                this.updateExecDetails(found, formattedlive);
            else
                this.orders.set(formattedlive.sub!.orderid!, formattedlive);
            return found ?? formattedlive;
        }
    }

    private formatOrder(order: any): Order {
        return order as Order;
    }

    private updateExecDetails(local: Order, fLive: Order): Order {
        local.sub!.orderid = fLive.sub!.orderid;
        if (fLive.state === 'COMPLETED') {
            local.exec!.filled_q = fLive.exec?.filled_q;
            local.exec!.pricedAt = fLive.exec?.pricedAt;
            local.exec!.exec_t = fLive.exec?.exec_t;
        }
        return local;
    }

    private findLocalMatch(fLiveOrder: Order): Order {
        return (Array.from(this.orders.values()) as Order[])
            .find((order: Order) => {
                return order.sub!.orderid === fLiveOrder.sub!.orderid;
            }) as Order;
    }

    async tearDown(): Promise<any> {
        const ps = ConfigService.getServiceByName('PERSISTSERVICE') as PersistenceService;
        await ps?.setData('TP_ORDERS', this.orders);
        return Promise.resolve(true);
    }
}