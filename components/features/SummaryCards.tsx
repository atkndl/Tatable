"use client";

import { useShiftStore } from "@/lib/store";
import { formatCurrency } from "@/lib/utils";
import {
    computePayrollLedger,
    getEmptyMonthSummary,
    getMonthKey,
    getNextMonth,
    formatMonthLabel,
    MONTHLY_MAX_HOURS,
} from "@/lib/payroll";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
    Wallet,
    Clock,
    BookOpen,
    PiggyBank,
    ArrowRightCircle,
    CornerDownRight,
    Layers,
} from "lucide-react";
import { useMemo, useState, useEffect } from "react";

export function SummaryCards() {
    const {
        shifts,
        filterYear,
        filterMonth,
        separateTraining,
        toggleSeparateTraining,
        includePlanned,
        toggleIncludePlanned,
        actualSalaries,
        setActualSalary,
    } = useShiftStore();

    // Local state for actual salary inputs (gross & net)
    const [grossInput, setGrossInput] = useState("");
    const [netInput, setNetInput] = useState("");

    const key = getMonthKey(filterYear, filterMonth);
    const actualRecord = actualSalaries[key];

    useEffect(() => {
        const item = actualSalaries[key] as any;
        if (item && typeof item === "object") {
            setGrossInput(item.gross !== undefined && item.gross !== null ? item.gross.toString() : "");
            setNetInput(item.net !== undefined && item.net !== null ? item.net.toString() : "");
        } else if (typeof item === "number") {
            setGrossInput("");
            setNetInput(item ? item.toString() : "");
        } else {
            setGrossInput("");
            setNetInput("");
        }
    }, [key, actualSalaries]);

    const handleGrossChange = (val: string) => {
        setGrossInput(val);
        const grossNum = val === "" ? undefined : parseFloat(val);
        const netNum = netInput === "" ? undefined : parseFloat(netInput);
        setActualSalary(filterYear, filterMonth, { gross: grossNum, net: netNum });
    };

    const handleNetChange = (val: string) => {
        setNetInput(val);
        const grossNum = grossInput === "" ? undefined : parseFloat(grossInput);
        const netNum = val === "" ? undefined : parseFloat(val);
        setActualSalary(filterYear, filterMonth, { gross: grossNum, net: netNum });
    };

    // Main payroll ledger with 120h monthly cap, cascading FIFO carryover, and manual deferrals
    const monthSummary = useMemo(() => {
        const ledger = computePayrollLedger(shifts, {
            includePlanned,
            separateTraining,
            targetYear: filterYear,
            targetMonth: filterMonth,
        });
        return ledger.get(key) || getEmptyMonthSummary(filterYear, filterMonth);
    }, [shifts, includePlanned, separateTraining, filterYear, filterMonth, key]);

    // Buckets for toggle subtitle deltas (showing how much "Diğerleri" and "Planlananlar" represent in this month's effective shifts)
    const toggleMetrics = useMemo(() => {
        const allThisMonthEffective = shifts.filter((s) => {
            const dateStr = s.date.includes("T") ? s.date : `${s.date}T12:00:00`;
            const d = new Date(dateStr);
            const y = d.getFullYear();
            const m = d.getMonth();
            if (s.deferToNextMonth) {
                const next = getNextMonth(y, m);
                return next.year === filterYear && next.month === filterMonth;
            }
            return y === filterYear && m === filterMonth;
        });

        let otherCompletedH = 0, otherCompletedS = 0;
        let otherPlannedH = 0, otherPlannedS = 0;
        let normalPlannedH = 0, normalPlannedS = 0;

        allThisMonthEffective.forEach((curr) => {
            const isOther =
                curr.level === "Eğitim" ||
                curr.level === "Resmi Tatil" ||
                curr.level === "Diğer" ||
                curr.branch === "Eğitim" ||
                curr.branch === "Resmi Tatil" ||
                curr.branch === "Diğer" ||
                curr.type === "Eğitim" ||
                curr.type === "Resmi Tatil";
            const isPlanned = curr.status === "planned";

            if (isOther) {
                if (isPlanned) {
                    otherPlannedH += curr.hours;
                    otherPlannedS += curr.totalSalary;
                } else {
                    otherCompletedH += curr.hours;
                    otherCompletedS += curr.totalSalary;
                }
            } else if (isPlanned) {
                normalPlannedH += curr.hours;
                normalPlannedS += curr.totalSalary;
            }
        });

        const trainingTotalLimit = includePlanned ? otherCompletedH + otherPlannedH : otherCompletedH;
        const trainingSalaryLimit = includePlanned ? otherCompletedS + otherPlannedS : otherCompletedS;
        const plannedTotalAddon = separateTraining ? normalPlannedH : normalPlannedH + otherPlannedH;
        const plannedSalaryAddon = separateTraining ? normalPlannedS : normalPlannedS + otherPlannedS;

        return {
            trainingTotalLimit,
            trainingSalaryLimit,
            plannedTotalAddon,
            plannedSalaryAddon,
        };
    }, [shifts, filterYear, filterMonth, includePlanned, separateTraining]);

    const displayStats = {
        hours: monthSummary.payableHours,
        salary: monthSummary.payableSalary,
    };

    const enteredGross = actualRecord?.gross;
    const enteredNet = actualRecord?.net;
    const diffGross =
        enteredGross !== undefined
            ? enteredGross - displayStats.salary
            : enteredNet !== undefined
            ? enteredNet - displayStats.salary
            : null;

    const isOthersIncluded = !separateTraining;
    const isPlannedIncluded = includePlanned;
    const nextMonthObj = getNextMonth(filterYear, filterMonth);
    const nextMonthLabel = formatMonthLabel(nextMonthObj.year, nextMonthObj.month);

    const hasCarryoverOrDeferral =
        monthSummary.absorbedCarryoverHours > 0 ||
        monthSummary.deferredInHours > 0 ||
        monthSummary.deferredOutHours > 0 ||
        monthSummary.outgoingCarryoverHours > 0;

    const CompactToggleCard = ({
        active,
        onClick,
        title,
        icon: Icon,
        activeColorClass,
        activeTextClass,
        activeBorderClass,
        badgeClass,
        subtitle,
    }: any) => (
        <Card
            className={`cursor-pointer transition-all duration-200 shadow-2xs hover:shadow-xs flex flex-col justify-center px-3.5 py-2.5 h-full border ${
                active
                    ? `${activeBorderClass} ${activeColorClass}`
                    : "bg-white border-slate-200 hover:bg-slate-50/80 text-slate-500"
            }`}
            onClick={onClick}
        >
            <div className="flex flex-row items-center justify-between">
                <div className="flex items-center gap-2">
                    <div
                        className={`w-5 h-5 rounded flex items-center justify-center ${
                            active ? badgeClass : "bg-slate-100 text-slate-400"
                        }`}
                    >
                        <Icon className="h-3 w-3" />
                    </div>
                    <span className={`text-xs font-bold ${active ? activeTextClass : "text-slate-600"}`}>
                        {title}
                    </span>
                </div>
                <div
                    className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded transition-colors ${
                        active
                            ? `${badgeClass} font-extrabold`
                            : "bg-slate-100 text-slate-500 border border-slate-200"
                    }`}
                >
                    {active ? "DAHİL" : "AYRILDI"}
                </div>
            </div>
            {subtitle && (
                <div className={`text-[10px] font-semibold mt-1 truncate ${active ? activeTextClass : "text-slate-400"}`}>
                    {subtitle}
                </div>
            )}
        </Card>
    );

    return (
        <div className="space-y-3">
            <div className="grid gap-3.5 md:grid-cols-2 lg:grid-cols-4">
                {/* 1. Calculated Salary */}
                <Card className="bg-white border-slate-200/90 shadow-xs hover:shadow-md transition-all min-h-[145px] flex flex-col justify-between">
                    <CardHeader className="flex flex-row items-center justify-between pb-1 pt-3.5 px-4">
                        <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            Hesaplanan Maaş
                        </CardTitle>
                        <div className="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                            <Wallet className="h-4 w-4" />
                        </div>
                    </CardHeader>
                    <CardContent className="px-4 pb-3.5 pt-0">
                        <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                            {formatCurrency(displayStats.salary)}
                        </div>
                        <p className="text-[11px] font-semibold text-emerald-700 mt-1 flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                            <span className="truncate">
                                {monthSummary.absorbedCarryoverHours > 0
                                    ? `+${monthSummary.absorbedCarryoverHours}s devir dahil`
                                    : isOthersIncluded
                                    ? "Tüm Mesailer Dahil"
                                    : "Eğitim / Tatil / Diğer Hariç"}
                            </span>
                        </p>
                    </CardContent>
                </Card>

                {/* 2. Actual Salary (Yatan Brüt & Yatan Net) */}
                <Card className="bg-white border-slate-200/90 shadow-xs hover:shadow-md transition-all min-h-[145px] flex flex-col justify-between">
                    <CardHeader className="flex flex-row items-center justify-between pb-1 pt-3.5 px-4">
                        <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            Yatan Maaş
                        </CardTitle>
                        <div className="w-7 h-7 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600">
                            <PiggyBank className="h-4 w-4" />
                        </div>
                    </CardHeader>
                    <CardContent className="px-4 pb-3.5 pt-0 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-700 block mb-1">
                                    Yatan Brüt
                                </label>
                                <div className="relative">
                                    <span className="absolute left-2.5 top-1.5 text-slate-700 text-xs font-bold">₺</span>
                                    <Input
                                        type="number"
                                        value={grossInput}
                                        onChange={(e) => handleGrossChange(e.target.value)}
                                        className="h-8 pl-6 text-xs font-black bg-white border-slate-300 !text-slate-950 placeholder:text-slate-400 focus:bg-white focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 rounded-md shadow-2xs"
                                        style={{ color: "#020617" }}
                                        placeholder="0.00"
                                    />
                                </div>
                            </div>
                            <div>
                                <label className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block mb-1">
                                    Yatan Net
                                </label>
                                <div className="relative">
                                    <span className="absolute left-2.5 top-1.5 text-emerald-800 text-xs font-bold">₺</span>
                                    <Input
                                        type="number"
                                        value={netInput}
                                        onChange={(e) => handleNetChange(e.target.value)}
                                        className="h-8 pl-6 text-xs font-black bg-white border-emerald-300 !text-slate-950 placeholder:text-emerald-600 focus:bg-white focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600 rounded-md shadow-2xs"
                                        style={{ color: "#020617" }}
                                        placeholder="0.00"
                                    />
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center justify-between text-[11px] pt-0.5">
                            <span className="text-slate-500 text-[10px] font-medium truncate max-w-[120px]">
                                {enteredGross
                                    ? `Brüt: ${formatCurrency(enteredGross)}`
                                    : enteredNet
                                    ? `Net: ${formatCurrency(enteredNet)}`
                                    : "Ay sonu maaşı"}
                            </span>
                            {diffGross !== null ? (
                                <span
                                    className={`font-bold text-[10px] px-1.5 py-0.5 rounded ${
                                        diffGross >= 0
                                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                            : "bg-rose-50 text-rose-700 border border-rose-200"
                                    }`}
                                >
                                    Fark: {diffGross > 0 ? "+" : ""}
                                    {formatCurrency(diffGross)}
                                </span>
                            ) : null}
                        </div>
                    </CardContent>
                </Card>

                {/* 3. Total Hours (with 120h Part-Time Cap Indicator) */}
                <Card className="bg-white border-slate-200/90 shadow-xs hover:shadow-md transition-all min-h-[145px] flex flex-col justify-between">
                    <CardHeader className="flex flex-row items-center justify-between pb-1 pt-3.5 px-4">
                        <CardTitle className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            Hakediş Saati
                        </CardTitle>
                        <div
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center ${
                                displayStats.hours >= MONTHLY_MAX_HOURS
                                    ? "bg-amber-50 border-amber-200 text-amber-600"
                                    : "bg-blue-50 border-blue-200 text-blue-600"
                            }`}
                        >
                            <Clock className="h-4 w-4" />
                        </div>
                    </CardHeader>
                    <CardContent className="px-4 pb-3.5 pt-0">
                        <div className="flex items-baseline gap-1.5">
                            <span className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                                {displayStats.hours}
                            </span>
                            <span className="text-sm font-bold text-slate-400">
                                / {MONTHLY_MAX_HOURS} Saat
                            </span>
                        </div>
                        <p className="text-[11px] font-semibold mt-1 flex items-center gap-1.5">
                            {monthSummary.outgoingCarryoverHours > 0 ? (
                                <>
                                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"></span>
                                    <span className="text-amber-700 truncate">
                                        +{monthSummary.outgoingCarryoverHours}s sonraki müsait aya devrediyor
                                    </span>
                                </>
                            ) : (
                                <>
                                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0"></span>
                                    <span className="text-slate-600 truncate">
                                        {isOthersIncluded ? "Tüm Saatler Dahil" : "Eğitim / Tatil / Diğer Hariç"}
                                    </span>
                                </>
                            )}
                        </p>
                    </CardContent>
                </Card>

                {/* 4. Toggles Column (Stacked) */}
                <div className="flex flex-col gap-2 min-h-[145px]">
                    {/* Diğerleri (Eğitim, Resmi Tatil, Diğer) */}
                    <div className="flex-1">
                        <CompactToggleCard
                            active={isOthersIncluded}
                            onClick={toggleSeparateTraining}
                            title="Diğerleri"
                            icon={BookOpen}
                            activeColorClass="bg-amber-50"
                            activeBorderClass="border-amber-300"
                            activeTextClass="text-amber-800"
                            badgeClass="bg-amber-100 text-amber-900 border border-amber-300"
                            subtitle={
                                isOthersIncluded
                                    ? `+${toggleMetrics.trainingTotalLimit}s / +${formatCurrency(toggleMetrics.trainingSalaryLimit)} (Eğitim, Tatil, Diğer)`
                                    : `-${toggleMetrics.trainingTotalLimit}s / -${formatCurrency(toggleMetrics.trainingSalaryLimit)} (Ayrıldı)`
                            }
                        />
                    </div>

                    {/* Planlananlar */}
                    <div className="flex-1">
                        <CompactToggleCard
                            active={isPlannedIncluded}
                            onClick={toggleIncludePlanned}
                            title="Planlananlar"
                            icon={Clock}
                            activeColorClass="bg-indigo-50"
                            activeBorderClass="border-indigo-300"
                            activeTextClass="text-indigo-800"
                            badgeClass="bg-indigo-100 text-indigo-900 border border-indigo-300"
                            subtitle={
                                isPlannedIncluded
                                    ? `+${toggleMetrics.plannedTotalAddon}s / +${formatCurrency(toggleMetrics.plannedSalaryAddon)}`
                                    : "Planlananlar dahil edilmedi"
                            }
                        />
                    </div>
                </div>
            </div>

            {/* Compact Payroll Carryover & Deferral Summary Strip (shown only when relevant) */}
            {hasCarryoverOrDeferral && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {monthSummary.absorbedCarryoverHours > 0 && (
                        <div className="flex items-start gap-2.5 p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-950">
                            <div className="w-7 h-7 rounded-lg bg-emerald-100 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0 mt-0.5">
                                <Layers className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 text-xs">
                                <div className="font-bold text-emerald-900">
                                    Geçen Aydan Artan Mesai (Bu Aya Eklendi)
                                </div>
                                <div className="font-extrabold text-emerald-700 mt-0.5">
                                    +{monthSummary.absorbedCarryoverHours} Saat · +{formatCurrency(monthSummary.absorbedCarryoverSalary)}
                                </div>
                                <div className="text-[11px] text-emerald-800/80 mt-0.5 truncate">
                                    Kaynak:{" "}
                                    {monthSummary.absorbedCarryoverSlices
                                        .map((s) => `${s.sourceLabel} (${s.hours}s)`)
                                        .join(", ")}
                                </div>
                            </div>
                        </div>
                    )}

                    {monthSummary.deferredInHours > 0 && (
                        <div className="flex items-start gap-2.5 p-3 rounded-xl border border-indigo-200 bg-indigo-50/70 text-indigo-950">
                            <div className="w-7 h-7 rounded-lg bg-indigo-100 border border-indigo-200 flex items-center justify-center text-indigo-700 shrink-0 mt-0.5">
                                <CornerDownRight className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 text-xs">
                                <div className="font-bold text-indigo-900">
                                    Önceki Aydan Bu Aya Yansıtılan
                                </div>
                                <div className="font-extrabold text-indigo-700 mt-0.5">
                                    +{monthSummary.deferredInHours} Saat · +{formatCurrency(monthSummary.deferredInSalary)}
                                </div>
                                <div className="text-[11px] text-indigo-800/80 mt-0.5">
                                    {monthSummary.deferredInShifts.length} son dakika mesai bu aya dahil edildi
                                </div>
                            </div>
                        </div>
                    )}

                    {monthSummary.outgoingCarryoverHours > 0 && (
                        <div className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-300 bg-amber-50/80 text-amber-950">
                            <div className="w-7 h-7 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0 mt-0.5">
                                <ArrowRightCircle className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 text-xs">
                                <div className="font-bold text-amber-900">
                                    120 Saat Sınırı — Sonraki Müsait Aya Devreden
                                </div>
                                <div className="font-extrabold text-amber-800 mt-0.5">
                                    {monthSummary.outgoingCarryoverHours} Saat · {formatCurrency(monthSummary.outgoingCarryoverSalary)}
                                </div>
                                <div className="text-[11px] text-amber-800/80 mt-0.5 truncate">
                                    {monthSummary.thisMonthOverflowHours > 0
                                        ? `Bu aydan ${monthSummary.thisMonthOverflowHours}s aştı`
                                        : "Önceki aylardan kalan bakiye aktarılıyor"}{" "}
                                    ({monthSummary.outgoingCarryoverSlices
                                        .map((s) => `${s.sourceLabel}: ${s.hours}s`)
                                        .join(", ")})
                                </div>
                            </div>
                        </div>
                    )}

                    {monthSummary.deferredOutHours > 0 && (
                        <div className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-100/80 text-slate-900">
                            <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 shrink-0 mt-0.5">
                                <ArrowRightCircle className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 text-xs">
                                <div className="font-bold text-slate-800">
                                    Sonraki Aya Yansıtılan (Manuel)
                                </div>
                                <div className="font-extrabold text-slate-700 mt-0.5">
                                    {monthSummary.deferredOutHours} Saat · {formatCurrency(monthSummary.deferredOutSalary)}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                    {monthSummary.deferredOutShifts.length} mesai {nextMonthLabel} maaşına aktarıldı
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
