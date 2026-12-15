import { ConfigService } from '../../service/config/configservice.js';
import { BrokerTradeServiceImpl } from '../common/t_broker_interface.js';
import { EXCHANGES } from '../../utils/constants.js';
import { KotakAdapter } from '../clients/kotakadapter.js';
import { KotakHSISocket } from '../clients/hsisocket.js';
import type { Order } from '../../utils/types.js';

export class KotakNeoTradeService extends BrokerTradeServiceImpl {
    notifier?: KotakHSISocket;
    scripstore?: any;
    adapter?: KotakAdapter;

    constructor(name: string) {
        super(name);
    }

    async addListener(): Promise<boolean> {
        this.adapter = await KotakAdapter.getInstance() as any as KotakAdapter;
        this.notifier = await KotakHSISocket.getInstance() as any as KotakHSISocket;

        this.notifier.addListener('order', (msg: any, notifier_name: string) => {
            this.notifyOrder(msg, notifier_name);
        });
        this.scripstore = ConfigService.getServiceByName('SCRIPSTORE');
        return true;
    }

    protected async placeOrder(order: Order, modify = false) {
        const korder = this.toKotakOrder(order);
        const action = modify ? 'modify' : 'order';
        const response = await this.adapter!.post(action, korder);

        if (response.ok) {
            const result = (await response.json());
            order.orderid = result.nOrdNo;
            order.state = result.stat === 'Ok' ? 'SUBMITTED' : 'FAILED';

            return { status: order.state + ' - ' + result.emsg };
        }
        return { staus: 'NOT_PLACED', error: `${response.status}-${response.statusText}` };
    }

    private toKotakOrder(order: any) {
        const neworder = {
            am: 'NO',
            dq: '0',
            mp: '6',
            pf: 'N',
            rt: 'DAY',
            es: EXCHANGES[order.stockCode],
            pc: order.product,
            pr: String(order.lmt_price),
            pt: order.ordertype === 'LMT' ? 'L' : order.ordertype === 'SL-LMT' ? 'SL' : order.ordertype === 'SL-MKT' ? 'SL-M' : 'MKT',
            qt: String(order.quantity),
            tt: order.action,
            tp: String(order.trg_price),
            ts: this.scripstore.findScripByRefKey(order.symbol).tradingSymbol,
        } as any;

        if (order.isModify === true) {
            neworder.no = order.orderid;
            neworder.vd = 'DAY';
            neworder.tk = this.scripstore.findScripByRefKey(order.symbol).token;
        }
        return neworder;
    }

    async cancelOrder(appid: string, orderid: string) {
        const response = await this.adapter!.post('cancel', { on: orderid });
        if (response.ok)
            return (await response.json());

        return { stat: 'NOT_OK', emsg: response.statusText };
    }

    async orderbook(appid: string, stockCode: string, cached: boolean = false): Promise<Order[]> {
        if (cached)
            return this.fetchOrders(appid, stockCode);

        const response = await this.adapter!.get('orderbook');
        if (!response.ok) {
            this.log('error calling orderbook api ' + response.status + ' ' + response.statusText);
            return [];
        }

        const order_json = (await response.json());
        if (order_json.stat === 'Not_Ok') {
            this.log('error fetching orders ' + JSON.stringify(order_json));
            return [];
        }

        const orders = order_json.data;
        return orders.map((order: any) => {
            const odr = this.formatOrder(order);
            this.orders.set(odr.orderid!, odr);
            return odr;
        }).filter((odr: Order) => {
            return odr.symbol!.includes(stockCode);
        }).sort((a: Order, b: Order) => (parseInt(a.orderid!) - parseInt(b.orderid!)));
    }

    private fetchOrders(appid: string, stockCode: string) {
        return Array.from(this.orders.values()).filter((order: Order) => {
            return order.appid === appid
                && order.symbol.includes(stockCode);
        });
    }

    async positions(appid: string, stockCode: string, cf = true) {
        const response = await this.adapter!.get('positions');
        let positions;
        if (response.ok) {
            const position_json = (await response.json());

            if (position_json.stat !== 'Not_Ok') {
                positions = position_json.data;
                return this.formatPositionRecords(positions, stockCode, cf);
            }
            this.log('error fetching positions ' + JSON.stringify(position_json));
            return [];
        }
        this.log('error calling positions api' + response.status + ' ' + response.statusText);
        return [];
    }

