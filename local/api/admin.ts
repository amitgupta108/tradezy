import { Generic } from "../../common/generic.js"
import { ConfigService } from "../service/config/configservice.js";
import type { provider } from "../utils/types.js";

export class AdminApi extends Generic {
    constructor() {
        super('ADMINAPI');
    }

    async authenticate(provider: provider, authcode: string) {
        const service = ConfigService.getAdminService('BROKER_AUTH');
        return service.authenticate(provider, authcode);
    }
}