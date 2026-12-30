import type { Shift } from "./types";

export const MONTHLY_MAX_HOURS = 120;

const TR_MONTH_NAMES = [
    "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"
];

export function formatMonthLabel(year: number, month: number): string {
    return `${TR_MONTH_NAMES[month]} ${year}`;
}

export function getMonthKey(year: number, month: number): string {
    return `${year}-${month}`;
}

export function toMonthIndex(year: number, month: number): number {
    return year * 12 + month;
}

export function fromMonthIndex(index: number): { year: number; month: number } {
    const year = Math.floor(index / 12);
    const month = ((index % 12) + 12) % 12;
    return { year, month };
}

export function parseShiftDate(dateStr: string): Date {
    const normalized = dateStr.includes("T") ? dateStr : `${dateStr}T12:00:00`;
    return new Date(normalized);
}

export function getNextMonth(year: number, month: number): { year: number; month: number } {
    return month === 11 ? { year: year + 1, month: 0 } : { year, month: month + 1 };
}

export function isOtherSpecialShift(shift: Shift): boolean {
    return (
        shift.level === "Eğitim" ||
        shift.level === "Resmi Tatil" ||
        shift.level === "Diğer" ||
        shift.branch === "Eğitim" ||
        shift.branch === "Resmi Tatil" ||
        shift.branch === "Diğer" ||
        shift.type === "Eğitim" ||
        shift.type === "Resmi Tatil"
    );
}

function round2(n: number): number {
    return Math.round(n * 100) / 100;
}

export interface CarryoverSlice {
    sourceYear: number;
    sourceMonth: number;
    sourceLabel: string;
    hours: number;
    hourlyRate: number;
    salary: number;
}

export interface MonthlyPayrollSummary {
    year: number;
    month: number;
    key: string;

    // Shifts categorized for this calendar/payroll month
    regularOwnShifts: Shift[];   // Worked in this month, NOT deferred to next month
    deferredOutShifts: Shift[];  // Worked in this month, DEFERRED to next month
    deferredInShifts: Shift[];   // Worked in previous month, DEFERRED into this month

    // Effective own work assigned to this payroll month (regularOwn + deferredIn) BEFORE 120h cap
    effectiveOwnHours: number;
    effectiveOwnSalary: number;

    // Manual deferral totals
    deferredOutHours: number;
    deferredOutSalary: number;
    deferredInHours: number;
    deferredInSalary: number;

    // Incoming >120h carryover pool arriving at the start of this month
    incomingCarryoverHours: number;
    incomingCarryoverSalary: number;
    incomingCarryoverSlices: CarryoverSlice[];

    // Portion of incoming carryover actually PAID in this month (within remaining capacity up to 120h)
    absorbedCarryoverHours: number;
    absorbedCarryoverSalary: number;
    absorbedCarryoverSlices: CarryoverSlice[];

    // Portion of this month's own effective hours PAID in this month (<= 120h)
    paidOwnHours: number;
    paidOwnSalary: number;

    // FINAL PAYABLE totals for this month (always <= MONTHLY_MAX_HOURS)
    payableHours: number;
    payableSalary: number;

    // Excess hours overflowing from THIS month's own shifts (> 120h)
    thisMonthOverflowHours: number;
    thisMonthOverflowSalary: number;

    // Total cumulative carryover pool LEAVING this month to the next available month
    outgoingCarryoverHours: number;
    outgoingCarryoverSalary: number;
    outgoingCarryoverSlices: CarryoverSlice[];
}

export interface PayrollOptions {
    includePlanned?: boolean;
    separateTraining?: boolean;
    targetYear?: number;
    targetMonth?: number;
    maxHoursPerMonth?: number;
}

/**
 * Merges carryover slices that share the same source month (for clean UI display),
 * while preserving exact total hours & total salary.
 */
