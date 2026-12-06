import { defineWebModule } from "@aihot/web/modules";
import { IconSparkles } from "@aihot/web/components/icons";
import { L } from "@aihot/web/lib/i18n";

export const modelsWeb = defineWebModule({
  name: "models",
  sidebar: {
    section: L("设置", "Settings"),
    items: [{ to: "/settings", label: L("AI 模型", "AI model"), icon: IconSparkles }],
  },
});
