import { BrokerImpl } from "./m_broker_interface.js";
import type { Order, TProviderKey } from "../../utils/types.js";
import { ConfigService } from "../../service/config/configservice.js";
import { ResponseManager } from "../../api/response.js";
export abstract class BrokerTradeServiceImpl extends BrokerImpl {

    protected localid: number = 0;
    protected orders: Map<string, Order> = new Map();
    protected respmanager!: ResponseManager;
    protected trade_mode!: TProviderKey;

    protected abstract addListener(): Promise<boolean>;
    protected abstract placeOrder(order: Order, isModify: boolean): Promise<any>;
    protected abstract getUpdatedOrder(local: Order, remote: any): Order;
    protected abstract formatOrder(order: any): Order | undefined;
    protected abstract findLocalMatch(remote: any): Order | undefined;
    abstract orderbook(appid: string, stockCode: string, cached?: boolean): Promise<Order[]> | Order[];
    abstract positions(appid: string, stockCode: string, cf: boolean): Promise<Order[]>;

    constructor(name: string) {
        super(name);
    }

    async init(): Promise<boolean> {
        if (!this.initialized) {
            this.trade_mode = ConfigService.getKeyByFeature(this.name, 'trade') as TProviderKey;
            this.respmanager = ConfigService.getServiceByName('RESPONSEMANAGER') as ResponseManager;

            await this.addListener();
            this.initialized = true;
        }
        return this.initialized;
    }

    async order(appid: string, order: Order) {
        let response: any;
        if (order.sub?.isModify === true) {
            response = this.modifyOrder(appid, order);
        } else {
            response = this.newOrder(appid, order);
        }
        return response;
    }

    getOrders(): Order[] {
        return Array.from(this.orders.values());
    }

    notifyOrder(order: any, notifier: string): void {
        if (notifier === 'HSICLIENT' && ['open', 'complete', 'rejected', 'cancelled'].includes(order.ordSt) ||
            notifier === 'ORDERENGINE' && ['OPENED', 'COMPLETED', 'REJECTED', 'CANCELLED'].includes(order.state)) {

            this.log('order notifcation ' + (order?.ordSt || order?.state) + ' ' + (order?.nOrdNo || order?.orderid));

            let local = this.orders.get(order.nOrdNo || order.orderid!);
            if (local !== undefined)
                local = this.getUpdatedOrder(local, order);
            else
                local = this.getFormattedOrder(order);

            this.respmanager.emitOrder(this.trade_mode!, local);
        }
    }

    private newOrder(appid: string, order: Order): Promise<Order> {
        order.sub!.localid = (this.localid++).toString();
        order.sub!.appid = appid;
        this.orders.set(order.sub!.localid!, order);

        return this.placeOrder(order, false);
    }

    private modifyOrder(appid: string, order: Order): Promise<Order> | undefined {
        const openorder = this.orders.get(order.sub!.orderid!);
        if (openorder !== undefined && ['OPENED', 'SUBMITTED'].includes(openorder.state!))
            return this.placeOrder(order, true);
    }

    private getFormattedOrder(order: any): Order {
        const formattedlive = this.formatOrder(order) as Order;

        let local = this.findLocalMatch(formattedlive) as Order;
        if (local !== undefined)
            local = this.getUpdatedOrder(local, formattedlive);
        else {
            this.orders.set(formattedlive.sub!.orderid!, formattedlive);
            local = formattedlive;
        }
        return local;
    }
}