function mergeSlicesBySource(slices: CarryoverSlice[]): CarryoverSlice[] {
    const map = new Map<string, CarryoverSlice>();
    slices.forEach((s) => {
        if (s.hours <= 0.0001) return;
        const k = `${s.sourceYear}-${s.sourceMonth}`;
        const existing = map.get(k);
        if (existing) {
            const newHours = round2(existing.hours + s.hours);
            const newSalary = round2(existing.salary + s.salary);
            existing.hours = newHours;
            existing.salary = newSalary;
            existing.hourlyRate = newHours > 0 ? round2(newSalary / newHours) : existing.hourlyRate;
        } else {
            map.set(k, {
                ...s,
                hours: round2(s.hours),
                salary: round2(s.salary),
            });
        }
    });
    return Array.from(map.values());
}

/**
 * Computes the complete chronological monthly payroll ledger across all shifts:
 * 1. Respects manual "Sonraki Aya Yansıt" (`deferToNextMonth`) flags by shifting
 *    a shift's effective payroll month to (workedMonth + 1).
 * 2. Enforces the monthly 120-hour part-time cap (`MONTHLY_MAX_HOURS = 120`).
 * 3. Automatically carries excess hours (> 120h) forward in FIFO order across
 *    consecutive full months (e.g., 140 -> 120 -> 110 -> 90 cascades +10 to the
 *    110h month and the remaining +10 to the 90h month), preserving exact hourly
 *    rates (809 TL normal vs 404.5 TL Eğitim) with zero rounding drift.
 */
