import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "companies",
  pages: [{ path: "topics/:slug/drugs/:drug", file: "web/drug.tsx" }, { path: "hot/:kind/:id", file: "web/research.tsx" }],
  apiPaths: [/^\/api\/ai4s-hot(?:\/(?:models|papers)\/[a-z0-9-]+)?$/, /^\/api\/company-icons\/[a-z0-9-]+$/, /^\/api\/companies\/[a-z0-9-]+\/drugs\/[^/]+$/],
});
