// What the site's modules add to the web pages (site/modules/index.ts).
import type { WebModule } from "@aihot/web/modules";
import { companiesWeb } from "@aihot/companies/web";
import { modelsWeb } from "@aihot/models/web";

export const WEB_MODULES: readonly WebModule[] = [companiesWeb, modelsWeb];
