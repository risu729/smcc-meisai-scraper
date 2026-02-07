import { parseString } from "fast-csv";
import { log } from "@clack/prompts";

import * as v from "valibot";
import { DateTime } from "luxon";

const RawCsvRowSchema = v.object({
	date: v.string(), // Col 0: ご利用日 YYYY/MM/DD
	description: v.pipe(v.string(), v.nonEmpty()), // Col 1: ご利用店名
	usageAmount: v.string(), // Col 2: ご利用金額
	paymentMethod: v.string(), // Col 3: 支払区分 1＝1回払い、2＝2回払い、3～＝分割払いの支払回数、リ＝リボ払い（※）、ボ＝ボーナス一括払い　など
	installments: v.string(), // Col 4: 今回回数 今回が何回目のお支払いか
	paymentAmount: v.string(), // Col 5: お支払い金額
	notes: v.array(v.string()), // Col 6: 海外利用/繰上返済など Can be multiple continuation rows
});

type RawCsvRow = v.InferOutput<typeof RawCsvRowSchema>;

const RawTransactionSchema = v.object({
	userName: v.pipe(v.string(), v.nonEmpty()),
	cardName: v.pipe(v.string(), v.nonEmpty()),
	...RawCsvRowSchema.entries,
});

const toInt = v.pipe(
	v.string(),
	v.transform((s) => parseInt(s.replace(/,/g, "") || "0", 10)),
	v.number(),
	v.custom((n) => !Number.isNaN(n), "Invalid number"),
);

function parseNotes(isoDate: string, notes: string[]) {
	let foreignAmount: number | null = null;
	let foreignCurrency: string | null = null;
	let exchangeRate: number | null = null;
	let exchangeDate: string | null = null;
	let prepaymentDate: string | null = null;
	const noteParts: string[] = [];

	const parseFloatClean = (s: string) => parseFloat(s.replace(/,/g, ""));

	for (const noteLine of notes) {
		// Check Foreign Currency
		const foreignMatch = noteLine.match(
			/(?<amount>[\d,.]+)\s+(?<currency>[A-Z]+)\s+(?<rate>[\d,.]+)\s+(?<month>\d{2})\s(?<day>\d{2})/,
		);
		if (foreignMatch?.groups && !foreignAmount) {
			foreignAmount = parseFloatClean(foreignMatch.groups["amount"] || "0");
			foreignCurrency = foreignMatch.groups["currency"] ?? "";
			exchangeRate = parseFloatClean(foreignMatch.groups["rate"] || "0");

			const month = parseInt(foreignMatch.groups["month"] || "0", 10);
			const day = parseInt(foreignMatch.groups["day"] || "0", 10);
			exchangeDate = DateTime.fromISO(isoDate).set({ month, day }).toISODate();
			continue;
		}

		// Check Prepayment
		const prepaymentMatch = noteLine.match(/(?<month>\d+)月(?<day>\d+)日/);
		if (prepaymentMatch?.groups && noteLine.includes("繰上返済")) {
			const m = parseInt(prepaymentMatch.groups["month"] || "0", 10);
			const d = parseInt(prepaymentMatch.groups["day"] || "0", 10);
			prepaymentDate = DateTime.fromISO(isoDate).set({ month: m, day: d }).toISODate();
			continue;
		}

		noteParts.push(noteLine);
	}

	return {
		foreignAmount,
		foreignCurrency,
		exchangeRate,
		exchangeDate,
		prepaymentDate,
		noteParts,
	};
}

const TransactionSchema = v.pipe(
	RawTransactionSchema,
	v.rawTransform(({ dataset, addIssue, NEVER }) => {
		const raw = dataset.value;

		// Date Parsing
		const isoDate = DateTime.fromFormat(raw.date, "yyyy/MM/dd").toISODate();
		if (!isoDate) {
			addIssue({
				message: "Invalid date format",
				path: [{ type: "object", origin: "value", input: raw, key: "date", value: raw.date }],
			});
			return NEVER;
		}

		// Numeric Parsing
		const usageAmountResult = v.safeParse(toInt, raw.usageAmount);
		if (!usageAmountResult.success) {
			addIssue({
				message: "Invalid usage amount",
				path: [
					{
						type: "object",
						origin: "value",
						input: raw,
						key: "usageAmount",
						value: raw.usageAmount,
					},
				],
			});
			return NEVER;
		}

		const paymentAmountResult = v.safeParse(toInt, raw.paymentAmount);
		if (!paymentAmountResult.success) {
			addIssue({
				message: "Invalid payment amount",
				path: [
					{
						type: "object",
						origin: "value",
						input: raw,
						key: "paymentAmount",
						value: raw.paymentAmount,
					},
				],
			});
			return NEVER;
		}

		const installmentsResult = v.safeParse(toInt, raw.installments);
		if (!installmentsResult.success) {
			addIssue({
				message: "Invalid installments",
				path: [
					{
						type: "object",
						origin: "value",
						input: raw,
						key: "installments",
						value: raw.installments,
					},
				],
			});
			return NEVER;
		}

		const { noteParts, ...finalNoteData } = parseNotes(isoDate, raw.notes);
		if (noteParts.length > 0) {
			log.warn(`Unknown note content for ${raw.description}: ${noteParts.join(" ")}`);
		}

		return {
			userName: raw.userName,
			cardName: raw.cardName,
			date: isoDate,
			description: raw.description,
			usageAmount: usageAmountResult.output,
			paymentAmount: paymentAmountResult.output,
			paymentMethod: raw.paymentMethod ?? "",
			installments: installmentsResult.output,
			...finalNoteData,
		};
	}),
);

