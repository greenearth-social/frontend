import { expect, test } from "@playwright/test";
import { FEEDBACK_COUNTER_FROM, FEEDBACK_MAX_LENGTH } from "../src/constants/feedback";

const THANKS = "Thanks! Sent to the MySky team.";

test("confirms feedback delivery and keeps a failed message available for retry", async ({
  page,
}) => {
  await page.route("**/config.json", (route) =>
    route.fulfill({
      json: {
        environment: "production",
        frontendReleaseSha: "test-sha",
        feedback: {
          mode: "posthog",
          projectKey: "phc_test_project",
          host: "https://posthog.example.invalid",
          surveys: { general: { surveyId: "survey-1", questionId: "question-1" } },
        },
      },
    }),
  );
  let failFirstDelivery: () => void = () => {};
  const firstDelivery = new Promise<void>((resolve) => {
    failFirstDelivery = resolve;
  });
  const submissions: Record<string, unknown>[] = [];
  await page.route("https://posthog.example.invalid/**", async (route) => {
    const request = route.request();
    // SDK product events may be compressed; only the explicit feedback request is JSON.
    if (request.headers()["content-type"] === "application/json") {
      const body = request.postDataJSON() as Record<string, unknown>;
      if (body.event === "survey sent") {
        submissions.push(body);
        if (submissions.length === 1) {
          await firstDelivery;
          await route.fulfill({ status: 503, json: { status: "error" } });
          return;
        }
      }
    }
    await route.fulfill({ json: { status: "Ok" } });
  });

  await page.goto("/#/auth/finish?token=test-token");
  await page.waitForSelector("feed-item-card");
  await page.goto("/#/feedback");
  await expect(page.getByRole("heading", { name: "Tell us" })).toBeVisible();
  const form = page.locator("feedback-form");
  const textarea = form.locator("textarea");
  await textarea.fill("Please keep my feedback until it is received.");
  await form.getByRole("button", { name: "Send" }).click();

  await expect(form.getByRole("button", { name: "Sending…" })).toBeDisabled();
  await expect(textarea).toHaveValue("Please keep my feedback until it is received.");
  await expect(form).not.toContainText("Thanks!");
  failFirstDelivery();
  await expect(form.getByRole("alert")).toContainText(
    "We couldn't confirm your feedback was received.",
  );
  await expect(textarea).toHaveValue("Please keep my feedback until it is received.");

  await form.getByRole("button", { name: "Send" }).click();
  await expect(form).toContainText(THANKS);
  await expect(textarea).toHaveValue("");
  expect(submissions).toHaveLength(2);
  expect(submissions[1]).toMatchObject({
    event: "survey sent",
    distinct_id: "mock-user-1",
    properties: {
      $survey_id: "survey-1",
      $survey_completed: true,
      "$survey_response_question-1": "Please keep my feedback until it is received.",
      surface: "greenearth_web",
      environment: "production",
    },
  });
});

test("previews feedback without contacting PostHog in local test mode", async ({ page }) => {
  const postHogRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("posthog")) postHogRequests.push(request.url());
  });

  await page.goto("/#/auth/finish?token=test-token");
  await page.waitForSelector("feed-item-card");
  await page.goto("/#/feedback");

  const form = page.locator("feedback-form");
  await form.locator("textarea").fill("Please add more topic controls.");
  await form.getByRole("button", { name: "Send" }).click();

  await expect(form).toContainText("Test mode: this feedback was not sent to PostHog.");
  await form.getByText("Preview PostHog payload").click();
  await expect(form.locator("pre")).toContainText('"event": "survey sent"');
  await expect(form.locator("pre")).toContainText('"feed_snapshot_id": "abc123-def456-ghi789"');
  await expect(form.locator("pre")).toContainText('"feed_name": "your-feed"');
  await expect(form.locator("pre")).toContainText('"feedback_context_key": "general:your-feed"');
  await expect(form.locator("pre")).toContainText('"feedback_submission_id":');
  expect(postHogRequests).toEqual([]);

  for (const feed of ["your-feed"]) {
    for (const surface of ["feedback"]) {
      await page.goto(`/#/${surface}/${feed}`);
      await expect(page.locator("feedback-form textarea")).toHaveAttribute(
        "placeholder",
        "Write anything…",
      );
    }
  }
});

for (const width of [320, 960]) {
  test(`counts down to the note limit without sideways scroll at ${String(width)}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.goto("/#/auth/finish?token=test-token");
    await page.waitForSelector("feed-item-card");
    await page.goto("/#/feedback");

    const form = page.locator("feedback-form");
    const textarea = form.locator("textarea");
    const counter = form.locator(".counter");
    const max = FEEDBACK_MAX_LENGTH.toLocaleString("en-US");
    const atLimit = `${max} / ${max} · Limit reached`;

    await textarea.fill("a".repeat(FEEDBACK_COUNTER_FROM - 1));
    await expect(counter).toHaveText("");
    await textarea.fill("a".repeat(FEEDBACK_COUNTER_FROM));
    await expect(counter).toHaveText(
      `${FEEDBACK_COUNTER_FROM.toLocaleString("en-US")} / ${max}`,
    );

    await textarea.fill("a".repeat(FEEDBACK_MAX_LENGTH));
    await expect(counter).toHaveText(atLimit);
    await textarea.press("End");
    await textarea.pressSequentially("bbb");
    await expect(textarea).toHaveValue("a".repeat(FEEDBACK_MAX_LENGTH));
    await expect(counter).toHaveText(atLimit);

    // The page scrolls inside the app's center column, so check it and the document.
    for (const scroller of [page.locator("html"), page.locator(".center-column")]) {
      const overflow = await scroller.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    }
  });
}
