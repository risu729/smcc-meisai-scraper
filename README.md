# SMCC Meisai Scraper

A tool to download and aggregate credit card statements (Meisai) from Sumitomo Mitsui Card (Vpass) for the past 15 months.

## Why Use This?

- **Zero-Effort History**: Automatically downloads up to 15 months of credit card statements from Vpass—files that disappear if you don't save them manually.
- **Ready-to-Use Data**: Fixes Japanese character encoding (Shift-JIS to UTF-8) and standardizes formatting so you can immediately open files in Excel or Notion.
- **One File to Rule Them All**: Aggregates transactions from multiple cards into a single, clean `aggregated_meisai.csv` for easy tracking.
- **Smart Logic**: Knows exactly which statements are available based on the statement date, so you don't waste time checking.

## How to Use

### 1. Run with One Command
This tool uses `mise` to automatically install dependencies and run the script.

```bash
mise scrape
```

> **Note**: If the script fails to launch Chrome or find your downloads folder, check `src/config.ts` and update `CHROME_PATH` or `DOWNLOADS_PATH` to match your system.

### 2. Follow Interactive Prompts
- **Login**: A Chrome window will open. Log in to your Vpass account.
- **Wait**: The tool will automatically download statements month by month.
- **Multiple Cards**: If you have multiple cards, switch to the next card in the browser when prompted, then press Enter in the terminal.

### 3. Check Results
Your complete transaction history will be saved as `aggregated_meisai.csv` in the current folder.

## Troubleshooting

- **Download Timeout**: If the script hangs waiting for a download, check if Chrome is prompting for a download location or blocking the download.
- **Vpass Error**: If you see repeated Vpass errors, try refreshing the Vpass page in Chrome to ensure the session is alive.
