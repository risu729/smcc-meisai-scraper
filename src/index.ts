#!/usr/bin/env bun

import { $ } from "bun";
import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { intro, isCancel, log, outro, select, text } from "@clack/prompts";
import { CHROME_PATH, DOWNLOADS_PATH, LOGIN_URL } from "./config";
import { getTargetMonths } from "./date";
import { downloadMonth } from "./downloader";
import { parseCsvContent, type Transaction } from "./parser";
import { writeToString } from "fast-csv";

async function main(): Promise<void> {
	intro("SMCC Meisai Scraper");

	const isLocal = Bun.env["SCRAPE_LOCAL"] === "true" || Bun.env["SCRAPE_LOCAL"] === "1";

	if (isLocal) {
		log.info("Running in LOCAL mode (Bun.env.SCRAPE_LOCAL detected).");
		log.info("Skipping login and download. processing all files in raw_csvs...");
	} else {
		log.info("Opening Vpass login page... Please login.");
		await Bun.sleep(500);

		// Open Vpass login page
		await $`"${CHROME_PATH}" "${LOGIN_URL}"`.quiet().nothrow();

		const ready = await text({
			message: "Press Enter to start scraping...",
			placeholder: "Press Enter",
		});

		if (isCancel(ready)) {
			outro("Cancelled.");
			return;
		}
	}

	const allTransactions: Transaction[] = [];
	const RAW_DIR = "raw_csvs";
	await mkdir(RAW_DIR, { recursive: true });

	if (isLocal) {
		// Local Batch Processing
		const files = await readdir(RAW_DIR);
		const csvFiles = files.filter((f) => f.endsWith(".csv")).sort();

		if (csvFiles.length === 0) {
			log.warn(`No CSV files found in ${RAW_DIR}.`);
		} else {
			log.info(`Found ${csvFiles.length} CSV files.`);

			for (const fileName of csvFiles) {
				const filePath = join(RAW_DIR, fileName);
				try {
					const file = Bun.file(filePath);
					const content = await file.text();
					const { transactions } = await parseCsvContent(content);

					allTransactions.push(...transactions);
					log.success(`Parsed ${transactions.length} transactions from ${fileName}`);
				} catch (error: unknown) {
					const message = error instanceof Error ? error.message : String(error);
					log.error(`Failed to parse ${fileName}: ${message}`);
				}
			}
		}
	} else {
		// Online Scraping Loop
		const months = getTargetMonths();
		const range =
			months.length > 0
				? `${months.at(-1)?.year}/${months.at(-1)?.month} - ${months.at(0)?.year}/${months.at(0)?.month}`
				: "None";
		log.info(`Target months: ${range}`);

		const processedCards = new Set<string>();
		let continueCard = true;

		while (continueCard) {
			log.step("Starting batch for a card...");
			let currentCardName = "";
			let restartCard = false;

			for (const { year, month } of months) {
				if (restartCard) break;
				let success = false;
				while (!success) {
					try {
						const content = await downloadMonth(year, month);

						// Save raw file
						const rawFileName = `${year}${month.toString().padStart(2, "0")}_${Date.now()}.csv`;
						await Bun.write(join(RAW_DIR, rawFileName), content);

						try {
							const { transactions: txs, meta } = await parseCsvContent(content);

							// Check for duplicate card on first successful parse
							if (!currentCardName && meta.cardName) {
								if (processedCards.has(meta.cardName)) {
									log.error(`Card "${meta.cardName}" has already been processed!`);

									const retry = await text({
										message: "Please select a DIFFERENT card in Vpass, then press Enter to retry (or type 'skip' to skip query).",
										placeholder: "Press Enter",
									});

									if (isCancel(retry)) return;
									if (typeof retry === "string" && retry.toLowerCase() === "skip") {
										success = true;
										restartCard = true;
										break;
									}

									// Retry this month
									continue;
								}
								currentCardName = meta.cardName;
								processedCards.add(currentCardName);
							}

							allTransactions.push(...txs);
							log.success(`Parsed ${txs.length} transactions from ${year}/${month}.`);
							success = true;
						} catch (error: unknown) {
							if (error instanceof Error && error.message.includes("Vpass Error")) {
								log.error("\n!!! Vpass Error detected (Session expired?) !!!");

								const retry = await text({
									message: "Please login to Vpass in Chrome, then press Enter to retry...",
									placeholder: "Press Enter",
								});
								if (isCancel(retry)) return;
							} else {
								throw error;
							}
						}
					} catch (error: unknown) {
						const message = error instanceof Error ? error.message : String(error);
						log.error(`Failed to process ${year}/${month}: ${message}`);

						const action = await select({
							message: `Error processing ${year}/${month}. Action?`,
							options: [
								{ label: "Retry", value: "retry" },
								{ label: "Skip", value: "skip" },
								{ label: "Exit", value: "exit" },
							],
						});

						if (isCancel(action) || action === "exit") return;
						if (action === "skip") success = true;
					}
				}
			}

			if (restartCard) continue;

			const next = await select({
				message: `Finished ${currentCardName || "this card"}. Continue with another card? (Select card in browser first)`,
				options: [
					{ label: "Yes", value: "yes" },
					{ label: "No", value: "no" },
				],
			});

			if (isCancel(next) || next === "no") {
				continueCard = false;
			} else {
				const ready = await text({
					message: "Switch card in Vpass, then press Enter...",
					placeholder: "Press Enter",
				});
				if (isCancel(ready)) return;
			}
		}
	}

	// Export
	if (allTransactions.length > 0) {
		log.info(`Aggregating ${allTransactions.length} transactions...`);

		const rows = allTransactions.map((t) => ({
			UserName: t.userName,
			CardName: t.cardName,
			Date: t.date,
			Description: t.description,
			UsageAmount: t.usageAmount,
			PaymentAmount: t.paymentAmount,
			PaymentMethod: t.paymentMethod,
			Installments: t.installments,
			ForeignAmount: t.foreignAmount,
			ForeignCurrency: t.foreignCurrency,
			ExchangeRate: t.exchangeRate,
			ExchangeDate: t.exchangeDate,
			PrepaymentDate: t.prepaymentDate,
		}));

		const csvString = await writeToString(rows, { headers: true, quoteColumns: true });

		// Save to working directory
		const localPath = "aggregated_meisai.csv";
		await Bun.write(localPath, csvString);
		log.success(`Saved to ${localPath}`);

		// Save to Downloads folder
		const downloadPath = join(DOWNLOADS_PATH, "aggregated_meisai.csv");
		await Bun.write(downloadPath, csvString);
		log.success(`Saved to ${downloadPath}`);
	} else {
		log.warn("No transactions found.");
	}

	outro("Done.");
}

await main();
