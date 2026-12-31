import type { MessageKey } from "@/i18n/fa";

export const lessons = [
  {
    "title": "Business Modeling",
    "lines": [
      "Meet Harbor & Pine, a fictional outdoor retailer. Its two warehouses supply 24 trade customers. All amounts are in USD. The twelve closed months run from January through December 2025.",
      "In Record type, choose Products & services. Open D01, then inspect D01-BLUE in Variants and Pricing. Find S1 and C01 in Customers & suppliers.",
      "Search M11-SO3 in Invoices and Payments. Subtract its partial receipt. Compare the balance with the due date. Inspect M11-PO0 for the supplier side.",
      "Follow Payroll and FIFO in Expenses & costs, then TERM in Financing facilities, installments and repayments. Check Readiness issues and Import history for stale counts, open balances and row provenance."
    ]
  },
  {
    "title": "Simulation Engine",
    "lines": [
      "Start with 01 · Harbor baseline. This six-month planning exercise begins January 1, 2026, after the 2025 close. It models one product line alongside opening cash, open invoices and loan schedules. It is not a company-wide profit forecast.",
      "Select Scenario → 01 · Harbor baseline → Details. Inspect the input snapshot and period trends. The price comes from D01-BLUE and opening stock from the last warehouse count.",
      "Choose Branch, name the new scenario and change one driver. Save scenario, then Run scenario. Wait for completion before opening Details. Replay repeats the frozen inputs.",
      "Select the branch and compare it with its pinned baseline. Check lost units, operating profit, closing cash and the lowest daily balance. Look for data gaps before drawing conclusions."
    ]
  },
  {
    "title": "Business Intelligence",
    "lines": [
      "Read the 2025 ledger before opening a forecast. Actuals use posted dates. Projections use saved assumptions. This fixed-date exercise is retrospective and cannot prove out-of-sample accuracy.",
      "Use the linked monthly report in USD with CASH selected. Inspect revenue, gross profit and operating profit. Open a KPI to trace invoices, FIFO cost and payroll.",
      "Compare December with November using the date filters. Reconcile receipts and supplier payments with journal cash. Inspect stock, reorder flags, purchases, headcount and reserved packing capacity.",
      "Open Forecasting workspace, choose a completed run and view its forecast. Check the snapshot date and scope. Missing observations are not zero and the six-month projection is separate from history."
    ]
  },
  {
    "title": "Risk & Decision Analysis",
    "lines": [
      "Open Version history → Saved revision → Open revision. Each decision retains the exact runs it compared. Replaying checks the calculation against that evidence.",
      "Open 01 · Price vs volume. Under Edit inputs, change the sensitivity bounds and re-evaluate. Read the break-even bracket and the regret matrix. Regret measures the gap to the best feasible option in each condition.",
      "Inspect 02 for supplier trade-offs and the Pareto frontier, 03 for the maximum expedite premium, and 04 for the same activity with and without BRIDGE. Review sources and replay before saving a selection.",
      "For a counteroffer, edit inputs → Decision economics → Negotiation. Enter the initial and target prices, quantity, dated installments totaling 100%, capacity and liquidity limits. Calculate and apply, then compare profit and downside cash before saving."
    ]
  },
  {
    "title": "AI Decision Assistant",
    "lines": [
      "Live questions require configured runtime AI provider credentials. These are prompts to try, not generated answers. The other exercises work without AI.",
      "Start a conversation. Specify the metric, dates, unit and currency. Answer clarifications with a record code or run ID. Inspect the linked evidence and check the period before relying on a result.",
      "For a change, ask for one absolute driver value. If prompted, choose the frozen 01 · Harbor baseline revision. Verify the target, value and scope in Action preview before confirming, then inspect the new run and audit details."
    ]
  },
  {
    "title": "Practice exercises",
    "lines": [
      "Work from the same frozen baseline in each exercise. Keep original examples intact by creating branches. Record your interpretation before comparing the saved examples."
    ]
  }
] as const satisfies readonly {title:MessageKey;lines:readonly MessageKey[]}[];

export const exercises = [
  [
    "A · Can a higher price offset fewer sales?",
    "Simulation → 01 → Branch → Demand and pricing. Set price to 132 USD instead of 120 and extra demand to 162 instead of 180 per month. Save and run. Compare against 01 and 02.",
    "Compare volume, revenue and operating profit. Demand response is your assumption. Higher unit margin can offset lower sales, while unchanged replenishment can tie up cash.",
    "D01-BLUE list price, D01 cost, M12-D01 stock and the period ledger. In decision 01, test demand from 40 to 200 with a profit target of zero."
  ],
  [
    "B · Should you pay to avoid a late delivery?",
    "Simulation → 01 → Branch → Period changes. Set replenishment to 0 in period 1 and 360 in period 2. Save and run. Compare 04 with 05, where S2 supplies on time at 76 USD per unit.",
    "Trace unfilled demand, stock and the cash trough. A later delivery moves purchase cash outflows and cannot recover earlier lost sales. Compare a freight quote with the ceiling in decision 03.",
    "M08-PO0 and M08-D01 illustrate the prior delay and stockout. Inspect the S1 payment terms and dated events. The separate expedite worksheet assumes 180 USD of delay cost per day."
  ],
  [
    "C · Finance inventory or use internal cash?",
    "Decisions → Version history → 04 → Open revision → Edit inputs. Keep runs 01 and 06, select BRIDGE and test a 9% annual opportunity rate. Evaluate, choose a run, explain your funding choice in Selection rationale and save a new revision.",
    "Within each run compare minimum cash, reserve breaches, fees, interest and present value with and without the loan. Run 06 advances principal, it is not the self-funded case.",
    "Check the BRIDGE draw, six installments, the 6,000 USD early principal payment in 06 and the frozen cash ledger. Reopen your decision and replay it."
  ]
] as const satisfies readonly MessageKey[][];

export const prompts=[
  ["What was invoiced revenue from 2025-01-01 to 2025-12-31 in USD?", "درآمد فروش از ۲۰۲۵/۰۱/۰۱ تا ۲۰۲۵/۱۲/۳۱ به دلار چقدر بود؟"],
  ["Show financing facility code BRIDGE.", "تسهیلات با کد BRIDGE را نشان بده."],
  ["What if price to 132?", "قیمت را به ۱۳۲ دلار برسان."]
];
