import { InfraService } from "../../../common/service.js";
import { StrategyManager } from "./stratmanager.js";
import type { Order, Quote } from "../../utils/types.js";

export class AlgoController extends InfraService {
    strategyManager?: StrategyManager;

    constructor(name: string) {
        super(name);
    }

    async init(): Promise<boolean> {
        if (!this.initialized) {
            this.strategyManager = new StrategyManager('STRATEGYMANAGER');
            this.initialized = await this.strategyManager.init();
        }
        return this.initialized;
    }

    async tearDown() {
    }
}