import { supabase } from "./supabase";

export const ADMIN_EMAIL = "atakandal@hotmail.com";

export function isAdminUser(email?: string | null): boolean {
    return (email ?? "").trim().toLowerCase() === ADMIN_EMAIL;
}

export interface QuickProfile {
    id: string;
    name: string;
    email: string;
    color: string;
    sort_order: number;
    created_at?: string;
}

export interface RegisteredMember {
    id: string;
    email: string;
    full_name: string | null;
    created_at: string;
    last_sign_in_at: string | null;
    login_count: number;
    visit_count: number;
    shift_count: number;
    template_count: number;
    salary_months_count: number;
    last_active_at: string | null;
}

export type UsageEventType =
    | "login"
    | "visit"
    | "shift_added"
    | "shift_deleted"
    | "template_added"
    | "salary_updated"
    | "lesson_plans_view";

export interface UsageEvent {
    id: string;
    user_id: string;
    user_email: string;
    event_type: UsageEventType;
    item_count: number;
    created_at: string;
}

export const PROFILE_COLOR_OPTIONS = [
    { label: "İndigo", value: "bg-indigo-500" },
    { label: "Turuncu", value: "bg-orange-500" },
    { label: "Zümrüt", value: "bg-emerald-500" },
    { label: "Pembe", value: "bg-pink-500" },
    { label: "Camgöbeği", value: "bg-cyan-500" },
    { label: "Mor", value: "bg-violet-500" },
    { label: "Mavi", value: "bg-blue-500" },
    { label: "Kırmızı", value: "bg-rose-500" },
    { label: "Kehribar", value: "bg-amber-500" },
    { label: "Teal", value: "bg-teal-500" },
];

export const DEFAULT_QUICK_PROFILES: QuickProfile[] = [
    { id: "default-1", name: "Atakan Dal", email: "atakandal@hotmail.com", color: "bg-indigo-500", sort_order: 1 },
    { id: "default-2", name: "Ahmet Emre Demir", email: "ahmetemre.demir@outlook.com", color: "bg-orange-500", sort_order: 2 },
    { id: "default-3", name: "Furkan Payer", email: "furkanpayer.35@outlook.com", color: "bg-emerald-500", sort_order: 3 },
    { id: "default-4", name: "Elif Görkem Güler", email: "elif.gorkeguler@gmail.com", color: "bg-pink-500", sort_order: 4 },
    { id: "default-5", name: "Mert Kaan Arslan", email: "arslanmertkaan09@gmail.com", color: "bg-cyan-500", sort_order: 5 },
];

export async function fetchQuickProfiles(): Promise<{ profiles: QuickProfile[]; fromDb: boolean }> {
    try {
        const { data, error } = await supabase
            .from("quick_profiles")
            .select("*")
            .order("sort_order", { ascending: true })
            .order("created_at", { ascending: true });

        if (error || !data) {
            return { profiles: DEFAULT_QUICK_PROFILES, fromDb: false };
        }

        return { profiles: data as QuickProfile[], fromDb: true };
    } catch {
        return { profiles: DEFAULT_QUICK_PROFILES, fromDb: false };
    }
}

export async function syncCurrentUserProfile(user: {
    id: string;
    email?: string | null;
    user_metadata?: { full_name?: string; name?: string };
    created_at?: string;
    last_sign_in_at?: string;
}) {
    if (!user?.id || !user.email) return;

    const fullName =
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        undefined;

    try {
        const payload: Record<string, unknown> = {
            id: user.id,
            email: user.email.toLowerCase(),
            last_sign_in_at: user.last_sign_in_at || new Date().toISOString(),
            last_active_at: new Date().toISOString(),
        };
        if (fullName) {
            payload.full_name = fullName;
        }

        await supabase.from("user_profiles").upsert(payload, { onConflict: "id" });
    } catch {
        // Non-blocking
    }
}

/**
 * Records a strictly non-sensitive usage event (visit / lesson_plans_view).
 * Deduplicated per browser session so page reloads don't inflate visit counts.
 */
export async function recordUsageEvent(
    user: { id: string; email?: string | null } | null | undefined,
    eventType: "visit" | "lesson_plans_view",
    dedupeWindowMs: number = 30 * 60 * 1000 // 30 minutes per session
) {
    if (!user?.id || !user.email) return;

    if (typeof window !== "undefined") {
        try {
            const storageKey = `tatable_evt_${eventType}_${user.id}`;
            const lastLogged = Number(sessionStorage.getItem(storageKey) || "0");
            if (Date.now() - lastLogged < dedupeWindowMs) {
                return;
            }
            sessionStorage.setItem(storageKey, String(Date.now()));
        } catch {
            // Ignore storage errors
        }
    }

    try {
        await supabase.from("usage_events").insert({
            user_id: user.id,
            user_email: user.email.toLowerCase(),
            event_type: eventType,
            item_count: 1,
        });
    } catch {
        // Non-blocking
    }
}
