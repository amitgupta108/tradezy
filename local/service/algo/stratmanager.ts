import { STRATEGYNAMES, STRATEGYSTATES, STRATEGYTYPES } from "./types.js";
import { SLONLY_DEFAULT_PARAMS } from './constants.js';
import { Strategy } from './strategies/strategy.js';
import { AutoSL } from './strategies/autosl.js';
import { InstantSL } from './strategies/instantsl.js';
import type { Order, Quote } from "../../utils/types.js";
import type { TStrategyName, TStrategyState, TStrategyType } from "./types.js";
import { UserService } from "../../../common/service.js";
import { ConfigService } from "../config/configservice.js";
import { AlgoInterface } from "./algointerface.js";

export class StrategyManager extends UserService {
    appinterface?: AlgoInterface;
    strategies: Map<string, Strategy> = new Map();
    symbolMap = new Map<string, Strategy[]>();
    activetypes: TStrategyType[] = [STRATEGYTYPES.ORDER];

    constructor(name: string) {
        super(name);
    }

    async init(): Promise<boolean> {
        if (!this.initialized) {
            this.appinterface = ConfigService.getServiceByName('ALGOINTERFACE') as AlgoInterface;

            this.appinterface!.eventer!.on('order', (order: Order, notifier: string) => {
                if (order.s_enabled)
                    this.notifyOrder(order);
            });
            this.appinterface!.eventer!.on('OPT', (quote: Quote) => {
                this.notifyQuote(quote);
            });
            this.initialized = true;
        }
        return Promise.resolve(true);
    }

    sendMessage(eventName: string, message: any) {
        this.appinterface!.eventer!.emit(eventName, message);
    }

    notifyUpdate(instanceid: string, state: TStrategyState) {
        const strategy = this.strategies.get(instanceid);

        if (strategy) {
            for (const s of strategy.symbols!) {
                const list = this.symbolMap.get(s);
                if (!list)
                    this.symbolMap.set(s, [strategy]);
                else
                    list.push(strategy);
            }
            this.log(`Strategy ${instanceid} updated to state ${state}`);
        }
    }

    private notifyOrder(order: Order) {
        if (!order.strg || !this.activetypes.includes(order.strg.type!))
            return;

        let strategy = this.strategies.get(order.strg.instance!);
        if (!strategy) {
            strategy = this.createStrategy(order.strg.instance!, order.strg.name!, order.symbol!);
            if (strategy) {
                strategy.run(SLONLY_DEFAULT_PARAMS);
                this.sendMessage('new_strategy', {
                    instanceid: strategy.instanceid,
                    type: strategy.type,
                    name: strategy.sName,
                    state: strategy.state
                });
            }
        }
        strategy?.onOrder(order);
    }

    private notifyQuote(quote: Quote) {
        this.symbolMap.get(quote.symbol)?.forEach((strategy) => {
            if (strategy.state === STRATEGYSTATES.DEPLOYED)
                strategy.onQuote(quote);
        });
    }

    private createStrategy(instanceid: string, name: TStrategyName, symbol: string): Strategy | undefined {
        let strategy: Strategy;
        if (name === STRATEGYNAMES.SLONLY)
            strategy = new AutoSL(instanceid, STRATEGYTYPES.ORDER, name, this);
        else if (name === STRATEGYNAMES.INSTANTSL)
            strategy = new InstantSL(instanceid, STRATEGYTYPES.ORDER, name, this);
        else
            return;

        strategy.init([symbol]);
        this.strategies.set(strategy.instanceid, strategy);
        this.symbolMap.get(symbol)?.push(strategy);
        return strategy;
    }

    async tearDown(): Promise<boolean> {
        this.strategies.forEach((strategy) => {
            //strategy.stop();
        });
        this.strategies.clear();
        this.symbolMap.clear();
        return true;
    }
}
