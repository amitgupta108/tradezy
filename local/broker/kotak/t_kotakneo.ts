import { ConfigService } from '../../service/config/configservice.js';
import { BrokerTradeServiceImpl } from '../common/t_broker_interface.js';
import { EXCHANGES } from '../../utils/constants.js';
import { KotakAdapter } from '../clients/kotakadapter.js';
import { KotakHSISocket } from '../clients/hsisocket.js';
import type { Order } from '../../utils/types.js';
import { STRATEGYNAMES, STRATEGYTYPES } from '../../service/algo/types.js';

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
            order.sub!.orderid = result.nOrdNo;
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
            rt: 'IOC',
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
            const odr = this.formatOrder(order) as Order;
            this.orders.set(odr.sub!.orderid!, odr);
            return odr;
        }).filter((odr: Order) => {
            return odr.symbol!.includes(stockCode);
        }).sort((a: Order, b: Order) => (parseInt(a.sub!.orderid!) - parseInt(b.sub!.orderid!)));
    }

    private fetchOrders(appid: string, stockCode: string) {
        return Array.from(this.orders.values()).filter((order: Order) => {
            return order.sub!.appid === appid
                && order.symbol.includes(stockCode);
        });
    }

    async positions(appid: string, stockCode: string, overnightOnly = true): Promise<Order[]> {
        const response = await this.adapter!.get('positions');
        if (!response.ok) {
            this.log('error calling positions api ' + response.status + ' ' + response.statusText);
            return [];
        }

        const position_json = (await response.json());
        if (position_json.stat === 'Not_Ok') {
            this.log('error fetching positions ' + JSON.stringify(position_json));
            return [];
        }

        const positions = position_json.data;
        return this.positionToOrder(positions, stockCode, overnightOnly);
    }

    handleOrderNotify(type: string = 'LIVE', order: KOrder): Order | undefined {
        if (['open', 'complete', 'rejected', 'cancelled'].includes(order.ordSt)) {
            const formattedlive = this.formatOrder(order);
            const found = this.findLocalMatch(formattedlive);
            if (found)
                this.updateExecDetails(found, formattedlive);
            else
                this.orders.set(formattedlive.sub!.orderid!, formattedlive);
            return found ?? formattedlive;
        }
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

    private formatOrder(order: any): Order {
        return {
            action: order.trnsTp,
            state: order.ordSt === 'open' ? 'OPENED' : order.ordSt === 'complete' ? 'COMPLETED' : order.ordSt.toUpperCase(),
            ordertype: order.prcTp === 'L' ? 'LMT' : 'MKT',
            symbol: this.scripstore.findScripByKey('tradingSymbol', order.trdSym)?.symbol ?? 'NA',
            quantity: order.qty,
            s_enabled: order.sc?.startsWith(STRATEGYNAMES.SLONLY) ? true : false,
            sub: {
                orderid: order.nOrdNo,
                lmt_price: order.prc,
                product: order.prod,
            },
            exec: {
                pricedAt: order.avgPrc,
                filled_q: order.fldQty,
                exec_t: order.exCfmTm,
            },
            strg: {
                source: order.ordSrc,
                type: STRATEGYTYPES.ORDER,
                name: STRATEGYNAMES.SLONLY,
                instance: order.sc
            }
        } as Order
    }

    private findLocalMatch(fLiveOrder: Order): Order {
        const local_orders = Array.from(this.orders.values());

        let found = local_orders.find((order: Order) => {
            return order.sub!.orderid === fLiveOrder.sub!.orderid;
        });
        if (found) return found;

        return local_orders.find((order: Order) => {
            return order.symbol === fLiveOrder.symbol
                && order.action === fLiveOrder.action
                && order.ordertype === fLiveOrder.ordertype
                && order.quantity === fLiveOrder.quantity
                && order.quantity >= fLiveOrder.exec!.filled_q!
                && ((order.state === 'SUBMITTED' && ['OPENED', 'REJECTED'].includes(fLiveOrder.state!))
                    || (order.state === 'OPENED' && ['COMPLETED', 'CANCELLED'].includes(fLiveOrder.state!)));
        }) as Order;
    }

    positionToOrder(positions: any[], stockCode: string, cf: boolean): Order[] {
        const sod = (new Date()).setHours(8, 59, 59) / 1000;

        return positions.filter((p) =>
            cf && ((Number(p.cfBuyQty) > 0 || Number(p.cfSellQty) > 0)) && stockCode === p.sym)
            .map((fp) => {
                fp.cfBuyAmt = Number(fp.cfBuyAmt); fp.cfSellAmt = Number(fp.cfSellAmt);
                fp.cfBuyQty = Number(fp.cfBuyQty); fp.cfSellQty = Number(fp.cfSellQty);

                return {
                    action: fp.cfBuyQty > 0 ? 'B' : 'S',
                    ordertype: 'MKT',
                    state: 'COMPLETED',
                    product: 'NRML',
                    quantity: fp.cfBuyQty !== 0 ? fp.cfBuyQty : fp.cfSellQty,
                    symbol: this.scripstore.findScripByKey('tradingSymbol', fp.trdSym).symbol,
                    exec: {
                        pricedAt: fp.cfBuyAmt !== 0 ? fp.cfBuyAmt / fp.cfBuyQty : fp.cfSellAmt / fp.cfSellQty,
                        filled_q: fp.cfBuyQty !== 0 ? fp.cfBuyQty : fp.cfSellQty,
                        exec_t: sod
                    },
                    sub: {
                        orderid: String(sod),
                    },
                    strg: {
                        instance: String(sod),
                        type: STRATEGYTYPES.ORDER,
                        name: STRATEGYNAMES.OVERNIGHT,
                        source: 'UNKNOWN'
                    }
                } as Order;
            });
    }

    formatLivePosition(position: any) {
        const { actId: account, sym: ts, exSeg: ex_segment, prod: product_type, flBuyQty: buyq, flSellQty: sellq, buyAmt: buyAmt,
            sellAmt: sellAmt, posFlg: positionFlag, sqrFlg: squareoffFlag, lotSz: lot_size, multiplier: multiplier, hsUpTm: updateTime } = position;
        return { account, ts, ex_segment, product_type, buyq, sellq, buyAmt, sellAmt, positionFlag, squareoffFlag, lot_size, multiplier, updateTime };
    }

    async tearDown(): Promise<any> {

    }
}

type KOrder = {
    trnsTp: string,
    ordSt: string,
    prcTp: string,
    trdSym: string,
    qty: string,
    prc: string,
    prod: string,
    nOrdNo: string,
    avgPrc: string,
    fldQty: string,
    exCfmTm: string,
    ordSrc: string,
    sc: string
};