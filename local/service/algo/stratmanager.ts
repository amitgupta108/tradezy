import { STRATEGYNAMES, STRATEGYSTATES, STRATEGYTYPES } from "./types.js";
import { Strategy } from './strategies/strategy.js';
import { InstantSL } from './strategies/instantsl.js';
import type { Order, Quote } from "../../utils/types.js";
import type { TStrategyType } from "./types.js";
import { UserService } from "../../../common/service.js";
import { ConfigService } from "../config/configservice.js";
import { AlgoInterface } from "./algointerface.js";

export class StrategyManager extends UserService {
    appinterface?: AlgoInterface;
    strategies: Map<string, Strategy> = new Map();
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

    notifyState(instanceid: string) {
        const strategy = this.strategies.get(instanceid);
        if (strategy) 
            this.log(`Strategy ${instanceid} updated to state ${strategy.state}`);
    }

    modifyStrategyInstance(instanceid: string, params: any) {
        const strategy = this.strategies.get(instanceid);
        if (strategy)
            strategy.run();
    }

    private notifyOrder(order: Order) {
        if (!order.strg || !this.activetypes.includes(order.strg.type!))
            return;

        let strategy = this.strategies.get(order.strg.instance!);
        if (strategy) 
            strategy.onOrder(order);
        else 
            this.createStrategy(order);
    }

    private notifyQuote(quote: Quote) {
        this.strategies.values().forEach((strategy) => {
            if (strategy.state === STRATEGYSTATES.DEPLOYED)
                strategy.onQuote(quote);
        });
    }

    private createStrategy(order: Order) {
        let strategy: Strategy;
        if (order.strg?.name === STRATEGYNAMES.INSTANTSL)
            strategy = new InstantSL(order.strg.instance!, order.strg.name!, this);
        else
            return;

        strategy.init(order);
        this.strategies.set(strategy.instanceid, strategy);
        if (strategy?.state === STRATEGYSTATES.INIT) {
            strategy.run();
            this.notifyState(strategy.instanceid);
        }
    }

    async tearDown(): Promise<boolean> {
        this.strategies.forEach((strategy) => {
            //strategy.stop();
        });
        this.strategies.clear();
        return Promise.resolve(true);
    }
}
