---
name: prism-design-system
description: Use when designing or reviewing Prism customer prototype screens, inline purchase decisions, prescription recovery and customer-facing handoffs.
---

# Prism customer experience

Start with the customer's pending decision. Identify the saved pair, the information available, who owns the next action and what the customer must confirm.

## Visual foundations

Use Plus Jakarta Sans. Reuse the app tokens in src/design/tokens.css. The warm surface is #FAF8F6, ink #24211F, primary coral #F17143 and selected peach #FFF0E9. Give selected options a visible border and an accessible selected state. Keep filter sheets neutral.

For prescription cards reuse the prescription-step component and stylesheet. Use 17/24 px semibold headings, 13/21 px supporting text, 20 px padding and 12 px gaps. At widths up to 360 px reduce card padding to 16 px. Use a 48 px primary action and keep secondary actions at least 44 px tall. Keep field labels beside values and units, and distinguish right and left eyes.

## Conversation components

- Append the customer's choice as a turn. For analysis, show a short staged status before the reply and respect reduced-motion preferences.
- Show up to three recommendations with real catalogue prices and reasons grounded in the selected preferences. Offer the full count when additional matches exist. Keep measurements in pair detail.
- For a readable sample prescription, present the copied values and ask for confirmation. For a blurry or incomplete sample, identify the unresolved field and retain the chosen pair. Offer another upload, manual entry or human help. Never infer a missing measurement.
- When the customer answers, preserve the original values in the earlier card. Replace spent actions with an outcome. A question about the current step should leave its decision available.
- Distinguish waiting for review from an assigned reviewer. Carry the original document reference, chosen pair, issue and actions attempted into the same thread. Show the reviewer's name when they take ownership.
- Use sample states for simulated analysis and reviewer actions. Confirmation records the customer's comparison against the document.

## Review the result

Walk through a clear sample and a blurry sample on a narrow viewport. Check that the composer leaves the latest action reachable, that the customer can correct the values, and that returning to the thread preserves the selected pair and the history of decisions.
