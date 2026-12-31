const f = (id: string, type: string, optional = false) => ({ id, type, optional });

export const operationsCatalog = [
  { key: "project", title: "Projects", group: "Trade", fields: [f("description", "text", true)] },
  { key: "contract", title: "Contracts", group: "Trade", fields: [f("party", "@party"), f("terms", "text")] },
  { key: "movement", title: "Stock movements", group: "Operations", fields: [f("kind", "receipt/issue/transfer"),
    f("item", "@item"), f("variant", "@variant", true), f("origin", "@location", true),
    f("destination", "@location", true), f("occurred", "date"), f("quantity", "positive")] },
  { key: "recipe", title: "Recipe lines", group: "Operations", fields: [f("output", "@item"),
    f("input", "@item"), f("quantity", "positive")] },
  { key: "reservation", title: "Stock reservations", group: "Operations", fields: [f("line_ref", "@line"),
    f("location", "@location"), f("starts", "date"), f("ends", "date", true), f("quantity", "positive")] },
] as const;
