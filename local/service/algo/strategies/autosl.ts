import { Strategy } from './strategy.js';
import { StrategyManager } from '../stratmanager.js';
import { EVALUNITS, STRATEGYSTATES, ACTIONS } from "../types.js";
import type { Order, Quote } from "../../../utils/types.js";
import type { TStrategyName, TStrategyType, StrategyParams } from "../types.js";

export class AutoSL extends Strategy {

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
            if (!this.execVars['POS_OPEN'])
                this.openPosition(order);
            else if (this.execVars['POS_OPEN'])
                this.closePosition(order);

            this.manager.notifyUpdate(this.instanceid, this.state);
        }
    }

    openPosition(order: Order) {
        this.orders.set(order.sub!.orderid!, order);

        if (order.state === 'COMPLETED')
            this.execVars['POS_OPEN'] = order as Order;
        this.execVars['SIGN'] = this.execVars['POS_OPEN'].action === 'B' ? -1 : 1;
    }

    closePosition(order: Order) {
        if (order.s_enabled && order.strg!.instance === this.instanceid) {
            this.orders.set(order.sub!.orderid!, order);

            if (this.execVars['POS_OPEN'].exec!.filled_q === order.exec!.filled_q && this.execVars['POS_OPEN'].action !== order.action) {
                this.execVars['POS_CLOSE'] = order;
                this.state = STRATEGYSTATES.COMPLETED;
            }
        }
    }

    onQuote(quote: Quote) {
        if (this.state === STRATEGYSTATES.DEPLOYED) {
            let slPrice = this.execVars['POS_OPEN'].exec!.pricedAt! + ((this.execVars['MUL_TYPE'] * this.execVars['VALUE']) * this.execVars['SIGN']);
            if ((this.execVars['POS_OPEN'].action === 'B' && quote.ltp < slPrice)
                || (this.execVars['POS_OPEN'].action === 'S' && quote.ltp > slPrice)) {
                if (this.params?.action === ACTIONS.SQUAREOFF)
                    this.newOrder();
            }
        }
    }

    newOrder() {
        let order: Order = {
            symbol: this.execVars['SYMBOL'],
            action: this.execVars['POS_OPEN'].action === 'B' ? 'S' : 'B',
            quantity: this.execVars['POS_OPEN'].exec!.filled_q!,
            ordertype: 'MKT',
            state: 'NEW',
            s_enabled: true,
            sub: {
                appid: this.execVars['POS_OPEN'].sub!.appid!,
                product: this.execVars['POS_OPEN'].sub!.product!,
            },
            strg: {
                source: 'ALGO',
                name: this.sName,
                type: this.type,
                instance: this.instanceid,
                state: STRATEGYSTATES.DEPLOYED,
            }
        }
        this.manager.sendMessage('new_order', order);
    }
}