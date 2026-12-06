// The backend of the site's modules, installed by the api and the worker when they start (site/modules/index.ts).
import type { ServerModule } from "@aihot/backend/modules";
import companies from "@aihot/companies/server";
import models from "@aihot/models/server";

export const SERVER_MODULES: readonly ServerModule[] = [companies, models];
