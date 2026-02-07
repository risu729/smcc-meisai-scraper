# SMCC Meisai Scraper

A tool to download and aggregate credit card statements (Meisai) from Sumitomo Mitsui Card (Vpass) for the past 15 months.

## Features

- **Automated Downloads**: Triggers Chrome to download CSV statements for the last 15 months.
- **Smart Date Calculation**: Automatically determines the available months based on Vpass rules (11th 21:00 JST).
- **Multi-Card Support**: Prompts the user to switch cards in the browser and processes them sequentially.
- **Aggregation**: Combines all transactions from multiple cards and months into a single `aggregated_meisai.csv`.
- **Encoding Handling**: Automatically converts Shift-JIS CSVs to UTF-8.
- **Cleanup**: Removes individual downloaded files after processing.

## Prerequisites

- **Bun**: This project uses [Bun](https://bun.sh/).
- **Google Chrome**: The script expects Chrome to be installed at `/mnt/c/Program Files/Google/Chrome Beta/Application/chrome.exe` (WSL/Windows setup).
  - _Note: Modify `CHROME_PATH` in `index.ts` if your path differs._
- **Vpass Account**: You must be able to log in to Vpass.

## Setup

1. Install dependencies:

   ```bash
   bun install
   ```

2. Configuration:
   Open `index.ts` and verify the following constants match your environment:
   - `CHROME_PATH`: Path to your Chrome executable.
   - `DOWNLOADS_PATH`: Path where Chrome downloads files (should be accessible by the script).

## Usage

1. **Login to Vpass**:
   Open the configured Chrome browser and log in to [Vpass](https://www.smbc-card.com/mem/index.jsp). Ensure the session is active.

2. **Run the Scraper**:

   ```bash
   bun run index.ts
   ```

3. **Follow the Prompts**:
   - The script will ask for confirmation to start.
   - It will iterate through the last 15 months.
   - If a "Vpass Error" (e.g., session timeout) occurs, it will pause and ask you to re-login.
   - **Switching Cards**: After finishing one card, the script will ask if you want to continue. **Manually select the next card in the Vpass web interface** before confirming "Yes" in the terminal.

4. **Output**:
   The aggregated transactions will be saved to `aggregated_meisai.csv` in the current directory.

## Troubleshooting

- **Download Timeout**: If the script hangs waiting for a download, check if Chrome is prompting for a download location or blocking the download.
- **Vpass Error**: If you see repeated Vpass errors, try refreshing the Vpass page in Chrome to ensure the session is alive.
