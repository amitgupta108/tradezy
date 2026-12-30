import { Strategy } from './strategy.js';
import { StrategyManager } from '../stratmanager.js';
import { EVALUNITS, STRATEGYSTATES, STRATEGYTYPES } from "../types.js";
import { DEFAULT_PARAMS } from "../constants.js";
import type { Order, Quote } from "../../../utils/types.js";
import type { TStrategyName, StrategyParams } from "../types.js";

export class InstantSL extends Strategy {

    constructor(instanceid: string, name: TStrategyName, manager: StrategyManager) {
        super(instanceid, name, manager);
    }

    init(order: Order, params?: StrategyParams) {
        this.params = params ? params : DEFAULT_PARAMS[this.sName] as StrategyParams;
        this.orders.set('ORD_1', order);

        if (order.state === 'OPENED' && this.params) 
            this.state = STRATEGYSTATES.INIT;
    }

    run() {
        if (this.state !== STRATEGYSTATES.INIT)
            return;

        this.execVars['MUL_TYPE'] = this.params!.unit === EVALUNITS.POINTS ? 1 : this.params!.unit === EVALUNITS.PERCENT ? 0.01 : 0;
        this.execVars['VALUE'] = this.params!.value;
        this.execVars['STAGE'] = 1;
        this.state = STRATEGYSTATES.DEPLOYED;
    }

    onOrder(order: Order) {
        if (order.strg?.instance === this.instanceid && this.state === STRATEGYSTATES.DEPLOYED) {
            if (order.state === 'COMPLETED') {
                if (this.execVars['STAGE'] === 1) {
                    this.execVars['STAGE'] = 2;
                    this.slOrder(order, 'ORD_2');
                }
                else if (this.execVars['STAGE'] === 2) {
                    this.execVars['STAGE'] = 3;
                    this.orders.set('ORD_2', order);
                    this.state = STRATEGYSTATES.COMPLETED;
                }
            }
            else if (order.state === 'CANCELLED') {
                if (order.sub?.orderid === this.orders.get('ORD_1')?.sub?.orderid) 
                    this.orders.set('ORD_1', order);
                else if (order.sub?.orderid === this.orders.get('ORD_2')?.sub?.orderid) 
                    this.orders.set('ORD_2', order);
                
                this.state = STRATEGYSTATES.COMPLETED;                    
            }
            this.manager.notifyState(this.instanceid);
        }
    }

    onQuote(quote: Quote): void {
        //not required
    }

    private slOrder(order: Order, key: string) {
        this.execVars['SIGN'] = (order.action === 'B') ? -1 : 1;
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
                type: STRATEGYTYPES.ORDER,
                instance: this.instanceid,
                state: STRATEGYSTATES.DEPLOYED,
            }
        };
        this.orders.set(key, newOrder);
        this.manager.sendMessage('new_order', newOrder);
    }

    modify(key: string, value: number) {
        return 'NOT_SUPPORTED';
    }
} 