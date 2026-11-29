import { Logger } from "../../../common/logger.js";
import { BrokerImpl } from "./m_broker_interface.js";
import { streamer } from "../../stream.js";
import type { Order, ExOrder } from "../../utils/types.js";

export abstract class BrokerTradeServiceImpl extends BrokerImpl {

    protected counter: number = 0;
    protected orders: Map<string, Order> = new Map();
    abstract placeOrder(order: Order, isModify: boolean): Promise<any>;
    abstract getUpdatedOrder(local: Order, remote: any): Order;
    abstract formatOrder(order: any): Order | undefined;
    abstract findLocalMatch(remote: any): Order | undefined;

    constructor(name: string) {
        super(name);
    }

    async order(appid: string, order: Order) {
        let response: any;
        if (order.isModify === false) {
            response = this.newOrder(appid, order);
        } else {
            response = this.modifyOrder(appid, order);
        }
        return response;
    }

    notifyOrder(order: any): void {
        if (['open', 'complete', 'rejected', 'cancelled'].includes(order.ordSt)) {
            Logger.log('order notifcation ' + order?.ordSt + ' ' + order?.nOrdNo);

            let local = this.orders.get(order.nOrdNo);
            if (local !== undefined)
                local = this.getUpdatedOrder(local, order);
            else
                local = this.getFormattedOrder(order);

            streamer.emitOrders(local);
        }
    }

    private newOrder(appid: string, order: any) {
        order.localid = ++this.counter;
        order.submit_t = Date.now();
        order.appid = appid;
        this.orders.set(order.localid, order);

        return this.placeOrder(order, false);
    }

    private modifyOrder(appid: string, order: any) {
        const openorder = this.orders.get(order.orderid);
        if (openorder !== undefined && ['OPENED', 'SUBMITTED'].includes(openorder.state!))
            return this.placeOrder(order, true);
    }

    private getFormattedOrder(order: any): Order {
        const formattedlive = this.formatOrder(order) as Order;

        let local = this.findLocalMatch(formattedlive) as Order;
        if (local !== undefined)
            local = this.getUpdatedOrder(local, formattedlive);
        else {
            this.orders.set(formattedlive.orderid!, formattedlive);
            local = formattedlive;
        }
        return local;
    }

    async placeStopLossOrder(order: ExOrder) {
        const neworder = structuredClone(order);
        const trg_delta = 3;
        const lmt_delta = 1;

        neworder.autosl = false;
        neworder.ordertype = 'SL-LMT';
        neworder.trg_price = neworder.pricedAt + trg_delta;
        neworder.lmt_price = neworder.pricedAt + trg_delta + lmt_delta;
        neworder.action = neworder.action === 'B' ? 'S' : 'B';
        neworder.quantity = order.filled_q;
        neworder.state = 'NEW';

        return this.order(order.appid!, neworder);
    }
}
