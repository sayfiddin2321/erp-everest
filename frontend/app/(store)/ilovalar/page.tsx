import type { Metadata } from "next";

import { AppsCenter } from "@/features/apps/apps-center";

export const metadata: Metadata = {
  title: "Ilovalarni yuklab olish (APK va Desktop)",
  description: "EVEREST MEBEL ERP — Android APK va Windows Desktop ilovalarini yuklab olish sahifasi.",
};

export default function PublicAppsPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <AppsCenter compactHeader />
    </div>
  );
}
