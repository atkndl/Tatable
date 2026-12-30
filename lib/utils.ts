import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number): string {
    return new Intl.NumberFormat("tr-TR", {
        style: "currency",
        currency: "TRY",
        minimumFractionDigits: 2,
    }).format(amount);
}

export const STANDARD_HOURLY_RATE = 809;
export const TRAINING_HOURLY_RATE = 404.5; // 809 / 2

export const HOURLY_RATES = {
    Tek: 1213.5,
    Çift: 809,
    Eğitim: 404.5,
};

export function getHourlyRate(level?: string, branch?: string, type?: string): number {
    if (level === "Eğitim" || branch === "Eğitim" || type === "Eğitim") {
        return TRAINING_HOURLY_RATE;
    }
    return STANDARD_HOURLY_RATE;
}

export const calculateSalary = (hours: number, type: "Tek" | "Çift") => {
    return hours * HOURLY_RATES[type];
};
