import { defineWebModule } from "@aihot/web/modules";

export const companiesWeb = defineWebModule({
  name: "companies",
  topicPage: () => import("./web/block.tsx"),
});
