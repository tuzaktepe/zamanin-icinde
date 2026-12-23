import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.tuzaktepe.zamaninicinde",
  appName: "Zamanın İçinde",
  webDir: "dist-mobile",
  backgroundColor: "#f6f7f8",
  server: {
    androidScheme: "https",
  },
};

export default config;
