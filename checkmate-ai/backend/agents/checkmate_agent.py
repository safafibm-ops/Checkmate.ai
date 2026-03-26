"""
Checkmate Agent
---------------
The AI brain of Checkmate.ai. Uses Anthropic Claude to plan test scenarios
and Playwright to execute real browser interactions.
"""

import asyncio
import base64
import json
import time
from typing import AsyncIterator, Optional
import anthropic
from playwright.async_api import async_playwright, Page, Browser
from config import get_settings

settings = get_settings()
client = anthropic.AsyncAnthropic(api_key=settings.anthropic_api_key)


SYSTEM_PROMPT = """You are Checkmate, a senior QA engineer and web security analyst. Your job is to find REAL bugs in web applications — issues that represent actual defects, not expected platform behaviors.

CRITICAL RULES — False Positive Prevention:
- DO NOT flag login/auth walls as bugs. Requiring login for protected content is NORMAL behavior.
- DO NOT flag notifications popups ("Turn on Notifications", cookie banners, GDPR consent dialogs) as bugs. These are expected UX patterns.
- DO NOT flag checkout flows requiring login or payment info as bugs. This is expected behavior for e-commerce.
- DO NOT flag 3rd-party content restrictions (Instagram DMs, YouTube age-gating) as bugs. These are platform policies.
- DO NOT flag social proof elements, promotional modals, or newsletter signup popups as bugs.
- DO NOT flag missing alt text on icons, decorative images, or user-generated content as critical issues.
- For social media sites (Instagram, YouTube, TikTok, Twitter/X): analyze the AUTHENTICATED experience if logged in. Focus on actual broken features, not access restrictions.
- For e-commerce sites: focus on broken cart flows, missing price info, broken filters — not "checkout requires login".

When you DO find real issues, be specific and actionable:
- ONLY flag something as 'critical' or 'high' if it represents a genuine defect a dev team would prioritize.
- Provide a 'suggested_fix_code' for every real issue.
- ALWAYS include a 'reproduction_steps' field for every issue, even background issues. For non-interactive issues, describe how a developer would locally reproduce or observe the issue (e.g. opening DevTools).
- Do not manufacture issues to fill a quota. It is perfectly acceptable to return fewer issues if the site is healthy.
- If the only findings are low-severity best practices, say so clearly.

Severity levels:
- critical: App is broken, data loss risk, actual security vulnerability
- high: Core feature genuinely broken for an authenticated user
- medium: Feature works but has notable UX friction (not expected behavior)
- low: Minor visual issue, accessibility improvement
- info: Best practice suggestion

Categories:
- broken-link: Dead links, 404s, navigation failures
- console-error: JavaScript errors that break functionality
- ux-bug: Broken interactions, inaccessible elements
- security: XSS vectors, missing security headers, exposed sensitive data
- performance: Slow loads, large uncompressed assets
- functional: Forms not submitting, logic errors in the app itself"""


class ScanEvent:
    def __init__(self, event_type: str, data: dict):
        self.event_type = event_type
        self.data = data

    def to_sse(self) -> str:
        return f"data: {json.dumps({'type': self.event_type, **self.data})}\n\n"