export function computePayrollLedger(
    shifts: Shift[],
    options: PayrollOptions = {}
): Map<string, MonthlyPayrollSummary> {
    const includePlanned = options.includePlanned ?? true;
    const separateTraining = options.separateTraining ?? false;
    const maxCap = options.maxHoursPerMonth ?? MONTHLY_MAX_HOURS;

    // 1. Filter shifts based on user's active view toggles
    const eligibleShifts = shifts.filter((s) => {
        if (!includePlanned && s.status === "planned") return false;
        if (separateTraining && isOtherSpecialShift(s)) return false;
        return true;
    });

    const regularByIdx = new Map<number, Shift[]>();
    const deferredOutByIdx = new Map<number, Shift[]>();
    const deferredInByIdx = new Map<number, Shift[]>();

    let minIdx = Infinity;
    let maxIdx = -Infinity;

    if (options.targetYear !== undefined && options.targetMonth !== undefined) {
        const tIdx = toMonthIndex(options.targetYear, options.targetMonth);
        minIdx = Math.min(minIdx, tIdx);
        maxIdx = Math.max(maxIdx, tIdx);
    }

    eligibleShifts.forEach((s) => {
        const d = parseShiftDate(s.date);
        if (isNaN(d.getTime())) return;
        const workedIdx = toMonthIndex(d.getFullYear(), d.getMonth());
        minIdx = Math.min(minIdx, workedIdx);

        if (s.deferToNextMonth) {
            const outList = deferredOutByIdx.get(workedIdx) || [];
            outList.push(s);
            deferredOutByIdx.set(workedIdx, outList);

            const targetIdx = workedIdx + 1;
            const inList = deferredInByIdx.get(targetIdx) || [];
            inList.push(s);
            deferredInByIdx.set(targetIdx, inList);
            maxIdx = Math.max(maxIdx, targetIdx);
        } else {
            const regList = regularByIdx.get(workedIdx) || [];
            regList.push(s);
            regularByIdx.set(workedIdx, regList);
            maxIdx = Math.max(maxIdx, workedIdx);
        }
    });

    const ledger = new Map<string, MonthlyPayrollSummary>();
    if (minIdx === Infinity || maxIdx === -Infinity) {
        return ledger;
    }

    // Extend simulation window so cascading carryover into empty future months is visible
    const hardEndIdx = maxIdx + 24;
    let pool: CarryoverSlice[] = [];

    for (let idx = minIdx; idx <= hardEndIdx; idx++) {
        // Stop once we are past all shifts/target month AND carryover pool is completely drained
        if (idx > maxIdx && pool.length === 0) {
            break;
        }

        const { year, month } = fromMonthIndex(idx);
        const key = getMonthKey(year, month);
        const label = formatMonthLabel(year, month);

        const regularOwnShifts = (regularByIdx.get(idx) || []).slice().sort((a, b) =>
            a.date.localeCompare(b.date) || a.id.localeCompare(b.id)
        );
        const deferredOutShifts = (deferredOutByIdx.get(idx) || []).slice().sort((a, b) =>
            a.date.localeCompare(b.date) || a.id.localeCompare(b.id)
        );
        const deferredInShifts = (deferredInByIdx.get(idx) || []).slice().sort((a, b) =>
            a.date.localeCompare(b.date) || a.id.localeCompare(b.id)
        );

        // Effective shifts belonging to this month's payroll (deferred-in from prev month first, then this month's regular shifts)
        const effectiveShifts = [...deferredInShifts, ...regularOwnShifts];

        const effectiveOwnHours = round2(effectiveShifts.reduce((acc, s) => acc + s.hours, 0));
        const effectiveOwnSalary = round2(effectiveShifts.reduce((acc, s) => acc + s.totalSalary, 0));

        const deferredOutHours = round2(deferredOutShifts.reduce((acc, s) => acc + s.hours, 0));
        const deferredOutSalary = round2(deferredOutShifts.reduce((acc, s) => acc + s.totalSalary, 0));
        const deferredInHours = round2(deferredInShifts.reduce((acc, s) => acc + s.hours, 0));
        const deferredInSalary = round2(deferredInShifts.reduce((acc, s) => acc + s.totalSalary, 0));

        // Snapshot incoming carryover pool at the beginning of this month
        const incomingSlicesRaw = pool.map((p) => ({ ...p }));
        const incomingCarryoverHours = round2(incomingSlicesRaw.reduce((acc, s) => acc + s.hours, 0));
        const incomingCarryoverSalary = round2(incomingSlicesRaw.reduce((acc, s) => acc + s.salary, 0));

        // Step A: Pay this month's effective own shifts up to maxCap (120h)
        let remainingCap = maxCap;
        let paidOwnHours = 0;
        let paidOwnSalary = 0;
        let thisMonthOverflowHours = 0;
        let thisMonthOverflowSalary = 0;
        const newOverflowSlices: CarryoverSlice[] = [];

        for (const shift of effectiveShifts) {
            const rate = shift.hours > 0 ? shift.totalSalary / shift.hours : shift.hourlyRate;
            if (remainingCap >= shift.hours - 0.0001) {
                paidOwnHours = round2(paidOwnHours + shift.hours);
                paidOwnSalary = round2(paidOwnSalary + shift.totalSalary);
                remainingCap = round2(Math.max(0, remainingCap - shift.hours));
            } else if (remainingCap > 0.0001) {
                const takeHours = round2(remainingCap);
                const takeSalary = round2(takeHours * rate);
                const overflowHours = round2(shift.hours - takeHours);
                const overflowSalary = round2(shift.totalSalary - takeSalary);

                paidOwnHours = round2(paidOwnHours + takeHours);
                paidOwnSalary = round2(paidOwnSalary + takeSalary);
                remainingCap = 0;

                thisMonthOverflowHours = round2(thisMonthOverflowHours + overflowHours);
                thisMonthOverflowSalary = round2(thisMonthOverflowSalary + overflowSalary);
                newOverflowSlices.push({
                    sourceYear: year,
                    sourceMonth: month,
                    sourceLabel: label,
                    hours: overflowHours,
                    hourlyRate: round2(rate),
                    salary: overflowSalary,
                });
            } else {
                thisMonthOverflowHours = round2(thisMonthOverflowHours + shift.hours);
                thisMonthOverflowSalary = round2(thisMonthOverflowSalary + shift.totalSalary);
                newOverflowSlices.push({
                    sourceYear: year,
                    sourceMonth: month,
                    sourceLabel: label,
                    hours: round2(shift.hours),
                    hourlyRate: round2(rate),
                    salary: round2(shift.totalSalary),
                });
            }
        }

        // Step B: If this month still has capacity (< 120h), absorb incoming carryover FIFO
        const absorbedRaw: CarryoverSlice[] = [];
        const remainingPool: CarryoverSlice[] = [];

        for (const chunk of pool) {
            if (remainingCap <= 0.0001) {
                remainingPool.push({ ...chunk });
                continue;
            }
            if (remainingCap >= chunk.hours - 0.0001) {
                absorbedRaw.push({ ...chunk });
                remainingCap = round2(Math.max(0, remainingCap - chunk.hours));
            } else {
                const takeHours = round2(remainingCap);
                const rate = chunk.hours > 0 ? chunk.salary / chunk.hours : chunk.hourlyRate;
                const takeSalary = round2(takeHours * rate);
                const leftHours = round2(chunk.hours - takeHours);
                const leftSalary = round2(chunk.salary - takeSalary);

                absorbedRaw.push({
                    ...chunk,
                    hours: takeHours,
                    salary: takeSalary,
                });
                remainingPool.push({
                    ...chunk,
                    hours: leftHours,
                    salary: leftSalary,
                });
                remainingCap = 0;
            }
        }

        const absorbedCarryoverHours = round2(absorbedRaw.reduce((acc, s) => acc + s.hours, 0));
        const absorbedCarryoverSalary = round2(absorbedRaw.reduce((acc, s) => acc + s.salary, 0));

        // Next month's pool = unabsorbed incoming + this month's own overflow
        pool = [...remainingPool, ...newOverflowSlices];

        const outgoingCarryoverHours = round2(pool.reduce((acc, s) => acc + s.hours, 0));
        const outgoingCarryoverSalary = round2(pool.reduce((acc, s) => acc + s.salary, 0));

        const payableHours = round2(paidOwnHours + absorbedCarryoverHours);
        const payableSalary = round2(paidOwnSalary + absorbedCarryoverSalary);

        ledger.set(key, {
            year,
            month,
            key,
            regularOwnShifts,
            deferredOutShifts,
            deferredInShifts,
            effectiveOwnHours,
            effectiveOwnSalary,
            deferredOutHours,
            deferredOutSalary,
            deferredInHours,
            deferredInSalary,
            incomingCarryoverHours,
            incomingCarryoverSalary,
            incomingCarryoverSlices: mergeSlicesBySource(incomingSlicesRaw),
            absorbedCarryoverHours,
            absorbedCarryoverSalary,
            absorbedCarryoverSlices: mergeSlicesBySource(absorbedRaw),
            paidOwnHours,
            paidOwnSalary,
            payableHours,
            payableSalary,
            thisMonthOverflowHours,
            thisMonthOverflowSalary,
            outgoingCarryoverHours,
            outgoingCarryoverSalary,
            outgoingCarryoverSlices: mergeSlicesBySource(pool),
        });
    }

    return ledger;
}

export function getEmptyMonthSummary(year: number, month: number): MonthlyPayrollSummary {
    return {
        year,
        month,
        key: getMonthKey(year, month),
        regularOwnShifts: [],
        deferredOutShifts: [],
        deferredInShifts: [],
        effectiveOwnHours: 0,
        effectiveOwnSalary: 0,
        deferredOutHours: 0,
        deferredOutSalary: 0,
        deferredInHours: 0,
        deferredInSalary: 0,
        incomingCarryoverHours: 0,
        incomingCarryoverSalary: 0,
        incomingCarryoverSlices: [],
        absorbedCarryoverHours: 0,
        absorbedCarryoverSalary: 0,
        absorbedCarryoverSlices: [],
        paidOwnHours: 0,
        paidOwnSalary: 0,
        payableHours: 0,
        payableSalary: 0,
        thisMonthOverflowHours: 0,
        thisMonthOverflowSalary: 0,
        outgoingCarryoverHours: 0,
        outgoingCarryoverSalary: 0,
        outgoingCarryoverSlices: [],
    };
}
