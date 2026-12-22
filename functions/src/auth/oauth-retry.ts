import { onSchedule } from "firebase-functions/v2/scheduler";
import { retryDue } from "./oauth-grants.js";

const worker = (suffix: string) =>
  onSchedule(
    {
      schedule: "every 5 minutes",
      timeoutSeconds: 240,
      maxInstances: 1,
      secrets: [
        "BLUESKY_OAUTH_CLIENT_PRIVATE_KEY" + suffix,
        "OAUTH_SESSION_ENCRYPTION_KEY" + suffix,
      ],
    },
    retryDue,
  );

export const oauthRetry = worker("");
export const oauthRetryStage = worker("_STAGE");