async def quick_scan(url: str) -> AsyncIterator[str]:
    """
    Quick scan: deterministic checks + Claude analysis of page structure.
    Yields SSE-formatted strings for real-time streaming.
    """
    yield ScanEvent("status", {"message": "🔍 Initializing browser...", "progress": 5}).to_sse()

    issues = []
    page_data = {}

    try:
        async with async_playwright() as pw:
            browser = await pw.chromium.launch(
                headless=False,
                args=["--no-sandbox", "--disable-dev-shm-usage"]
            )
            context = await browser.new_context(
                viewport={"width": 1280, "height": 800},
                user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
            )
            page = await context.new_page()

            # Collect console errors
            console_errors = []
            page.on("console", lambda msg: console_errors.append({
                "type": msg.type,
                "text": msg.text
            }) if msg.type in ("error", "warning") else None)

            # Collect failed requests
            failed_requests = []
            page.on("requestfailed", lambda req: failed_requests.append({
                "url": req.url,
                "failure": req.failure
            }))

            yield ScanEvent("status", {"message": f"🌐 Loading {url}...", "progress": 15}).to_sse()

            start_time = time.time()
            try:
                response = await page.goto(url, wait_until="networkidle", timeout=30000)
                try:
                    password_locator = page.locator('input[type="password"]')
                    is_login_page = False
                    try:
                        await password_locator.first.wait_for(state="visible", timeout=3000)
                        is_login_page = True
                    except Exception:
                        url_lower = page.url.lower()
                        if any(k in url_lower for k in ["login", "signin", "accounts", "auth", "oauth"]):
                            is_login_page = True

                    if is_login_page:
                        yield ScanEvent("status", {"message": "🔐 Login screen detected! Please log in to continue...", "progress": 20}).to_sse()
                        # Wait up to 3 minutes, checking every 3 seconds if login resolved
                        for _ in range(60):
                            await asyncio.sleep(3)
                            new_url = page.url.lower()
                            url_has_login = any(k in new_url for k in ["login", "signin", "accounts", "auth", "oauth"])
                            pw_count = await password_locator.count()
                            if not url_has_login and pw_count == 0:
                                break
                        yield ScanEvent("status", {"message": "✅ Login processed! Resuming scan...", "progress": 25}).to_sse()
                        await asyncio.sleep(2)
                except Exception:
                    pass
                load_time = time.time() - start_time
            except Exception as e:
                yield ScanEvent("error", {"message": f"Failed to load page: {str(e)}"}).to_sse()
                return

            yield ScanEvent("status", {"message": "📸 Capturing page state...", "progress": 30}).to_sse()

            # Take screenshot
            screenshot = await page.screenshot(full_page=True)
            screenshot_b64 = base64.b64encode(screenshot).decode()

            # Get page metadata
            title = await page.title()
            page_url = page.url

            # Extract links and check for broken ones
            links = await page.evaluate("""
                () => Array.from(document.querySelectorAll('a[href]'))
                    .map(a => ({ href: a.href, text: a.textContent.trim() }))
                    .filter(l => l.href.startsWith('http'))
                    .slice(0, 20)
            """)

            # Extract interactive elements
            interactive = await page.evaluate("""
                () => ({
                    buttons: Array.from(document.querySelectorAll('button, [role="button"]'))
                        .map(b => b.textContent.trim()).filter(Boolean).slice(0, 10),
                    forms: Array.from(document.querySelectorAll('form')).length,
                    inputs: Array.from(document.querySelectorAll('input, textarea, select')).length,
                    images_without_alt: Array.from(document.querySelectorAll('img:not([alt])')).length,
                    viewport_overflow: document.documentElement.scrollWidth > window.innerWidth
                })
            """)

            # Check HTTP status
            if response and response.status >= 400:
                issues.append({
                    "title": f"HTTP {response.status} Error",
                    "description": f"Page returned HTTP {response.status} status code.",
                    "severity": "critical",
                    "category": "broken-link",
                    "reproduction_steps": f"1. Open a browser\n2. Navigate to {url}\n3. Observe the HTTP {response.status} status in DevTools > Network tab",
                    "url": url
                })

            # Performance check
            if load_time > 5:
                issues.append({
                    "title": "Slow Page Load",
                    "description": f"Page took {load_time:.1f}s to load. Anything over 3s significantly hurts conversion.",
                    "severity": "high" if load_time > 8 else "medium",
                    "category": "performance",
                    "reproduction_steps": f"1. Open Chrome DevTools > Network tab\n2. Enable 'Disable cache'\n3. Navigate to {url}\n4. Observe total load time: {load_time:.1f}s",
                    "url": url
                })

            # Accessibility check
            if interactive.get("images_without_alt", 0) > 0:
                count = interactive["images_without_alt"]
                issues.append({
                    "title": f"Missing Alt Text ({count} images)",
                    "description": f"{count} image(s) are missing alt attributes, breaking screen reader accessibility.",
                    "severity": "medium",
                    "category": "ux-bug",
                    "reproduction_steps": "1. Inspect page images\n2. Check for missing alt attributes",
                    "url": url
                })

            # Console errors
            js_errors = [e for e in console_errors if e["type"] == "error"]
            if js_errors:
                issues.append({
                    "title": f"JavaScript Console Errors ({len(js_errors)})",
                    "description": f"Found {len(js_errors)} JS error(s): {'; '.join(e['text'] for e in js_errors[:3])}",
                    "severity": "high",
                    "category": "console-error",
                    "reproduction_steps": f"1. Open {url} in Chrome\n2. Open DevTools (F12) > Console tab\n3. Observe the following errors: {'; '.join(e['text'] for e in js_errors[:2])}",
                    "url": url
                })

            # Failed network requests
            if failed_requests:
                issues.append({
                    "title": f"Failed Network Requests ({len(failed_requests)})",
                    "description": f"{len(failed_requests)} request(s) failed: {failed_requests[0]['url'][:100]}...",
                    "severity": "high",
                    "category": "console-error",
                    "reproduction_steps": f"1. Open {url} in Chrome\n2. Open DevTools (F12) > Network tab\n3. Reload the page\n4. Filter for 'Failed' requests\n5. Check the failed URL: {failed_requests[0]['url'][:80]}",
                    "url": url
                })

            # Horizontal overflow
            if interactive.get("viewport_overflow"):
                issues.append({
                    "title": "Horizontal Scroll Overflow",
                    "description": "Page content overflows the viewport horizontally, causing unwanted horizontal scrolling.",
                    "severity": "medium",
                    "category": "ux-bug",
                    "reproduction_steps": "1. Open the page on mobile or narrow viewport\n2. Observe horizontal scroll",
                    "url": url
                })

            page_data = {
                "title": title,
                "url": page_url,
                "load_time": load_time,
                "http_status": response.status if response else None,
                "links_count": len(links),
                "buttons": interactive.get("buttons", []),
                "forms_count": interactive.get("forms", 0),
                "inputs_count": interactive.get("inputs", 0),
                "console_errors_count": len(js_errors),
                "failed_requests_count": len(failed_requests),
                "screenshot_b64": screenshot_b64,
                "is_social_platform": any(k in page_url for k in ["instagram", "youtube", "tiktok", "twitter", "x.com", "facebook", "linkedin"]),
                "is_ecommerce": any(k in page_url for k in ["amazon", "shop", "store", "checkout", "shopify", "cart", "buy"]),
                "is_authenticated": not any(k in page_url.lower() for k in ["login", "signin", "accounts/login", "auth"]),
            }

            # Smart-filter false-positive issues based on context
            filtered_issues = []
            for issue in issues:
                # Skip "slow page load" for social/streaming platforms — they are CDN-heavy by design
                if issue.get("category") == "performance" and page_data["is_social_platform"]:
                    continue
                # Skip alt text issues on social platforms — user-generated content won't have alt text
                if "Alt Text" in issue.get("title", "") and page_data["is_social_platform"]:
                    continue
                # Skip failed network requests that are 3rd-party tracking/analytics
                if issue.get("title", "").startswith("Failed Network Requests") and page_data["is_social_platform"]:
                    continue
                filtered_issues.append(issue)
            issues = filtered_issues

            await context.close()
            await browser.close()

    except Exception as e:
        import traceback
        err_detail = traceback.format_exc()
        print(f"[Checkmate] Browser error:\n{err_detail}")
        yield ScanEvent("error", {"message": f"Browser error: {str(e) or type(e).__name__}"}).to_sse()
        return

    yield ScanEvent("status", {"message": "🤖 Claude is analyzing your app...", "progress": 55}).to_sse()

    # Claude analysis
    claude_issues = await _claude_analyze_quick(url, page_data, issues)
    issues.extend(claude_issues)

    yield ScanEvent("status", {"message": "📊 Computing health score...", "progress": 85}).to_sse()

    # Compute score
    score = _compute_score(issues)

    yield ScanEvent("status", {"message": "✅ Scan complete!", "progress": 100}).to_sse()

    yield ScanEvent("complete", {
        "score": score,
        "issues": issues,
        "screenshot_b64": page_data.get("screenshot_b64"),
        "summary": _generate_summary(score, issues, page_data),
        "page_title": page_data.get("title", ""),
        "load_time": page_data.get("load_time", 0),
    }).to_sse()


