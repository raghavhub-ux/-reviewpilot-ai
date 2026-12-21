import json
import unittest

from reviewpilot_eval.providers import (
    BudgetExceededError,
    BudgetGuard,
    GeminiRestProvider,
    ProviderError,
    RateLimiter,
    redact_secrets,
)


SAMPLE_CASE = {
    "id": "RP-PY-01",
    "language": "python",
    "category": "security",
    "code": "x = 1\n",
}


class TestProvidersAndBudget(unittest.TestCase):
    def test_redact_secrets_scrubs_keys(self):
        raw = "Failed with AIzaSyAbCdEfGhIjKlMnOpQrStUv and sk-1234567890abcdef and key=SECRETVALUE99"
        clean = redact_secrets(raw)
        self.assertNotIn("AIzaSy", clean)
        self.assertNotIn("sk-1234", clean)
        self.assertNotIn("SECRETVALUE99", clean)
        self.assertIn("[REDACTED]", clean)

    def test_budget_guard_enforces_request_and_spend_caps(self):
        g = BudgetGuard(max_requests=1, max_spend_usd=0.01)
        g.check_before(0.005)
        g.record(0.005)
        with self.assertRaises(BudgetExceededError):
            g.check_before(0.001)

        g2 = BudgetGuard(max_requests=10, max_spend_usd=0.005)
        with self.assertRaises(BudgetExceededError):
            g2.check_before(0.006)

    def test_gemini_retries_429_and_parses_usage(self):
        calls = {"n": 0}
        sleeps = []

        def fake_http(url, headers, body):
            calls["n"] += 1
            self.assertEqual(headers.get("x-goog-api-key"), "AIzaFakeTestKey123456")
            self.assertNotIn("key=", url)
            if calls["n"] == 1:
                return 429, json.dumps({"error": {"message": "rate limit"}})
            ok_body = {
                "usageMetadata": {"promptTokenCount": 120, "candidatesTokenCount": 80, "thoughtsTokenCount": 20},
                "candidates": [
                    {
                        "finishReason": "STOP",
                        "content": {
                            "parts": [
                                {
                                    "text": json.dumps(
                                        {
                                            "score": 85,
                                            "summary": "Clean enough",
                                            "findings": [],
                                            "timeComplexity": "O(1)",
                                            "spaceComplexity": "O(1)",
                                            "improvedCode": "x = 1\n",
                                        }
                                    )
                                }
                            ]
                        },
                    }
                ],
            }
            return 200, json.dumps(ok_body)

        provider = GeminiRestProvider(
            model="gemini-3.5-flash-lite",
            budget=BudgetGuard(max_requests=5, max_spend_usd=1.0),
            rate_limiter=RateLimiter(max_rpm=100, sleep_fn=lambda _: None),
            api_key="AIzaFakeTestKey123456",
            max_retries=2,
            http_fn=fake_http,
            sleep_fn=sleeps.append,
        )
        resp = provider.review(SAMPLE_CASE)
        self.assertEqual(calls["n"], 2)
        self.assertEqual(len(sleeps), 1)
        self.assertEqual(resp.input_tokens, 120)
        self.assertEqual(resp.output_tokens, 100)  # candidates (80) + thoughts (20)

    def test_gemini_maps_401_without_retry(self):
        calls = {"n": 0}

        def fake_http(url, headers, body):
            calls["n"] += 1
            return 401, "Unauthorized AIzaFakeTestKey123456"

        provider = GeminiRestProvider(
            model="gemini-3.5-flash-lite",
            budget=BudgetGuard(),
            rate_limiter=RateLimiter(max_rpm=100),
            api_key="AIzaFakeTestKey123456",
            max_retries=3,
            http_fn=fake_http,
        )
        with self.assertRaises(ProviderError) as ctx:
            provider.review(SAMPLE_CASE)
        self.assertEqual(ctx.exception.code, "credentials")
        self.assertEqual(calls["n"], 1)
        self.assertNotIn("AIzaFakeTestKey123456", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
