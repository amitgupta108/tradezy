import { ConfigService } from "../service/config/configservice.js";
import { InfraService } from "../../common/service.js";
import { UserService } from "../service/auth/usergroup.js";
import { type TProviderKey } from "../utils/types.js";
import type { Profile, Order } from "../utils/types.js";
import type { EventService } from "../service/system/eventservice.js";

export class ResponseManager extends InfraService {
    usermanager?: UserService;
    es?: EventService;

    constructor(name: string) {
        super(name);
    }

    async init(): Promise<any> {
        if (!this.initialized) {
            this.usermanager = ConfigService.getServiceByName('USERSERVICE') as UserService;
            this.es = ConfigService.getServiceByName('EVENTSERVICE') as EventService;
            this.es.addListener('hb', (message: any) => {
                const msg = { type: 'hb', socket: message.socket };
                this.groupEmit(message.providerkey, msg);
            });
            this.initialized = true;
        }
        return this.initialized;
    }

    emit(appid: string, msg: any) {
        const profile = this.usermanager?.userProfile(appid) as Profile;
        if (profile?.socket?.connected)
            profile.socket.emit(msg.type, msg);
    }

    groupEmit(providerkey: TProviderKey, msg: any): void {
        const profiles = this.usermanager?.getGroupForProvider(providerkey) as Profile[];
        for (const profile of profiles) {
            if (profile.socket.connected)
                profile.socket.emit(msg.type, msg);
        }
    }

    emitOrder(providerkey: TProviderKey, order: Order) {
        const profiles = this.usermanager?.getRecipientProfiles(providerkey, order.sub!.appid!) as Profile[];
        for (const profile of profiles) {
            if (profile.socket.connected)
                profile.socket.emit('order', order);
        }
    }

    async tearDown(): Promise<any> {
        return true;
    }

}