export type Transaction = v.InferOutput<typeof TransactionSchema>;

function groupRawTransactions(rawRows: string[][]): { rawTxs: RawCsvRow[]; csvSum: number } {
	const rawTxs: RawCsvRow[] = [];
	let lastRawTx: RawCsvRow | null = null;
	let csvSumStr = "";

	for (const row of rawRows) {
		const date = row.at(0);
		const description = row.at(1);
		const usageAmount = row.at(2);
		const paymentMethod = row.at(3); // Moved up to match column 3
		const installments = row.at(4);
		const paymentAmount = row.at(5); // Col 5
		const note = row.at(6);

		const firstNonEmptyCol = row.findIndex((c) => !!c);

		// Check for Sum Row (First value in row 5)
		if (firstNonEmptyCol === 5) {
			csvSumStr = row.at(5) ?? "";
			continue;
		}

		// Check for Continuation
		if (firstNonEmptyCol === 6) {
			const note = row.at(6) ?? "";
			if (note) {
				if (lastRawTx) {
					lastRawTx.notes.push(note);
				}
				continue;
			}
		}

		if (!date) {
			log.warn(`Skipping unknown row: ${JSON.stringify(row)}`);
			continue;
		}

		lastRawTx = {
			date,
			description: description ?? "",
			usageAmount: usageAmount ?? "",
			paymentMethod: paymentMethod ?? "",
			installments: installments ?? "",
			paymentAmount: paymentAmount ?? "",
			notes: note ? [note] : [],
		};
		rawTxs.push(lastRawTx);
	}

	const csvSum = csvSumStr ? parseInt(csvSumStr.replace(/,/g, ""), 10) : 0;
	return { rawTxs, csvSum };
}

function parseTransaction(raw: RawCsvRow, userName: string, cardName: string): Transaction | null {
	const rawInput = {
		...raw,
		userName,
		cardName,
	};

	const result = v.safeParse(TransactionSchema, rawInput);
	if (result.success) {
		return result.output;
	} else {
		log.error(`Validation Failed for ${raw.description}: ${JSON.stringify(result.issues)}`);
		log.warn("Skipping invalid transaction.");
		return null;
	}
}

const HeaderSchema = v.pipe(
	v.array(v.string()),
	v.transform((parts) => {
		const rawName = parts.at(0)?.trim() ?? "";
		return {
			userName: rawName.replace(/ 様$/, ""),
			cardName: parts.at(2)?.trim() ?? "",
		};
	}),
	v.object({
		userName: v.pipe(v.string(), v.nonEmpty("User name is missing")),
		cardName: v.pipe(v.string(), v.nonEmpty("Card name is missing")),
	}),
);

export async function parseCsvContent(
	content: string,
): Promise<{ transactions: Transaction[]; meta: { userName: string; cardName: string } }> {
	if (content.includes("データ作成中にエラーが発生いたしました")) {
		throw new Error("Vpass Error: Session expired or maintenance.");
	}

	const lines = content.split(/\r?\n/);
	if (lines.length < 2) {
		return { transactions: [], meta: { userName: "", cardName: "" } };
	}

	const headerLine = lines.at(0);
	if (!headerLine) throw new Error("Empty header line");
	const headerParts = headerLine.split(",");

	const { userName, cardName } = v.parse(HeaderSchema, headerParts);

	const csvContent = lines.slice(1).join("\n");

	return new Promise((resolve, reject) => {
		const rawRows: string[][] = [];

		parseString(csvContent, { headers: false })
			.on("error", reject)
			.on("data", (row: string[]) => {
				rawRows.push(row);
			})
			.on("end", () => {
				try {
					const { rawTxs, csvSum } = groupRawTransactions(rawRows);

					const transactions: Transaction[] = [];
					let calculatedSum = 0;

					for (const raw of rawTxs) {
						const tx = parseTransaction(raw, userName, cardName);
						if (tx) {
							transactions.push(tx);
							calculatedSum += tx.paymentAmount;
						}
					}

					// Verify Sum
					if (csvSum !== calculatedSum) {
						log.warn(`Sum mismatch! CSV says ${csvSum}, calculated ${calculatedSum}`);
					}

					resolve({ transactions, meta: { userName, cardName } });
				} catch (e: unknown) {
					const message = e instanceof Error ? e.message : String(e);
					reject(new Error(message));
				}
			});
	});
}