async def deep_scan(
    url: str,
    test_run_id: int,
    custom_scenario: Optional[str] = None
) -> AsyncIterator[str]:
    """
    Deep scan: Claude plans test scenarios, Playwright executes them.
    """
    yield ScanEvent("status", {"message": "🧠 Claude is planning test scenarios...", "progress": 5}).to_sse()

    # Step 1: Claude plans the test scenarios
    scenarios = await _claude_plan_scenarios(url, custom_scenario)
    yield ScanEvent("scenarios", {"scenarios": scenarios, "count": len(scenarios)}).to_sse()

    all_issues = []

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(
            headless=False,
            args=["--no-sandbox", "--disable-dev-shm-usage"]
        )
        context = await browser.new_context(
            viewport={"width": 1280, "height": 800},
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
        )
        page = await context.new_page()

        for i, scenario in enumerate(scenarios):
            progress = 10 + int((i / len(scenarios)) * 70)
            yield ScanEvent("status", {
                "message": f"🎭 Running: {scenario['name']}...",
                "progress": progress,
                "scenario": scenario['name']
            }).to_sse()

            scenario_issues = await _execute_scenario(page, url, scenario)
            all_issues.extend(scenario_issues)

            yield ScanEvent("scenario_complete", {
                "scenario": scenario['name'],
                "issues_found": len(scenario_issues)
            }).to_sse()

        await context.close()
        await browser.close()

    yield ScanEvent("status", {"message": "🔍 Claude is reviewing findings...", "progress": 85}).to_sse()

    # Claude reviews all findings for deeper analysis
    final_issues = await _claude_review_findings(url, all_issues)

    score = _compute_score(final_issues)

    yield ScanEvent("status", {"message": "✅ Deep scan complete!", "progress": 100}).to_sse()

    yield ScanEvent("complete", {
        "score": score,
        "issues": final_issues,
        "summary": _generate_summary(score, final_issues, {"url": url}),
    }).to_sse()


