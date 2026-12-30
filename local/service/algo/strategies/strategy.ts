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
    VALUE: number;
};
export abstract class Strategy extends Generic {
    manager: StrategyManager;
    instanceid: string;
    sName: TStrategyName;
    state: TStrategyState;
    symbols?: string[];
    params?: StrategyParams;
    orders = new Map<string, Order>();
    execVars = {} as TExecVars;

    constructor(instanceid: string, name: TStrategyName, parent: StrategyManager) {
        super(instanceid);
        this.instanceid = instanceid;
        this.manager = parent;
        this.sName = name;
        this.state = STRATEGYSTATES.NEW;
    }
    
    abstract init(order: Order): void;
    abstract run(): void;
    abstract onOrder(order: Order): void;
    abstract onQuote(quote: Quote): void;
    abstract modify(key: string, value: number): string;
} 