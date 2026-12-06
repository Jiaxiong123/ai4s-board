import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "models",
  pages: [{ path: "settings", file: "web/page.tsx" }],
  apiPaths: [/^\/api\/model-settings(?:\/(?:list|save))?$/],
});