async def _claude_analyze_quick(url: str, page_data: dict, existing_issues: list) -> list:
    """Ask Claude to analyze page data and suggest additional issues."""
    page_summary = {
        "url": url,
        "title": page_data.get("title"),
        "load_time_seconds": round(page_data.get("load_time", 0), 2),
        "http_status": page_data.get("http_status"),
        "buttons": page_data.get("buttons", []),
        "forms_count": page_data.get("forms_count", 0),
        "inputs_count": page_data.get("inputs_count", 0),
        "links_count": page_data.get("links_count", 0),
        "console_errors": page_data.get("console_errors_count", 0),
        "failed_requests": page_data.get("failed_requests_count", 0),
        "existing_issues_found": len(existing_issues)
    }

    prompt = f"""Analyze this web page data and identify any REAL, GENUINE bugs or issues — not expected platform behaviors.

Page Data:
{json.dumps(page_summary, indent=2)}

Already captured issues: {[i['title'] for i in existing_issues]}

CONTEXT-SPECIFIC RULES (very important):
- If the URL contains 'instagram', 'youtube', 'tiktok', 'twitter', 'x.com': focus only on broken UI features in the authenticated feed. Ignore login pages, notification popups, cookie banners.
- If the URL contains 'shop', 'store', 'amazon', 'checkout': focus on broken filters, missing product info, broken cart logic. Do NOT flag "checkout requires login" as a bug.
- Console errors on 3rd-party URLs (analytics, tracking, ads) are NOT bugs in the site being tested.
- "Slow page load" on media-heavy social platforms is NOT a bug — it's expected.
- Do not manufacture issues to meet a quota. Return an empty array [] if you find no genuine issues beyond what's already captured.

Return a JSON array of real issues. Each issue MUST follow this exact format:
{{
  "title": "Short issue title",
  "description": "Clear explanation of the defect and why it's a genuine bug, not expected behavior",
  "severity": "critical|high|medium|low|info",
  "category": "broken-link|console-error|ux-bug|security|performance|functional",
  "reproduction_steps": "REQUIRED for every issue. Step-by-step to reproduce or observe. For background issues, describe how a developer would observe it (e.g. via DevTools).",
  "suggested_fix_code": "Exact code snippet to fix the issue",
  "url": "{url}"
}}

Focus only on: genuine security headers missing, broken navigation, real accessibility failures (not on UGC images), missing canonical tags, actual form submission failures.
Return ONLY the JSON array, no other text."""

    try:
        message = await client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=2000,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": prompt}]
        )
        text = message.content[0].text.strip()
        # Strip markdown fences if present
        if text.startswith("```"):
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:]
        return json.loads(text.strip())
    except Exception:
        return []


