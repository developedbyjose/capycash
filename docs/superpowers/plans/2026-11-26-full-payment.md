# CapyCash Mascot and Full Payment

Approved spec: conversational proposed plan, November 26, 2026.

- [x] Add transaction-level full-balance confirmation, stale-balance rejection, and double-submit protection. Preserve regular payment edits and backup schema.
- [x] Add Pay in full actions on unpaid bill cards and details. Confirmation has read-only exact remaining amount, editable date, explicit confirmation, cancellation, inline errors. Validate manual amounts on change, reject >remaining and invalid decimal/zero/negative, disable invalid submission.
- [x] Replace summary emoji star with unique generated transparent capybara-wallet-peso illustration; optimize 128/256px, reserve space for text and mark decorative.
- [x] Run domain/database/UI tests, TypeScript and production build, independent review, then publish current private site. Attempt supported browser preview once; report any infrastructure blocker.

Interfaces: savePayment(input: Payment, options?: {requireFullBalance?: boolean}); BalanceChangedError carries current remaining amount. PaymentForm receives fullPayment?: boolean.
Review focus: stale snapshots, multiple tabs, double clicks, editing existing payments, very long balances, keyboard operation.

## Ledger

Pre-flight: shared Payment and integer-centavo types unchanged. Optional save options preserve all existing callers.
Ruling: keep working on existing mvp branch in the dedicated project directory; no other edits present and no new checkout needed.

Task 1 complete: initial stale-full test RED, transaction guard GREEN; concurrent confirmations save once.
Task 2 complete: action/validation tests RED before implementation, GREEN after; live balance and payment-edit tests also pass.
Task 3 complete: custom image generated from the supplied reference; 128/256px transparent PNG derivatives have zero-alpha corners. Original retained in /workspace/generated_images.
Final review: independent reviewer found two Important issues: tablet width compression and dismissal while saving. Tablet featured card now spans a row; pending dismiss test RED then GREEN after all dismiss routes were blocked.
Final verification: npm test -> 29/29; npm run build -> pass; git diff --check -> pass.
Browser QA blocked: no cua_repl tool available this turn. Managed Sites policy forbids alternate browser-control paths. Mobile/tablet/laptop rules inspected statically; actual rendered layout not verified.
Final minor (deferred): when another tab pays a bill in full, the read-only form may announce both the settled state and the zero-amount validation error. Submission remains blocked and no money is changed.
