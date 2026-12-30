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
import { Button } from "@/components/ui/button";
import { Trash2, Edit2, Check, X, ArrowRight, CornerDownRight, Layers, Undo2 } from "lucide-react";
import { useState, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Shift, Branch, Level, ShiftType } from "@/lib/types";
import { getBranchConfig } from "@/lib/branchColors";
import { generateHolidayShifts } from "@/lib/holidays";

export function ShiftList() {
    const {
        shifts,
        removeShift,
        updateShift,
        filterYear,
        filterMonth,
        separateTraining,
        includePlanned,
        includeOfficialHolidays,
        toggleIncludeOfficialHolidays,
    } = useShiftStore();

    const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editForm, setEditForm] = useState<Partial<Shift>>({});
    const [hidePlanned, setHidePlanned] = useState(false);

    const nextMonthObj = getNextMonth(filterYear, filterMonth);
    const nextMonthLabel = formatMonthLabel(nextMonthObj.year, nextMonthObj.month);

    const monthSummary = useMemo(() => {
        const key = getMonthKey(filterYear, filterMonth);
        const ledger = computePayrollLedger(shifts, {
            includePlanned: hidePlanned ? false : includePlanned,
            separateTraining,
            targetYear: filterYear,
            targetMonth: filterMonth,
        });
        return ledger.get(key) || getEmptyMonthSummary(filterYear, filterMonth);
    }, [shifts, filterYear, filterMonth, hidePlanned, includePlanned, separateTraining]);

    const filteredShifts = useMemo(() => {
        let currentShifts = shifts.filter((s) => {
            const dateStr = s.date.includes("T") ? s.date : `${s.date}T12:00:00`;
            const d = new Date(dateStr);
            return d.getFullYear() === filterYear && d.getMonth() === filterMonth;
        });

        if (includeOfficialHolidays) {
            const holidays = generateHolidayShifts(filterYear).filter((h) => {
                const dateStr = h.date.includes("T") ? h.date : `${h.date}T12:00:00`;
                const d = new Date(dateStr);
                return d.getMonth() === filterMonth;
            });
            currentShifts = [...currentShifts, ...holidays];
        }

        currentShifts.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

        if (hidePlanned) {
            currentShifts = currentShifts.filter((s) => s.status === "completed");
        }

        return currentShifts;
    }, [shifts, filterYear, filterMonth, hidePlanned, includeOfficialHolidays]);

    const handleEditClick = (shift: Shift) => {
        setEditingId(shift.id);
        setEditForm(shift);
    };

    const handleQuickComplete = (e: React.MouseEvent, shift: Shift) => {
        e.stopPropagation();
        updateShift(shift.id, { status: "completed" });
    };

    const handleToggleDefer = (shift: Shift) => {
        if (shift.isHoliday) return;
        updateShift(shift.id, { deferToNextMonth: !shift.deferToNextMonth });
    };

    const handleSave = () => {
        if (editingId && editForm) {
            updateShift(editingId, {
                date: editForm.date,
                branch: editForm.branch,
                level: editForm.level,
                hours: Number(editForm.hours),
                type: editForm.type,
                deferToNextMonth: Boolean(editForm.deferToNextMonth),
            });
            setEditingId(null);
            setEditForm({});
        }
    };

    const sortedShifts = filteredShifts;
    const hasAnyRows =
        sortedShifts.length > 0 ||
        monthSummary.deferredInShifts.length > 0 ||
        monthSummary.absorbedCarryoverSlices.length > 0;

    return (
        <div className="space-y-4">
            {/* Mode Toggles */}
            <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-4 flex-wrap">
                    <div className="flex items-center gap-2">
                        <input
                            type="checkbox"
                            id="hidePlanned"
                            checked={hidePlanned}
                            onChange={(e) => setHidePlanned(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 h-4 w-4"
                        />
                        <label htmlFor="hidePlanned" className="text-sm text-slate-600 cursor-pointer select-none font-medium">
                            Planlananları Gizle
                        </label>
                    </div>
                    <div className="flex items-center gap-2">
                        <input
                            type="checkbox"
                            id="includeHolidays"
                            checked={includeOfficialHolidays}
                            onChange={toggleIncludeOfficialHolidays}
                            className="rounded border-slate-300 text-amber-600 focus:ring-amber-500 h-4 w-4"
                        />
                        <label htmlFor="includeHolidays" className="text-sm text-slate-600 cursor-pointer select-none font-medium">
                            Resmi Tatilleri Ekle
                        </label>
                    </div>
                </div>
                <div className="flex gap-2">
                    <Button
                        variant={mode === "edit" ? "default" : "outline"}
                        size="sm"
                        onClick={() => setMode(mode === "edit" ? "view" : "edit")}
                        className={
                            mode === "edit"
                                ? "bg-amber-600 hover:bg-amber-700 text-white"
                                : "border-slate-200 text-slate-500 hover:text-slate-900"
                        }
                    >
                        <Edit2 className="w-4 h-4 mr-2" /> Düzenle
                    </Button>
                    <Button
                        variant={mode === "delete" ? "destructive" : "outline"}
                        size="sm"
                        onClick={() => setMode(mode === "delete" ? "view" : "delete")}
                        className={
                            mode === "delete"
                                ? "bg-red-600 hover:bg-red-700 text-white"
                                : "border-slate-200 text-slate-500 hover:text-slate-900"
                        }
                    >
                        <Trash2 className="w-4 h-4 mr-2" /> Sil
                    </Button>
                </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-sm text-left text-slate-600">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                        <tr>
                            <th className="px-4 py-3 font-semibold">Tarih</th>
                            <th className="px-4 py-3 font-semibold">Şube</th>
                            <th className="px-4 py-3 font-semibold">Seviye</th>
                            <th className="px-4 py-3 font-semibold">Tip</th>
                            <th className="px-4 py-3 text-right font-semibold">Saat</th>
                            <th className="px-4 py-3 text-right font-semibold">Kazanç</th>
                            <th className="px-4 py-3 text-center font-semibold whitespace-nowrap">
                                Sonraki Aya Yansıt
                            </th>
                            {(mode !== "view" || editingId) && (
                                <th className="px-4 py-3 text-center font-semibold">İşlem</th>
                            )}
                        </tr>
                    </thead>
                    <tbody>
                        {/* 1. Carryover Rows: Geçen Aydan Artan Mesai (120 Saat Sınırı Devri) */}
                        {monthSummary.absorbedCarryoverSlices.map((slice) => (
                            <tr
                                key={`carryover-${slice.sourceYear}-${slice.sourceMonth}`}
                                className="border-b border-emerald-200 bg-emerald-50/90 text-emerald-950"
                            >
                                <td className="px-4 py-3.5 font-bold whitespace-nowrap">
                                    <div className="flex items-center gap-1.5 text-emerald-800">
                                        <Layers className="w-4 h-4 shrink-0" />
                                        <span>Geçen Aydan Artan Mesai</span>
                                    </div>
                                    <div className="text-[11px] font-medium text-emerald-700/80">
                                        {slice.sourceLabel} (120s üstü devir)
                                    </div>
                                </td>
                                <td className="px-4 py-3.5">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300">
                                        Otomatik Devir
                                    </span>
                                </td>
                                <td className="px-4 py-3.5">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-bold bg-white text-emerald-700 border border-emerald-200">
                                        120s Sınırı
                                    </span>
                                </td>
                                <td className="px-4 py-3.5 text-xs text-emerald-700 font-medium">
                                    {formatCurrency(slice.hourlyRate)}/s
                                </td>
                                <td className="px-4 py-3.5 text-right font-extrabold text-emerald-700">
                                    +{slice.hours}s
                                </td>
                                <td className="px-4 py-3.5 text-right font-extrabold text-emerald-900">
                                    +{formatCurrency(slice.salary)}
                                </td>
                                <td className="px-4 py-3.5 text-center">
                                    <span className="text-[11px] font-semibold text-emerald-700">
                                        Bu aya eklendi
                                    </span>
                                </td>
                                {(mode !== "view" || editingId) && <td className="px-4 py-3.5 text-center text-slate-300">—</td>}
                            </tr>
                        ))}

                        {/* 2. Deferred-In Rows: Önceki Aydan Bu Aya Yansıtılan Son Dakika İşler */}
                        {monthSummary.deferredInShifts.map((shift) => (
                            <tr
                                key={`deferred-in-${shift.id}`}
                                className="border-b border-indigo-200 bg-indigo-50/70 text-indigo-950"
                            >
                                <td className="px-4 py-3.5 font-semibold whitespace-nowrap">
                                    <div className="flex items-center gap-1.5 text-indigo-900">
                                        <CornerDownRight className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                                        <span>{new Date(shift.date).toLocaleDateString("tr-TR")}</span>
                                    </div>
                                    <div className="text-[10px] font-bold uppercase tracking-wide text-indigo-600 mt-0.5">
                                        Önceki Aydan Yansıtıldı
                                    </div>
                                </td>
                                <td className="px-4 py-3.5">
                                    <span
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                            getBranchConfig(shift.branch).badge
                                        }`}
                                    >
                                        <span
                                            className="w-1.5 h-1.5 rounded-full shrink-0"
                                            style={{ backgroundColor: getBranchConfig(shift.branch).hex }}
                                        />
                                        {shift.branch}
                                    </span>
                                </td>
                                <td className="px-4 py-3.5">
                                    <span className="inline-flex items-center justify-center px-2 py-1 rounded-md text-xs font-bold border bg-white text-slate-700 border-indigo-200 whitespace-nowrap">
                                        {shift.level}
                                    </span>
                                </td>
                                <td className="px-4 py-3.5 text-indigo-900">{shift.type}</td>
                                <td className="px-4 py-3.5 text-right font-bold text-indigo-700">
                                    +{shift.hours}s
                                </td>
                                <td className="px-4 py-3.5 text-right font-bold text-indigo-950">
                                    +{formatCurrency(shift.totalSalary)}
                                </td>
                                <td className="px-4 py-3.5 text-center">
                                    <button
                                        type="button"
                                        onClick={() => handleToggleDefer(shift)}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 transition-colors"
                                        title="Bu mesaiyi tekrar çalışıldığı aya geri al"
                                    >
                                        <Undo2 className="w-3 h-3" />
                                        Kendi Ayına Al
                                    </button>
                                </td>
                                {(mode !== "view" || editingId) && <td className="px-4 py-3.5 text-center text-slate-300">—</td>}
                            </tr>
                        ))}

                        {/* 3. Regular Monthly Shifts */}
                        {!hasAnyRows ? (
                            <tr>
                                <td colSpan={8} className="px-6 py-8 text-center text-slate-400">
                                    {hidePlanned ? "Planlanan mesailer gizlendi." : "Bu ay için kayıt bulunamadı."}
                                </td>
                            </tr>
                        ) : (
                            sortedShifts.map((shift, index) => {
                                const isPlanned = shift.status === "planned";
                                const isHoliday = shift.isHoliday;
                                const isDeferredOut = Boolean(shift.deferToNextMonth);

                                let rowClass = "border-b border-slate-100 transition-colors ";

                                if (isDeferredOut) {
                                    rowClass += "bg-slate-50/90 hover:bg-slate-100/70 text-slate-500";
                                } else if (isHoliday) {
                                    rowClass += "bg-amber-50/60 hover:bg-amber-100/50 text-amber-900";
                                } else if (isPlanned) {
                                    rowClass += "bg-slate-50/80 text-slate-400 saturate-50";
                                } else {
                                    rowClass +=
                                        index % 2 === 0
                                            ? "bg-emerald-50/50 hover:bg-emerald-100/50"
                                            : "bg-emerald-100/30 hover:bg-emerald-100/60";
                                }

                                return (
                                    <tr key={shift.id} className={rowClass}>
                                        {editingId === shift.id ? (
                                            <>
                                                <td className="px-2 py-4">
                                                    <Input
                                                        type="date"
                                                        value={editForm.date}
                                                        onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                                                        className="h-8 w-32 bg-white text-slate-900 border-slate-300"
                                                    />
                                                </td>
                                                <td className="px-2 py-4">
                                                    <Select
                                                        value={editForm.branch}
                                                        onChange={(e) =>
                                                            setEditForm({ ...editForm, branch: e.target.value as Branch })
                                                        }
                                                        className="h-8 bg-white text-slate-900 border-slate-300"
                                                    >
                                                        <option value="Ümraniye">Ümraniye</option>
                                                        <option value="Küçükçekmece">Küçükçekmece</option>
                                                        <option value="Fatih">Fatih</option>
                                                        <option value="Eğitim">Eğitim</option>
                                                        <option value="Bakırköy">Bakırköy</option>
                                                        <option value="Beyoğlu">Beyoğlu</option>
                                                        <option value="Esenler">Esenler</option>
                                                        <option value="Esenyurt">Esenyurt</option>
                                                        <option value="Güngören">Güngören</option>
                                                        <option value="Tuzla">Tuzla</option>
                                                        <option value="Pendik">Pendik</option>
                                                        <option value="Şişli">Şişli</option>
                                                        <option value="Diğer">Diğer</option>
                                                        <option value="Resmi Tatil">Resmi Tatil</option>
                                                    </Select>
                                                </td>
                                                <td className="px-2 py-4">
                                                    <Select
                                                        value={editForm.level}
                                                        onChange={(e) => {
                                                            const newLevel = e.target.value as Level;
                                                            if (newLevel === "Resmi Tatil") {
                                                                setEditForm({ ...editForm, level: newLevel, hours: 8 });
                                                            } else {
                                                                setEditForm({ ...editForm, level: newLevel });
                                                            }
                                                        }}
                                                        className="h-8 bg-white text-slate-900 border-slate-300"
                                                    >
                                                        <option value="Seviye 1">Seviye 1</option>
                                                        <option value="Seviye 2">Seviye 2</option>
                                                        <option value="Seviye 3">Seviye 3</option>
                                                        <option value="Unity">Unity</option>
                                                        <option value="Python">Python</option>
                                                        <option value="Eğitim">Eğitim</option>
                                                        <option value="Diğer">Diğer</option>
                                                        <option value="Resmi Tatil">Resmi Tatil</option>
                                                    </Select>
                                                </td>
                                                <td className="px-2 py-4">
                                                    <Select
                                                        value={editForm.type}
                                                        onChange={(e) =>
                                                            setEditForm({ ...editForm, type: e.target.value as ShiftType })
                                                        }
                                                        className="h-8 bg-white text-slate-900 border-slate-300"
                                                    >
                                                        <option value="Tek">Tek</option>
                                                        <option value="Çift">Çift</option>
                                                        <option value="Eğitim">Eğitim (404,5 ₺/s)</option>
                                                    </Select>
                                                </td>
                                                <td className="px-2 py-4">
                                                    <Input
                                                        type="number"
                                                        step="0.5"
                                                        value={editForm.hours}
                                                        onChange={(e) =>
                                                            setEditForm({ ...editForm, hours: Number(e.target.value) })
                                                        }
                                                        className="h-8 w-16 text-right bg-white text-slate-900 border-slate-300"
                                                    />
                                                </td>
                                                <td className="px-4 py-4 text-right text-slate-400">-</td>
                                                <td className="px-4 py-4 text-center">
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(editForm.deferToNextMonth)}
                                                        onChange={(e) =>
                                                            setEditForm({
                                                                ...editForm,
                                                                deferToNextMonth: e.target.checked,
                                                            })
                                                        }
                                                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                                    />
                                                </td>
                                                <td className="px-2 py-4 text-center flex justify-center gap-1">
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-8 w-8 text-emerald-600 hover:bg-emerald-50"
                                                        onClick={handleSave}
                                                    >
                                                        <Check className="w-4 h-4" />
                                                    </Button>
                                                    <Button
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-8 w-8 text-slate-500 hover:bg-slate-100"
                                                        onClick={() => setEditingId(null)}
                                                    >
                                                        <X className="w-4 h-4" />
                                                    </Button>
                                                </td>
                                            </>
                                        ) : (
                                            <>
                                                <td
                                                    className={`px-4 py-3.5 font-medium whitespace-nowrap ${
                                                        isDeferredOut
                                                            ? "text-slate-500"
                                                            : isPlanned
                                                            ? "text-slate-500 italic"
                                                            : "text-slate-900"
                                                    }`}
                                                >
                                                    <div>
                                                        {new Date(shift.date).toLocaleDateString("tr-TR")}
                                                        {isPlanned && (
                                                            <span className="ml-2 inline-flex items-center gap-1 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 not-italic">
                                                                <span className="text-[10px] uppercase text-slate-500">
                                                                    Planlanan
                                                                </span>
                                                                <button
                                                                    onClick={(e) => handleQuickComplete(e, shift)}
                                                                    className="hover:bg-emerald-100 hover:text-emerald-600 rounded-full p-0.5 transition-colors"
                                                                    title="Tamamlandı olarak işaretle"
                                                                >
                                                                    <Check className="w-3 h-3" />
                                                                </button>
                                                            </span>
                                                        )}
                                                    </div>
                                                    {isDeferredOut && (
                                                        <div className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded mt-1">
                                                            <ArrowRight className="w-2.5 h-2.5" />
                                                            <span>{nextMonthLabel} maaşına yansır</span>
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-4 py-3.5">
                                                    <span
                                                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                                                            isPlanned || isDeferredOut
                                                                ? "bg-slate-50 border-slate-300 text-slate-400 border-dashed"
                                                                : getBranchConfig(shift.branch).badge
                                                        }`}
                                                    >
                                                        <span
                                                            className="w-1.5 h-1.5 rounded-full shrink-0"
                                                            style={{
                                                                backgroundColor:
                                                                    isPlanned || isDeferredOut
                                                                        ? "#94a3b8"
                                                                        : getBranchConfig(shift.branch).hex,
                                                            }}
                                                        />
                                                        {shift.branch}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3.5">
                                                    <span
                                                        className={`inline-flex items-center justify-center px-2 py-1 rounded-md text-xs font-bold border whitespace-nowrap ${
                                                            isPlanned || isDeferredOut
                                                                ? "bg-slate-100 text-slate-400 border-slate-200"
                                                                : "bg-white text-slate-600 border-slate-200"
                                                        }`}
                                                    >
                                                        {shift.level}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3.5">{shift.type}</td>
                                                <td
                                                    className={`px-4 py-3.5 text-right font-medium ${
                                                        isDeferredOut
                                                            ? "text-slate-400 line-through"
                                                            : isPlanned
                                                            ? "text-slate-400"
                                                            : "text-emerald-600"
                                                    }`}
                                                >
                                                    {shift.hours}s
                                                </td>
                                                <td
                                                    className={`px-4 py-3.5 text-right font-medium ${
                                                        isDeferredOut
                                                            ? "text-slate-400"
                                                            : isPlanned
                                                            ? "text-slate-400"
                                                            : "text-slate-900"
                                                    }`}
                                                >
                                                    <div className={isDeferredOut ? "line-through" : ""}>
                                                        {formatCurrency(shift.totalSalary)}
                                                    </div>
                                                    {isDeferredOut && (
                                                        <div className="text-[10px] font-semibold text-indigo-600">
                                                            Sonraki ay
                                                        </div>
                                                    )}
                                                </td>

                                                {/* Sonraki Aya Yansıt Checkbox */}
                                                <td className="px-4 py-3.5 text-center">
                                                    {!isHoliday ? (
                                                        <label
                                                            className="inline-flex items-center gap-1.5 cursor-pointer select-none"
                                                            title={`İşaretlerseniz bu mesainin ücreti bu ay değil ${nextMonthLabel} maaşında hesaplanır`}
                                                        >
                                                            <input
                                                                type="checkbox"
                                                                checked={isDeferredOut}
                                                                onChange={() => handleToggleDefer(shift)}
                                                                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                                                            />
                                                            <span
                                                                className={`text-[11px] font-semibold ${
                                                                    isDeferredOut ? "text-indigo-700" : "text-slate-400"
                                                                }`}
                                                            >
                                                                {isDeferredOut ? "Aktif" : ""}
                                                            </span>
                                                        </label>
                                                    ) : (
                                                        <span className="text-slate-300 text-xs">—</span>
                                                    )}
                                                </td>

                                                {/* Actions Column based on Mode */}
                                                {mode === "edit" && (
                                                    <td className="px-4 py-3.5 text-center">
                                                        {!shift.isHoliday && (
                                                            <Button
                                                                size="icon"
                                                                variant="ghost"
                                                                className="h-8 w-8 text-amber-600 hover:bg-amber-50"
                                                                onClick={() => handleEditClick(shift)}
                                                            >
                                                                <Edit2 className="w-4 h-4" />
                                                            </Button>
                                                        )}
                                                    </td>
                                                )}
                                                {mode === "delete" && (
                                                    <td className="px-4 py-3.5 text-center">
                                                        {!shift.isHoliday && (
                                                            <Button
                                                                size="icon"
                                                                variant="ghost"
                                                                className="h-8 w-8 text-red-600 hover:bg-red-50"
                                                                onClick={() => removeShift(shift.id)}
                                                            >
                                                                <Trash2 className="w-4 h-4" />
                                                            </Button>
                                                        )}
                                                    </td>
                                                )}
                                            </>
                                        )}
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>

                {/* Outgoing 120-hour Overflow Footer Notice */}
                {monthSummary.outgoingCarryoverHours > 0 && (
                    <div className="px-4 py-3 bg-amber-50 border-t border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
                        <div className="flex items-center gap-2">
                            <Layers className="w-4 h-4 text-amber-600 shrink-0" />
                            <span>
                                <strong>Aylık {MONTHLY_MAX_HOURS} Saat Sınırı:</strong>{" "}
                                <strong>{monthSummary.outgoingCarryoverHours} saat</strong> (
                                <strong>{formatCurrency(monthSummary.outgoingCarryoverSalary)}</strong>) tutarındaki fazla hakediş otomatik olarak bir sonraki müsait aya aktarılır.
                            </span>
                        </div>
                        <span className="text-[11px] font-semibold text-amber-800">
                            {monthSummary.outgoingCarryoverSlices
                                .map((s) => `${s.sourceLabel}: ${s.hours}s`)
                                .join(" · ")}
                        </span>
                    </div>
                )}
            </div>
        </div>
    );
}
