import { ConfigService } from "../service/config/configservice.js";
import { InfraService } from "../../common/service.js";
import { UserService } from "../service/auth/usergroup.js"
import { type TProviderKey } from "../utils/types.js";
import type { Profile, Order } from "../utils/types.js";

export class ResponseManager extends InfraService {
    usermanager?: UserService

    constructor(name: string) {
        super(name)
    }

    async init(): Promise<any> {
        this.usermanager = ConfigService.getServiceByName('USERSERVICE') as UserService;
        return true;
    }

    emit(appid: string, msg: any) {
        const profile = this.usermanager?.userProfile(appid) as Profile;
        if (profile?.socket?.connected)
            profile.socket.emit(msg.type, msg)
    }

    groupEmit(providerkey: TProviderKey, msg: any): void {
        const profiles = this.usermanager?.getGroupForProvider(providerkey) as Profile[];
        for (const profile of profiles) {
            if (profile.socket.connected)
                profile.socket.emit(msg.type, msg)
        }
    }

    emitOrder(providerkey: TProviderKey, order: Order) {
        const profiles = this.usermanager?.getReceipientProfiles(providerkey, order.sub!.appid!) as Profile[];
        for (const profile of profiles) {
            if (profile.socket.connected)
                profile.socket.emit('order', order)
        }
    }

    async tearDown(): Promise<any> {
        return true;
    }

}