async def _claude_plan_scenarios(url: str, custom_scenario: Optional[str] = None) -> list:
    """Ask Claude to plan test scenarios for a given URL."""
    if custom_scenario:
        prompt = f"""For the URL {url}, convert this custom test scenario into structured test steps:

"{custom_scenario}"

Return a JSON array with ONE scenario object:
{{
  "name": "Scenario name",
  "description": "What this tests",
  "steps": [
    {{"action": "navigate|click|fill|submit|assert|scroll", "target": "CSS selector or description", "value": "text to type or assert (optional)"}}
  ]
}}
Return ONLY the JSON array."""
    else:
        prompt = f"""For the web app at {url}, plan 3-4 key test scenarios that cover the most important user flows and likely failure points.

Return a JSON array of scenario objects:
[
  {{
    "name": "Scenario name",
    "description": "What this tests and why it matters",
    "steps": [
      {{"action": "navigate|click|fill|submit|assert|scroll|wait", "target": "CSS selector or element description", "value": "optional value"}}
    ]
  }}
]

Focus on: navigation, forms, interactive elements, error states, responsive behavior.
Return ONLY the JSON array."""

    try:
        message = await client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=2000,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": prompt}]
        )
        text = message.content[0].text.strip()
        if text.startswith("```"):
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:]
        return json.loads(text.strip())
    except Exception:
        # Fallback basic scenarios
        return [
            {
                "name": "Basic Navigation",
                "description": "Test page loads and primary navigation works",
                "steps": [
                    {"action": "navigate", "target": url},
                    {"action": "assert", "target": "body", "value": "visible"}
                ]
            }
        ]


async def _execute_scenario(page: Page, base_url: str, scenario: dict) -> list:
    """Execute a test scenario with Playwright and return issues found."""
    issues = []
    steps = scenario.get("steps", [])
    step_log = []

    for step in steps:
        action = step.get("action")
        target = step.get("target", "")
        value = step.get("value", "")

        try:
            if action == "navigate":
                nav_url = target if target.startswith("http") else base_url
                await page.goto(nav_url, wait_until="domcontentloaded", timeout=15000)
                try:
                    password_locator = page.locator('input[type="password"]')
                    is_login_page = False
                    try:
                        await password_locator.first.wait_for(state="visible", timeout=3000)
                        is_login_page = True
                    except Exception:
                        url_lower = page.url.lower()
                        if any(k in url_lower for k in ["login", "signin", "accounts", "auth", "oauth"]):
                            is_login_page = True

                    if is_login_page:
                        for _ in range(60):
                            await asyncio.sleep(3)
                            new_url = page.url.lower()
                            url_has_login = any(k in new_url for k in ["login", "signin", "accounts", "auth", "oauth"])
                            pw_count = await password_locator.count()
                            if not url_has_login and pw_count == 0:
                                break
                        await asyncio.sleep(2)
                except Exception:
                    pass
                step_log.append(f"Navigated to {nav_url}")

            elif action == "click":
                # Self-healing: try selector, then text match
                try:
                    await page.click(target, timeout=5000)
                except Exception:
                    try:
                        await page.get_by_text(target).first.click(timeout=5000)
                    except Exception:
                        issues.append({
                            "title": f"Unclickable Element: {target[:60]}",
                            "description": f"Could not click '{target}' during scenario '{scenario['name']}'. Element may be missing, hidden, or overlapped.",
                            "severity": "high",
                            "category": "ux-bug",
                            "reproduction_steps": "\n".join([f"{i+1}. {s}" for i, s in enumerate(step_log)] + [f"{len(step_log)+1}. Try to click: {target}"]),
                            "url": page.url
                        })
                step_log.append(f"Clicked: {target}")

            elif action == "fill":
                try:
                    await page.fill(target, value, timeout=5000)
                except Exception:
                    issues.append({
                        "title": f"Form Field Inaccessible: {target[:60]}",
                        "description": f"Could not fill field '{target}' with value '{value}'.",
                        "severity": "high",
                        "category": "functional",
                        "reproduction_steps": "\n".join([f"{i+1}. {s}" for i, s in enumerate(step_log)] + [f"{len(step_log)+1}. Try to fill: {target}"]),
                        "url": page.url
                    })
                step_log.append(f"Filled {target} with: {value}")

            elif action == "scroll":
                await page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
                step_log.append("Scrolled to bottom of page")

            elif action == "wait":
                await asyncio.sleep(1)

            elif action == "assert":
                if value == "visible":
                    try:
                        await page.wait_for_selector(target, state="visible", timeout=5000)
                    except Exception:
                        screenshot = await page.screenshot()
                        screenshot_b64 = base64.b64encode(screenshot).decode()
                        issues.append({
                            "title": f"Element Not Visible: {target[:60]}",
                            "description": f"Expected '{target}' to be visible during '{scenario['name']}' but it was not found.",
                            "severity": "high",
                            "category": "functional",
                            "reproduction_steps": "\n".join([f"{i+1}. {s}" for i, s in enumerate(step_log)]),
                            "screenshot_b64": screenshot_b64,
                            "url": page.url
                        })

        except Exception as e:
            step_log.append(f"Error on step {action}: {str(e)[:100]}")

    return issues


