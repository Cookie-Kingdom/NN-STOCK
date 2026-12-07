import type { Values } from "@/lib/store";

/** The fields an income, expense or payable note must have (`mustFill`), filled with plain
 *  values, under what a test gives. A field whose `when` does not hold (payer, qty, channel) is
 *  not saved. */
export const filled = (
  kind: "expense" | "income" | "payable",
  values: Values,
): Values =>
  kind === "payable"
    ? { itemType: "อื่นๆ", item: "ค่าซ่อม", amount: "1000", ...values }
    : kind === "expense"
      ? {
          source: "transfer",
          payer: "พี่หญิง",
          itemType: "อื่นๆ",
          item: "ค่าเบ็ดเตล็ด",
          amount: "100",
          qty: "1",
          purpose: "company",
          warehouse: "central",
          ...values,
        }
      : {
          incomeType: "other",
          reference: "RC-TEST",
          item: "อื่นๆ",
          amount: "100",
          purpose: "company",
          ...values,
        };