    protected getUpdatedOrder(local: any, live: any): Order {
        local.orderid = live.nOrdNo;
        if (live.ordSt === 'complete') {
            local.state = 'COMPLETED';
            local.filled_q = live.fldQty;
            local.pricedAt = live.avgPrc;
            local.exec_t = live.exec_t;
            return local;
        }
        local.state = live.ordSt === 'open' ? 'OPENED' : live.ordSt.toUpperCase();
        return local;
    }

    protected formatOrder(order: any): Order {
        return {
            orderid: order.nOrdNo,
            pricedAt: order.avgPrc,
            lmt_price: order.prc,
            product: order.prod,
            action: order.trnsTp,
            filled_q: order.fldQty,
            quantity: order.qty,
            source: order.ordSrc,
            state: order.ordSt === 'open' ? 'OPENED' : order.ordSt === 'complete' ? 'COMPLETED' : order.ordSt.toUpperCase(),
            ordertype: order.prcTp === 'L' ? 'LMT' : 'MKT',
            symbol: this.scripstore.findScripByKey('tradingSymbol', order.tradingSymbol).symbol
        } as Order
    }

    protected findLocalMatch(liveorder: Order): any {
        let found = this.orders.get(liveorder.orderid!);
        if (found !== undefined)
            return found;

        const local_orders = Array.from(this.orders.values());
        return local_orders.find((order: any) => {
            return order.symbol === liveorder.symbol
                && order.action === liveorder.action
                && order.ordertype === liveorder.ordertype
                && order.quantity === liveorder.quantity
                && order.quantity >= liveorder.filled_q!
                && ((order.state === 'SUBMITTED' && ['OPENED', 'REJECTED'].includes(liveorder.state!))
                    || (order.state === 'OPENED' && ['COMPLETED', 'CANCELLED'].includes(liveorder.state!)));
        });
    }

    formatPositionRecords(positions, stockCode, cf) {
        return positions.filter((p) =>
            (Number(p.cfBuyQty) > 0 || Number(p.cfSellQty) > 0) && stockCode === p.sym)
            .map((fp) => {
                fp.expiry_date = fp.expDt.replaceAll(', 20', '').replaceAll(' ', '').toUpperCase();
                fp.strike_price = fp.stkPrc.replace('.00', '');
                fp.symbol = fp.sym + fp.expiry_date + fp.strike_price + fp.optTp;
                fp.cfBuyAmt = Number(fp.cfBuyAmt); fp.cfSellAmt = Number(fp.cfSellAmt);
                fp.cfBuyQty = Number(fp.cfBuyQty); fp.cfSellQty = Number(fp.cfSellQty);
                fp.pricedAt = fp.cfBuyAmt !== 0 ? fp.cfBuyAmt / fp.cfBuyQty : fp.cfSellAmt / fp.cfSellQty;
                fp.filled_q = fp.cfBuyQty !== 0 ? fp.cfBuyQty : fp.cfSellQty;
                fp.action = fp.cfBuyQty > 0 ? 'BUY' : 'SELL';
                fp.ordertype = 'MKT';
                fp.state = 'completed';
                fp.orderid = -1;

                const { tok: token, sym: stockCode, symbol, pricedAt, filled_q, ordertype, action, state, orderid, ...rest } = fp;

                return { token, stockCode, symbol, pricedAt, filled_q, ordertype, action, state, orderid };
            });
    }

    formatLivePosition(position) {
        const { actId: account, sym: ts, exSeg: ex_segment, prod: product_type, flBuyQty: buyq, flSellQty: sellq, buyAmt: buyAmt,
            sellAmt: sellAmt, posFlg: positionFlag, sqrFlg: squareoffFlag, lotSz: lot_size, multiplier: multiplier, hsUpTm: updateTime } = position;
        return { account, ts, ex_segment, product_type, buyq, sellq, buyAmt, sellAmt, positionFlag, squareoffFlag, lot_size, multiplier, updateTime };
    }

    async tearDown(): Promise<any> {

    }

}