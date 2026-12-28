import { Generic } from '../../../../common/generic.js';
import { StrategyManager } from '../stratmanager.js';
import { STRATEGYSTATES } from "../types.js";
import type { Order, Quote } from "../../../utils/types.js";
import type { TStrategyName, TStrategyState, TStrategyType, StrategyParams } from "../types.js";

type TExecVars = {
    SYMBOL: string,
    STAGE: number,
    POS_OPEN: Order,
    SIGN: number,
    MUL_TYPE: number,
    VALUE: number
}
export abstract class Strategy extends Generic {
    manager: StrategyManager;
    instanceid: string;
    sName: TStrategyName;
    type: TStrategyType;
    state: TStrategyState;
    symbols?: string[];
    params?: StrategyParams;
    orders = new Map<string, Order>()
    execVars = {} as TExecVars;

    constructor(instanceid: string, type: TStrategyType, name: TStrategyName, parent: StrategyManager) {
        super(instanceid);
        this.instanceid = instanceid;
        this.manager = parent;
        this.sName = name;
        this.type = type;
        this.state = STRATEGYSTATES.NEW;
    }

    abstract init(symbols: string[]): void;
    abstract run(params: StrategyParams): void;
    abstract onOrder(order: Order): void;
    abstract onQuote(quote: Quote): void;
}