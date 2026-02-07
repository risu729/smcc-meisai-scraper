import { DateTime } from "luxon";

// Current month statement is available from 11th 21:00 JST
const CURRENT_MONTH_STATEMENT_AVAILABLE_DAY = 11;
const CURRENT_MONTH_STATEMENT_AVAILABLE_HOUR = 21;

// The statement is available for previous 15 months
const MAX_PREVIOUS_MONTHS = 15;

export function getTargetMonths(): { year: number; month: number }[] {
	const now = DateTime.now().setZone("Asia/Tokyo");

	const isCurrentMonthAvailable =
		now.day > CURRENT_MONTH_STATEMENT_AVAILABLE_DAY ||
		(now.day === CURRENT_MONTH_STATEMENT_AVAILABLE_DAY &&
			now.hour >= CURRENT_MONTH_STATEMENT_AVAILABLE_HOUR);

	let baseDate = now.startOf("month");
	if (!isCurrentMonthAvailable) {
		baseDate = baseDate.minus({ months: 1 });
	}

	return Array.from({ length: MAX_PREVIOUS_MONTHS + 1 }, (_, i) => {
		const d = baseDate.minus({ months: i });
		return { year: d.year, month: d.month };
	});
}
