import { Strategy } from './strategy.js';
import { StrategyManager } from '../stratmanager.js';
import { STRATEGYSTATES, ACTIONS, STRATEGYTYPES, EVALUNITS } from "../types.js";
import type { Order, Quote } from "../../../utils/types.js";
import type { TStrategyName } from "../types.js";

export class ScaledSLTP extends Strategy {

    constructor(instanceid: string, name: TStrategyName, manager: StrategyManager) {
        super(instanceid, name, manager);
    }

    init(order: Order) {
        this.execVars['SYMBOL'] = order.symbol;
    }

    run() {
        if (this.state === STRATEGYSTATES.COMPLETED)
            return;

        this.execVars['MUL_TYPE'] = this.params!.unit === EVALUNITS.POINTS ? 1 : this.params!.unit === EVALUNITS.PERCENT ? 0.01 : 0;
        this.execVars['VALUE'] = this.params!.value;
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

            this.manager.notifyState(this.instanceid);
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
                type: STRATEGYTYPES.ORDER,
                instance: this.instanceid,
                state: STRATEGYSTATES.DEPLOYED,
            }
        };
        this.manager.sendMessage('new_order', order);
    }

    modify(key: string, value: number) {
        return 'NOT_SUPPORTED';
    }
} 