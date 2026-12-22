import { Strategy } from './strategy.js';
import { StrategyManager } from '../stratmanager.js';
import { EVALUNITS, STRATEGYSTATES } from "../types.js";
import type { Order, Quote } from "../../../utils/types.js";
import type { TStrategyName, TStrategyType, StrategyParams } from "../types.js";

export class InstantSL extends Strategy {

    constructor(instanceid: string, type: TStrategyType, name: TStrategyName, parent: StrategyManager) {
        super(instanceid, type, name, parent);
    }

    init(symbols: string[]) {
        this.symbols = symbols;
        this.execVars['SYMBOL'] = this.symbols![0];
    }

    run(params: StrategyParams) {
        if (this.state === STRATEGYSTATES.COMPLETED)
            return;

        this.params = params;
        this.execVars['MUL_TYPE'] = params.unit === EVALUNITS.POINTS ? 1 : params.unit === EVALUNITS.PERCENT ? 0.01 : 0;
        this.execVars['VALUE'] = params.value;
        this.state = STRATEGYSTATES.DEPLOYED;
    }

    onOrder(order: Order) {
        if (this.state !== STRATEGYSTATES.DEPLOYED || !this.symbols?.includes(order.symbol))
            return;

        if (order.state === 'COMPLETED') {
            if (!this.execVars['ORD_SL']) {
                this.state = STRATEGYSTATES.DEPLOYED;
                this.slOrder(order);
                this.manager.notifyUpdate(this.instanceid, this.state);
            }
            else if (this.execVars['ORD_SL'].sub!.orderid! === order.sub!.orderid!) {
                this.execVars['POS_CLOSE'] = order;
                this.state = STRATEGYSTATES.COMPLETED;
                this.manager.notifyUpdate(this.instanceid, this.state);
            }
        }
        else if (order.state === 'OPENED') {
            if (this.state === STRATEGYSTATES.DEPLOYED && order.strg?.instance === this.instanceid) {
                this.execVars['ORD_SL'] = order;
                this.log("Open SL Order - " + order.sub!.orderid!)
            }
        }
    }

    onQuote(quote: Quote): void {
        //not required
    }

    private slOrder(order: Order) {
        let trg_price = order.exec!.pricedAt! + ((this.execVars['MUL_TYPE'] * this.execVars['VALUE']) * this.execVars['SIGN']);
        let lmt_price = trg_price + ((this.execVars['MUL_TYPE'] * this.execVars['VALUE']) * this.execVars['SIGN']);

        let newOrder: Order = {
            symbol: order.symbol!,
            action: order.action === 'B' ? 'S' : 'B',
            quantity: order.exec!.filled_q!,
            ordertype: 'SL-LMT',
            state: 'NEW',
            s_enabled: true,
            sub: {
                appid: order.sub!.appid!,
                product: order.sub!.product!,
                lmt_price: lmt_price,
                trg_price: trg_price
            },
            strg: {
                source: 'ALGO',
                name: this.sName,
                type: this.type,
                instance: this.instanceid,
                state: STRATEGYSTATES.DEPLOYED,
            }
        }
        this.execVars['ORD_SL'] = newOrder;
        this.manager.sendMessage('new_order', newOrder);
    }
}