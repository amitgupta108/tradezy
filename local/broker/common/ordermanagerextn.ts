import { Logger } from '../../../common/logger.js';
import { ConfigService } from '../../service/config/configservice.mjs';
import { OrderManager } from './ordermanager.mjs';
import type { Order } from '../../utils/types.js';

export class OrderManagerExtn extends OrderManager {

    declare live_order_map: Map<number, Order>;
    constructor() {
        super();
    }

    ts_liveOrderMatching(service_keys: string[], order: any) {
        const live_order = this.formatLiveOrder(order) as Order;
        const found = this.findMatch(service_keys, live_order);
        if (found !== undefined) {
            live_order.appid = found.appid;
            live_order.strategy = found.strategy;
            live_order.submit_t = found.submittime;
            live_order.exec_t = Date.now();
            this.live_order_map.delete(found!.localid!);

            if (found.autosl && live_order.state === 'COMPLETED')
                this.placeStopLossOrder(found)
                    .catch(err => Logger.log('StopLossOrder not placed for order : ' + found.orderid, err));
        }
        console.log('order notifcation ' + order?.ordSt + ' ' + order?.nOrdNo + ' found : ' + found?.orderid);

        this.live_order_map.set(live_order.orderid!, live_order);
        return live_order;
    }

    findMatch(service_keys: string[], live_order: Order): any {
        let found = this.live_order_map.get(live_order.orderid!);
        if (found !== undefined)
            return found;

        const local_orders = Array.from(this.live_order_map.values());
        return local_orders.find((order: any) => {
            return service_keys.includes(order.trade_mode)
                && order.symbol === live_order.symbol
                && order.action === live_order.action
                && order.ordertype === live_order.ordertype
                && order.lmt_price === live_order.lmt_price
                && order.quantity === live_order.quantity
                && order.quantity >= live_order.filled_q!
                && ((order.state === 'SUBMITTED' && ['OPENED', 'REJECTED'].includes(live_order.state!))
                    || (order.state === 'OPENED' && ['COMPLETED', 'CANCELLED'].includes(live_order.state!)));
        });
    }

    formatLiveOrder(order: any): Order {
        let { nOrdNo: orderid, avgPrc: pricedAt, prc: lmt_price, prod: product, sym: stockCode, trnsTp: action,
            fldQty: filled_q, qty: quantity, ordSrc: source, strategyCode: strategy, algid: algoid,
            algCat: algocategory, ...rest } = order;

        let fOrder: Order = {
            orderid, pricedAt, lmt_price, product, stockCode, action, filled_q, quantity, source, strategy, algocategory, algoid
        };

        fOrder.state = (order.ordSt === 'open' ? 'OPENED' : order.ordSt === 'complete' ? 'COMPLETED' : order.ordSt);
        fOrder.ordertype = order.prcTp === 'L' ? 'LMT' : 'MKT';
        const expiry = order.expDt.replaceAll(', 20', '').replaceAll(' ', '').toUpperCase();
        const strike = order.stkPrc.replace('.00', '');
        fOrder.symbol = stockCode + expiry + strike + order.optTp;
        fOrder.mode = 'LIVE';

        return fOrder;
    }

    async placeStopLossOrder(order: any) {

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

        const s = ConfigService.getActiveServiceByMode('trade', order.trade_mode);
        s.placeOrder(order.appid, neworder);
    }
}