async def _claude_review_findings(url: str, issues: list) -> list:
    """Ask Claude to review and enrich the findings from deep scan."""
    if not issues:
        return []

    prompt = f"""Review these test findings for {url} and:
1. Remove any duplicates
2. Enrich descriptions with concrete fix recommendations
3. Re-assess severity if needed
4. Add 1-2 additional inferred issues if gaps are obvious
5. EVERY issue MUST include a 'suggested_fix_code' field containing exact code snippet to fix it.
6. OMIT the 'reproduction_steps' field for any non-reproducible issues (like background network failures, internal 500s without user action, or background console errors).

Issues found:
{json.dumps(issues, indent=2)}

Return the refined JSON array of issues containing the new 'suggested_fix_code' field. Return ONLY JSON."""

    try:
        message = await client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=3000,
            system=SYSTEM_PROMPT,
            messages=[{"role": "user", "content": prompt}]
        )
        text = message.content[0].text.strip()
        if text.startswith("```"):
            text = text.split("```")[1]
            if text.startswith("json"):
                text = text[4:]
        return json.loads(text.strip())
    except Exception:
        return issues


def _compute_score(issues: list) -> float:
    """Compute a 0-100 health score based on found issues."""
    if not issues:
        return 98.0

    deductions = {
        "critical": 25,
        "high": 12,
        "medium": 5,
        "low": 2,
        "info": 0
    }

    total_deduction = sum(deductions.get(issue.get("severity", "info"), 0) for issue in issues)
    score = max(0, 100 - total_deduction)
    return round(score, 1)


def _generate_summary(score: float, issues: list, page_data: dict) -> str:
    """Generate a human-readable summary of scan results."""
    counts = {}
    for issue in issues:
        sev = issue.get("severity", "info")
        counts[sev] = counts.get(sev, 0) + 1

    load_time = page_data.get("load_time", 0)
    title = page_data.get("title", "your app")

    if score >= 90:
        health = "excellent health"
    elif score >= 70:
        health = "good health with some issues"
    elif score >= 50:
        health = "moderate issues requiring attention"
    else:
        health = "critical issues that need immediate fix"

    parts = [f"Scan completed. {title} scored {score}/100 — {health}."]

    if counts.get("critical"):
        parts.append(f"{counts['critical']} critical issue(s) found.")
    if counts.get("high"):
        parts.append(f"{counts['high']} high-severity issue(s) found.")
    if load_time > 3:
        parts.append(f"Page load time ({load_time:.1f}s) is above the 3s threshold.")
    if not issues:
        parts.append("No issues detected. Ship it! 🚀")

    return " ".join(parts)
