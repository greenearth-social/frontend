import { canCollect } from "./services/firebase/collection-access";
import "./styles/index.css";

import { setBasePath } from "@awesome.me/webawesome";
import "./components/icon-library";
import { RootStore } from "./stores/root-store";
import type { ServiceProvider } from "./services/service-provider";
import { loadRuntimeConfig } from "./config/runtime-config";
import { createFeedbackService } from "./services/feedback/feedback-service";
import { createAnalyticsService } from "./services/analytics/analytics-service";
import { runtimeConfig as blueskyRuntimeConfig } from "./config";

setBasePath("/");

const useMock = import.meta.env.VITE_USE_MOCK_SERVICES !== "false";

let rootStore: RootStore | null = null;

export function getRootStore(): RootStore | null {
  return rootStore;
}

async function init() {
  const runtimeConfig = await loadRuntimeConfig();
  if (runtimeConfig.blueskyUrls) {
    Object.assign(blueskyRuntimeConfig.blueskyUrls, runtimeConfig.blueskyUrls);
  }
  const analyticsService = await createAnalyticsService(runtimeConfig, useMock ? undefined : canCollect);
  const feedbackService = createFeedbackService(runtimeConfig, useMock ? undefined : canCollect);
  let services: ServiceProvider;

  if (useMock) {
    const { MockAuthService, MockFeedApiService, MockFeedbackRecordService } =
      await import("./services/mock");

    services = {
      authService: new MockAuthService(),
      feedApiService: new MockFeedApiService(),
      analyticsService,
      feedbackService,
      feedbackRecordService: new MockFeedbackRecordService(),
    };
  } else {
    const useEmulators = import.meta.env.VITE_USE_FIREBASE_EMULATORS === "true";
    const { initFirestore, getDb } = await import("./services/firebase/firebase-init");
    if (!useEmulators && runtimeConfig.firestoreDatabase) {
      initFirestore(runtimeConfig.firestoreDatabase);
    }

    const { FirebaseAuthService } = await import(
      "./services/firebase/firebase-auth-service"
    );
    const { FeedApiService } = await import(
      "./services/api/feed-api-service"
    );
    const { FirestoreFeedbackRecordService } = await import(
      "./services/firebase/firestore-feedback-record-service"
    );

    const apiBaseUrl: string = (import.meta.env.VITE_API_BASE_URL as string) || "";

    const authService = new FirebaseAuthService();

    services = {
      authService,
      feedApiService: new FeedApiService(apiBaseUrl, () => authService.getIdToken()),
      analyticsService,
      feedbackService,
      // Emulator locally, otherwise the runtime config's database. Null
      // (no database configured) makes each save fail with a clear error.
      feedbackRecordService: new FirestoreFeedbackRecordService(getDb),
    };
  }

  const root = new RootStore(services);
  rootStore = root;

  await import("./components/app-shell");
}

void init();
