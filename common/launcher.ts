import { Generic } from "./generic.js";

export class Launcher extends Generic {
    static apps: Array<any> = [];
    static counter = 0;

    static async launch(active_apps: { [key: string]: boolean }): Promise<number> {
        if (active_apps.webhttp) {
            const { WebApp } = await import('../apps/webapp.js');
            const app_1 = new WebApp("WEBHTTP") as any;
            this.apps.push(app_1);
            await app_1.init(false);
            this.counter++;
        }

        if (active_apps.webhttps) {
            const { WebApp } = await import('../apps/webapp.js');
            const app_2 = new WebApp("WEBHTTPS") as any;
            this.apps.push(app_2);
            await app_2.init(true);
            this.counter++;
        }

        if (active_apps.serverapp) {
            const { ServerApp } = await import('../apps/serverapp.js');
            const app_3 = new ServerApp("SERVERAPP") as any;
            this.apps.push(app_3);
            await app_3.init();
            this.counter++;
        }

        if (active_apps.subprocess) {
            const { ProcessApp } = await import('../apps/workerapp.js');
            const app_4 = new ProcessApp('PROCESSAPP') as any;
            this.apps.push(app_4);
            await app_4.init();
            this.counter++;
        }
        return this.counter;
    }

    static async shutdown(signal: string) {
        Launcher.log("Shutdown request for ");

        setTimeout(() => {
            Launcher.error("Forced shutdown due to timeout.");
            process.exit(1);
        }, 60000);

        try {
            for (const app of this.apps) {
                const responses = await app.tearDown();
                Launcher.log("Tear down response for app " + app.name + ": " + JSON.stringify(responses));
            }
        } catch (exception) {
            Launcher.error('Failed to tear down app ' + exception);
        }
        Launcher.log("All Socket.IO connections cleared and HTTP server closed.");
        process.exit(0);
    }
}