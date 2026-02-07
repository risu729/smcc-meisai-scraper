import { $ } from "bun";
import { join } from "node:path";
import { readdir, unlink } from "node:fs/promises";
import { log } from "@clack/prompts";
import { CHROME_PATH, DOWNLOADS_PATH, MEISAI_URL_BASE } from "./config";

export async function downloadMonth(
	year: number,
	month: number,
): Promise<string> {
	const yyyymm = `${year}${month.toString().padStart(2, "0")}`;
	const url = new URL(MEISAI_URL_BASE);
	url.searchParams.set("seikyuym", yyyymm);
	url.searchParams.set("downloadtype", "csv");
	url.searchParams.set("mk", "1");

	const urlStr = url.toString();
	log.info(`Downloading ${yyyymm}...`);

	const filesBefore = new Set(await readdir(DOWNLOADS_PATH));

	await $`"${CHROME_PATH}" "${urlStr}"`.quiet().nothrow();

	// Poll for new file
	const startTime = Date.now();
	while (Date.now() - startTime < 30000) {
		const filesNow = await readdir(DOWNLOADS_PATH);
		const added = filesNow.filter((f) => !filesBefore.has(f) && f.endsWith(".csv"));

		if (added.length > 0) {
			const newFile = added.at(0);
			if (!newFile) continue;
			await Bun.sleep(500);
			const filePath = join(DOWNLOADS_PATH, newFile);

			// Read content with decoding
			const file = Bun.file(filePath);
			const buffer = await file.arrayBuffer();
			const decoder = new TextDecoder("shift-jis");
			const content = decoder.decode(buffer).normalize("NFKC");

			// Cleanup
			await unlink(filePath); // Or keep it if needed, but user didn't ask to prevent deletion here. 
			// Wait, index.ts logic was deleting it. Now downloader deletes it.

			return content;
		}
		await Bun.sleep(500);
	}
	throw new Error("Download timeout");
}
